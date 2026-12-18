(function (root) {
  'use strict';

  const F = QLFeed;
  const $ = (id) => document.getElementById(id);
  const localTime = (t) =>
    new Date(t * 1000).toLocaleTimeString('zh-CN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
  const formattedPrice = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  function create({ bridge, daily, hours, notify, commit }) {
    const initial = { db: daily, feed: hours, version: 2, at: 0, fullAt: 0 };
    let book = initial,
      mode = 'seed',
      lastErrors = [],
      job = null,
      minutes = 5,
      nextCheck = 0,
      timeout,
      cacheOK = true;
    const title = $('sourceStatus'),
      button = $('refreshMarket'),
      tape = $('quoteTape'),
      auto = $('autoMarket');
    const test = window.__hcTesting;
    const key = 'hengce.sync.2';
    function paint() {
      const states = {
        seed: daily.demo ? '模拟数据' : '内置行情',
        cache: '本机缓存',
        loading: '正在更新',
        ready: '已更新',
        partial: '部分更新',
        failed: '更新失败 · 用上次行情',
      };
      const active = job !== null;
      const display = active ? 'loading' : mode;
      const time = book.at ? localTime(book.at) : book.db.cutoff;
      const short = active ? '正在更新' : display === 'failed' ? '更新失败' : states[display];
      const status = states[display] + (active ? '…' : display === 'failed' ? '' : ' · ' + time);
      title.querySelector('span').textContent = short;
      const labelTime = title.querySelector('time');
      labelTime.hidden = active || display === 'failed';
      labelTime.textContent = '· ' + time;
      title.dataset.status = display;
      title.title = [status, ...lastErrors, '更新行情、调整频率或查看数据来源'].join('\n');
      title.setAttribute('aria-label', '行情设置，' + status);
      title.setAttribute('aria-live', 'polite');
      button.hidden = $('autoWrap').hidden = !bridge;
      button.disabled = active;
      button.querySelector('span').textContent = active ? '正在更新' : '更新行情';
      const summary = $('marketSummary');
      summary.textContent = status + (book.at && !active && display !== 'failed' ? '（本机时间）' : '');
      const times = document.createElement('div');
      times.className = 'quoteTimes';
      const focus = tape.contains(document.activeElement) ? document.activeElement.dataset.quote : null;
      tape.innerHTML = F.all
        .map((symbol) => {
          const q = book.feed[symbol].quote;
          const stamp = F.clock(q.t, symbol) + ' ' + F.zone(symbol);
          const change = q.prev > 0 ? (q.price / q.prev - 1) * 100 : null;
          const pct = change === null ? '—' : (change > 0 ? '+' : '') + change.toFixed(2) + '%';
          const prompt = symbol === 'VIX' ? '查看来源和计算说明' : '切换回测标的';
          const manual = lastErrors.some((s) => s.startsWith(symbol + ' 小时')) ? ' · 沿用缓存' : '';
          const selected = tape.dataset.selected === symbol;
          const choice = symbol === 'VIX' ? '' : `data-symbol="${symbol}" aria-pressed="${selected}"`;
          const trend = change > 0 ? 'pos' : change < 0 ? 'neg' : '';
          const note = { QQQ: '纳斯达克 100', VOO: '标普 500', BTC: '比特币', VIX: '波动率指数' }[symbol];
          const price = formattedPrice.format(q.price);
          const detail = `${symbol} · ${note}\n${daily.demo ? '模拟' : ''}最新报价 ${price}（较前收 ${pct}）\n${stamp}${manual}\n${prompt}`;
          times.insertAdjacentHTML('beforeend', `<div><b>${symbol}</b><span>${stamp}${manual}</span></div>`);
          return `<button data-quote="${symbol}" ${choice} class="ticker${selected ? ' active' : ''}${manual ? ' oldQuote' : ''}" title="${detail}" aria-label="${detail}">
            <b class="tickerSymbol">${symbol}</b><span class="tickerQuote"><strong>${price}</strong><em class="${trend}">${pct}</em></span>
          </button>`;
        })
        .join('');
      if (focus) tape.querySelector(`[data-quote="${focus}"]`)?.focus({ preventScroll: true });
      summary.append(times);
      const note = document.createElement('p');
      note.textContent =
        (daily.demo ? '演示用离线快照，价格、成交量、分红与交易日历均为模拟值。' :
          bridge ? '报价可能延迟。' : '离线快照，桌面版可联网更新。') + '回测仅使用已收盘的 K 线。';
      summary.append(note);
      if (lastErrors.length) {
        const warn = document.createElement('p');
        warn.className = 'quoteWarning';
        warn.textContent = lastErrors.join('\n');
        summary.append(warn);
      }
    }
    async function hydrate() {
      if (bridge) {
        try {
          const pref = localStorage.getItem(key);
          if (pref != null && ['0', '5', '15'].includes(pref)) minutes = Number(pref);
        } catch {}
        try {
          const cache = await F.cacheStore();
          if (cache) {
            book = F.verifyCache(cache, daily, hours);
            mode = 'cache';
            commit(book, true);
          }
        } catch (e) {
          lastErrors = ['未读取到有效本机缓存，已采用内置数据'];
        }
      }
      auto.value = String(minutes);
      paint();
    }
    function plan() {
      nextCheck = minutes ? Date.now() + minutes * 60000 : Infinity;
    }
    function refresh(manual = true, force = false) {
      if (!bridge || job) return;
      const now = F.sec();
      // Recheck the daily endpoints soon after the regular US close and once the VIX file catches up.
      const sinceFull = now - (book.fullAt || 0);
      const et = F.clock(now, 'QQQ');
      const needDaily =
        book.db.assets.QQQ.at(-1)[0] < et.slice(0, 10) &&
        et.slice(11) >= '16:00' &&
        F.day(book.feed.QQQ.quote.t) === et.slice(0, 10);
      const full =
        force ||
        manual ||
        !book.fullAt ||
        sinceFull >= 3 * 3600 ||
        ((needDaily || book.db.awaiting) && sinceFull >= 15 * 60) ||
        F.day(book.fullAt) !== F.day(now) ||
        book.db.cutoff < F.day(now - 86400) ||
        F.all.some((s) => now - book.feed[s].checked > 3 * 86400);
      job = { full, manual, hours: {}, days: {}, errors: [], received: 0 };
      plan();
      paint();
      timeout = setTimeout(() => abort('行情更新超时，仍可使用上次行情'), 115000);
      try {
        bridge.postMessage(full ? 'market:full' : 'market:quick');
      } catch {
        abort('无法启动行情更新');
      }
    }
    function abort(reason, blocked = false) {
      const manual = job?.manual;
      clearTimeout(timeout);
      job = null;
      if (!blocked) {
        lastErrors = [reason];
        mode = 'failed';
      }
      plan();
      paint();
      if (manual) notify(reason);
    }
    async function finish() {
      clearTimeout(timeout);
      const batch = job,
        errors = batch.errors;
      const feed = { ...book.feed };
      let db = book.db,
        fullAt = book.fullAt,
        success = 0;
      for (const s of F.all) {
        if (!batch.hours[s]) continue;
        try {
          feed[s] = F.mergeHour(feed[s], batch.hours[s], batch.full);
          success++;
        } catch (e) {
          errors.push(s + ' 小时 · ' + e.message);
          fullAt = 0;
        }
      }
      if (batch.full && F.all.every((s) => batch.days[s])) {
        try {
          db = F.updateDaily(db, batch.days, batch.days.VIX);
          if (db.awaiting) errors.push('等待 Cboe 发布同日 VIX，ETF 日线保留至上次共同收盘。');
          success++;
        } catch (e) {
          errors.push('日线 · ' + e.message);
        }
      }
      if (!success) {
        lastErrors = errors;
        mode = 'failed';
      } else {
        const at = F.sec();
        if (batch.full) fullAt = errors.some((msg) => !msg.startsWith('等待 Cboe')) ? 0 : at;
        else if (db.awaiting) errors.push('等待 Cboe 发布同日 VIX，ETF 日线沿用上次共同收盘。');
        const next = { version: 2, db, feed, at, fullAt };
        try {
          commit(next, false);
          book = next;
        } catch (e) {
          abort('新行情无法通过回测校验，继续使用原有行情');
          return;
        }
        try {
          await F.cacheStore(book);
          cacheOK = true;
        } catch {
          cacheOK = false;
          errors.push('本次行情未能保存到本机缓存');
        }
        lastErrors = errors;
        mode = errors.length ? 'partial' : 'ready';
      }
      job = null;
      title.dataset.saved = String(cacheOK);
      title.dataset.batch = batch.full ? 'full' : 'quick';
      title.dataset.received = String(batch.received);
      plan();
      paint();
      if (batch.manual)
        notify(
          mode === 'ready'
            ? '已更新报价和已收盘的 K 线'
            : (mode === 'failed' ? '更新失败，已保留原行情。' : '部分行情已更新。') +
                (lastErrors[0] || '点击状态查看详情。'),
        );
    }
    function receive(event) {
      const raw = event.data;
      if (!job || typeof raw !== 'string' || !raw.startsWith('feed/')) return;
      const split = raw.indexOf('\n');
      if (split < 0) return;
      const [, kind, frequency, symbol] = raw.slice(0, split).split('/');
      const body = raw.slice(split + 1);
      if (kind === 'blocked') {
        abort(body, body.startsWith('请在'));
        return;
      }
      if (kind === 'done') {
        finish().catch(() => abort('行情处理失败，已保留原数据。'));
        return;
      }
      if (!F.all.includes(symbol) || !['day', 'hour'].includes(frequency)) return;
      const hourly = frequency === 'hour';
      try {
        if (kind === 'error') throw new Error(body.slice(0, 80));
        if (kind !== 'part') return;
        if (hourly) job.hours[symbol] = F.parseHour(symbol, body);
        else job.days[symbol] = symbol === 'VIX' ? F.parseVix(body) : F.parseDay(symbol, body);
        job.received++;
      } catch (e) {
        const message = e instanceof SyntaxError ? '数据格式异常' : e.message;
        job.errors.push(symbol + (hourly ? ' 小时' : ' 日线') + ' · ' + message);
      }
    }
    function start() {
      if (!bridge) return;
      bridge.addEventListener('message', receive);
      auto.addEventListener('change', () => {
        minutes = Number(auto.value);
        try {
          localStorage.setItem(key, String(minutes));
        } catch {}
        plan();
        if (minutes && mode === 'seed') refresh(false);
        notify(
          minutes
            ? '工作台打开时每 ' + minutes + ' 分钟刷新一次'
            : '已关闭自动更新，可点「更新行情」手动获取',
        );
      });
      if (test) {
        if (test === 'online') window.hengceTestTick = () => refresh(false);
        return;
      }
      const tick = () => {
        if (!document.hidden && minutes && !job && Date.now() >= nextCheck) refresh(false);
      };
      setInterval(tick, 15000);
      document.addEventListener('visibilitychange', tick);
      if (minutes) refresh(false);
    }
    return {
      start,
      hydrate,
      refresh,
      paint,
      errors: () => lastErrors,
      summary: () => ({ mode, at: book.at, fullAt: book.fullAt }),
    };
  }
  root.QLLive = { create };
})(globalThis);
