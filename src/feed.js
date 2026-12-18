(function (root) {
  'use strict';

  const names = { VOO: 'VOO', QQQ: 'QQQ', BTC: 'BTC-USD', VIX: '^VIX' };
  const symbols = ['VOO', 'QQQ', 'BTC'],
    all = [...symbols, 'VIX'];
  const sec = () => Math.floor(Date.now() / 1000);
  const fmtUTC = (t) => new Date(t * 1000).toISOString().slice(0, 16).replace('T', ' ');
  const day = (t) => fmtUTC(t).slice(0, 10);
  const ny = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const clock = (t, symbol) => (symbol === 'BTC' ? fmtUTC(t) : ny.format(t * 1000).replace(',', ''));
  const zone = (s) => (s === 'BTC' ? 'UTC' : 'ET');
  // Match the round-to-even rule used for the offline Python daily snapshot.
  const round = (x) => {
    const scaled = x * 1e6,
      floor = Math.floor(scaled);
    return (scaled - floor === 0.5 && floor % 2 === 0 ? floor : Math.round(scaled)) / 1e6;
  };
  const valid = (x) => Number.isFinite(x) && x > 0 && x <= 1e12;
  function assert(test, reason) {
    if (!test) throw new Error(reason);
  }
  function good(o, h, l, c, v) {
    return (
      valid(l) &&
      valid(h) &&
      valid(o) &&
      valid(c) &&
      l <= Math.min(o, c) &&
      Math.max(o, c) <= h &&
      Number.isFinite(v) &&
      v >= 0 &&
      v <= Number.MAX_SAFE_INTEGER
    );
  }
  function chart(symbol, body, interval) {
    const json = typeof body === 'string' ? JSON.parse(body) : body;
    const src = json?.chart?.result?.[0],
      meta = src?.meta;
    assert(
      meta &&
        meta.symbol === names[symbol] &&
        meta.currency === 'USD' &&
        (meta.dataGranularity === interval || (interval === '1h' && meta.dataGranularity === '60m')),
      '标的、币种或周期不符',
    );
    const times = src.timestamp,
      q = src.indicators?.quote?.[0];
    assert(
      Array.isArray(times) &&
        times.length > 0 &&
        times.length < 150000 &&
        q &&
        ['open', 'high', 'low', 'close', 'volume'].every((k) => q[k]?.length === times.length),
      '行情列缺失',
    );
    assert(
      times.every((t, i) => Number.isSafeInteger(t) && t > 0 && (!i || t > times[i - 1])),
      '报价时间顺序异常',
    );
    return { src, meta, times, q };
  }
  // Hourly prices are timestamped at bar OPEN. The second field is the actual close time in UTC.
  // Only alignment-checked session bars can enter the simulator. Yahoo's trailing quote is not a bar.

  function distributions(src) {
    const payouts = new Map();
    for (const category of ['dividends', 'capitalGains']) {
      for (const record of Object.values(src.events?.[category] || {})) {
        assert(
          Number.isSafeInteger(record.date) && Number.isFinite(record.amount) && record.amount >= 0,
          '分配记录无效',
        );
        const d = day(record.date);
        payouts.set(d, (payouts.get(d) || 0) + record.amount);
      }
    }
    return payouts;
  }
  function parseHour(symbol, body, now = sec()) {
    const { src, meta, times, q } = chart(symbol, body, '1h');
    const quote = { t: meta.regularMarketTime, price: meta.regularMarketPrice, prev: meta.previousClose };
    assert(
      Number.isSafeInteger(quote.t) && quote.t > 0 && quote.t <= now + 120 && valid(quote.price),
      '报价时间或价格无效',
    );
    assert(now - quote.t <= (symbol === 'BTC' ? 7200 : 7 * 86400), '行情源未提供近期报价');
    if (!valid(quote.prev)) quote.prev = null;
    const btc = symbol === 'BTC',
      vix = symbol === 'VIX';
    const sessions = new Map();
    if (!btc) {
      const raw = Array.isArray(meta.tradingPeriods) ? meta.tradingPeriods : meta.tradingPeriods?.regular;
      for (const period of [...(raw || []).flat(), meta.currentTradingPeriod?.regular]) {
        if (!period || !Number.isSafeInteger(period.start) || !Number.isSafeInteger(period.end)) continue;
        if (period.end > period.start && period.end - period.start <= 86400)
          sessions.set(day(period.start), period);
      }
      assert(sessions.size > 0, '缺少交易时段');
    }
    const bars = [],
      misses = [],
      until = Math.min(now, quote.t);
    let active = null;
    for (let i = 0; i < times.length; i++) {
      const t = times[i];
      if (t > now + 120) continue;
      const session = btc ? null : sessions.get(day(t));
      if (
        btc
          ? t % 3600 !== 0
          : !session || t < session.start || t >= session.end || (t - session.start) % 3600 !== 0
      )
        continue;
      const end = btc ? t + 3600 : Math.min(t + 3600, session.end);
      const o = q.open[i],
        h = q.high[i],
        l = q.low[i],
        c = q.close[i],
        v = q.volume[i];
      if (!good(o, h, l, c, v)) {
        if (end <= until) misses.push(t);
        continue;
      }
      const bar = [t, end, round(o), round(h), round(l), round(c), v];
      if (end <= until) bars.push(vix ? [t, end, bar[5]] : bar);
      else if (!vix && t <= until && now < end) {
        // A live quote may be a few minutes ahead of the provider's most recent OHLC update.
        active = [
          t,
          end,
          bar[2],
          Math.max(bar[3], quote.price),
          Math.min(bar[4], quote.price),
          quote.price,
          v,
        ];
      }
    }
    assert(bars.length > 0, '没有已收盘的小时线');
    assert(valid(bars.at(-1).at(vix ? 2 : 5)) && until - bars.at(-1)[1] < 7 * 86400, '小时行情已过期');
    // Track missing intervals, including timestamps absent from the response entirely.
    const present = new Set(bars.map((b) => b[0])),
      missing = new Set(misses);
    if (btc) {
      for (let t = bars[0][0]; t + 3600 <= until; t += 3600) if (!present.has(t)) missing.add(t);
    } else if (!vix) {
      for (const { start, end } of sessions.values()) {
        if (end < times[0]) continue;
        for (let t = start; t < end; t += 3600) {
          if (Math.min(t + 3600, end) <= until && !present.has(t)) missing.add(t);
        }
      }
    }
    const splits = Object.values(src.events?.splits || {})
      .map((e) => e.date)
      .filter(Number.isSafeInteger);
    return {
      bars,
      payouts: Array.from(distributions(src)),
      missing: [...missing].sort((a, b) => a - b),
      quote,
      active,
      splits,
      checked: now,
    };
  }
  function mergeHour(prev, next, full) {
    if (!prev) return next;
    assert(next.quote.t >= prev.quote.t && next.bars.at(-1)[1] >= prev.bars.at(-1)[1], '报价早于本机缓存');
    const overlap = prev.bars.at(-1)[1] - next.bars[0][0];
    assert(full || overlap >= 0, '需要完整同步以衔接历史行情');
    assert(full || next.splits.every((t) => t <= prev.bars.at(-1)[1]), '拆股后需要完整同步');
    if (full) {
      assert(next.bars.length >= Math.min(500, Math.floor(prev.bars.length * 0.8)), '完整小时历史返回过短');
      // The provider uses split-adjusted prices. Never splice differently adjusted histories.
      if (next.splits.some((t) => !prev.splits.includes(t))) return next;
    }
    const map = new Map(prev.bars.map((b) => [b[0], b]));
    for (const b of next.bars) map.set(b[0], b);
    const bars = Array.from(map.values()).sort((a, b) => a[0] - b[0]);
    const missing = [...new Set([...prev.missing, ...next.missing])]
      .filter((t) => !map.has(t))
      .sort((a, b) => a - b);
    const payouts = Array.from(new Map([...(prev.payouts || []), ...next.payouts]));
    return { ...next, bars, payouts, missing, splits: [...new Set(prev.splits.concat(next.splits))] };
  }

  function parseDay(symbol, body, now = sec()) {
    const { src, meta, times, q } = chart(symbol, body, '1d');
    const payouts = distributions(src);
    const rows = [],
      today = day(now),
      regular = meta.currentTradingPeriod?.regular;
    for (let i = 0; i < times.length; i++) {
      const d = day(times[i]);
      if (d > today) continue;
      if (d === today) {
        if (
          symbol === 'BTC' ||
          !regular?.end ||
          day(regular.end) !== d ||
          regular.end > now ||
          !(meta.regularMarketTime >= regular.end)
        )
          continue;
      }
      const o = q.open[i],
        h = q.high[i],
        l = q.low[i],
        c = q.close[i],
        v = q.volume[i];
      assert(good(o, h, l, c, v), symbol + ' 日线价格或成交量异常 ' + d);
      const prev = rows.at(-1)?.[0];
      if (prev) {
        const gap = (Date.parse(d) - Date.parse(prev)) / 86400000;
        assert(gap > 0 && gap <= (symbol === 'BTC' ? 1 : 7), '日线不连续 ' + d);
      }
      rows.push([
        d,
        round(o),
        round(h),
        round(l),
        round(c),
        v,
        Math.round((payouts.get(d) || 0) * 1e8) / 1e8,
      ]);
      payouts.delete(d);
    }
    assert(
      rows.length >= 2 && !Array.from(payouts.keys()).some((d) => d <= rows.at(-1)[0]),
      '日线分配记录缺失',
    );
    return rows;
  }
  function parseVix(body, now = sec()) {
    const lines = body
      .trim()
      .replace(/^\uFEFF/, '')
      .split(/\r?\n/);
    assert(lines.shift().replaceAll('"', '').trim() === 'DATE,OPEN,HIGH,LOW,CLOSE', 'VIX 文件格式不符');
    const rows = [],
      today = day(now);
    for (const line of lines) {
      const cols = line.replaceAll('"', '').trim().split(',');
      const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(cols[0]);
      assert(m && cols.length === 5, 'VIX 行格式不符');
      const d = m[3] + '-' + m[1] + '-' + m[2],
        v = Number(cols[4]);
      if (d > today) continue;
      assert(
        valid(v) && new Date(d).toISOString().slice(0, 10) === d && (!rows.length || d > rows.at(-1)[0]),
        'VIX 收盘数据异常',
      );
      rows.push([d, v]);
    }
    assert(rows[0]?.[0] === '1990-01-02', 'VIX 历史不完整');
    return rows;
  }
  function updateDaily(old, assets, vix) {
    function verify(rows, base) {
      const seen = new Set(rows.map((r) => r[0]));
      assert(
        base.every((r) => seen.has(r[0])),
        '数据源缺少已有日线，沿用本机行情',
      );
    }
    verify(vix, old.vix);
    const dates = new Set(vix.map((r) => r[0]));
    assert(assets.VOO.at(-1)[0] === assets.QQQ.at(-1)[0], 'ETF 更新时点不一致');
    let awaiting = false;
    const result = {};
    for (const s of symbols) {
      let rows = assets[s];
      if (s !== 'BTC') {
        if (rows.at(-1)[0] > vix.at(-1)[0]) {
          awaiting = true;
          rows = rows.filter((r) => r[0] <= vix.at(-1)[0]);
        }
        assert(
          rows.every((r) => r[0] === '1999-12-31' || dates.has(r[0])),
          'VIX 历史出现缺口',
        );
      }
      verify(rows, old.assets[s]);
      result[s] = rows;
    }
    const qqq = new Set(result.QQQ.map((r) => r[0]));
    assert(
      result.VOO.every((r) => qqq.has(r[0])),
      'ETF 交易日不一致',
    );
    return { schema: 1, assets: result, vix, cutoff: result.BTC.at(-1)[0], awaiting };
  }

  // Build an independent view. VIX observations enter only after the VIX bar has closed.
  function hourView(db, feed, symbol) {
    const series = feed[symbol],
      source = series.bars;
    const bars = [],
      available = [],
      vix = feed.VIX.bars;
    const paid = new Map(db.assets[symbol].filter((row) => row[6] > 0).map((row) => [row[0], row[6]]));
    // The hourly endpoint may already contain today's cash distribution before the daily close.
    for (const [d, amount] of series.payouts || []) if (d > db.assets[symbol].at(-1)[0]) paid.set(d, amount);
    const unique = new Map();
    let j = -1;
    for (const [start, end, o, h, l, c, v] of source) {
      const d = day(start);
      bars.push([clock(start, symbol), o, h, l, c, v, paid.get(d) || 0]);
      paid.delete(d);
      while (j + 1 < vix.length && vix[j + 1][1] <= end) ++j;
      if (j < 0) {
        available.push(null);
        continue;
      }
      if (!unique.has(j)) unique.set(j, { time: clock(vix[j][1], symbol), t: vix[j][1], value: vix[j][2] });
      available.push(unique.get(j));
    }
    return {
      assets: { [symbol]: bars },
      frequency: 'hour',
      available,
      times: source,
      missing: series.missing.map((t) => clock(t, symbol)),
      vix: [],
    };
  }
  const bounds = (feed, s) => [day(feed[s].bars[0][0]), day(feed[s].bars.at(-1)[0])];
  function verifyCache(cache, db, seed, now = sec()) {
    assert(
      cache?.version === 2 && cache.feed && cache.db && Number.isFinite(cache.at) && cache.at <= now + 180,
      '缓存版本或时间异常',
    );
    const saved = cache.db;
    assert(saved.schema === 1 && saved.cutoff >= db.cutoff && saved.cutoff <= day(now), '日线缓存已过期');
    for (const s of all) {
      const h = cache.feed[s],
        vix = s === 'VIX';
      const daily = vix ? saved.vix : saved.assets[s];
      const bundled = vix ? db.vix : db.assets[s];
      assert(
        Array.isArray(daily) && daily.length >= bundled.length && daily.at(-1)[0] >= bundled.at(-1)[0],
        '缓存历史不完整',
      );
      assert(
        daily.every(
          (r, i) =>
            /^\d{4}-\d\d-\d\d$/.test(r[0]) &&
            (!i || r[0] > daily[i - 1][0]) &&
            (vix ? valid(r[1]) : good(...r.slice(1, 6)) && Number.isFinite(r[6]) && r[6] >= 0),
        ),
        '缓存日线异常',
      );
      assert(
        h?.bars?.length > 1 &&
          Array.isArray(h.splits) &&
          Array.isArray(h.missing) &&
          h.missing.every(Number.isSafeInteger) &&
          h.quote?.t >= seed[s].quote.t &&
          h.quote.t <= now + 120 &&
          valid(h.quote.price) &&
          h.bars.at(-1)[1] >= seed[s].bars.at(-1)[1],
        '小时缓存不完整',
      );
      assert(
        h.bars.every(
          (r, i) =>
            Number.isSafeInteger(r[0]) &&
            Number.isSafeInteger(r[1]) &&
            r[1] <= now &&
            r[0] < r[1] &&
            r[1] - r[0] <= 3600 &&
            (!i || r[0] >= h.bars[i - 1][1]) &&
            (vix ? valid(r[2]) : good(...r.slice(2))),
        ),
        '缓存小时线异常',
      );
    }
    return cache;
  }
  // A single transaction replaces all cached series. A failed write leaves the previous version intact.
  async function cacheStore(value) {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('hengce.market', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('snapshots');
      request.onsuccess = () => resolve(request.result);
      request.onerror = request.onblocked = () => reject(new Error('无法打开行情缓存'));
    });
    try {
      return await new Promise((resolve, reject) => {
        const write = value !== undefined;
        const transaction = db.transaction('snapshots', write ? 'readwrite' : 'readonly');
        const store = transaction.objectStore('snapshots');
        const request = write ? store.put(value, 'latest') : store.get('latest');
        transaction.oncomplete = () => resolve(request.result);
        transaction.onabort = transaction.onerror = () => reject(new Error('本机行情缓存不可用'));
      });
    } finally {
      db.close();
    }
  }
  const api = {
    symbols,
    all,
    sec,
    day,
    clock,
    zone,
    bounds,
    parseHour,
    mergeHour,
    parseDay,
    parseVix,
    updateDaily,
    hourView,
    verifyCache,
    cacheStore,
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.QLFeed = api;
})(globalThis);
