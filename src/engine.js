(function (root, I) {
  'use strict';

  const { at, evaluator } = I;
  const DAY = 86400000;
  function validDate(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s) || !Number.isFinite(Date.parse(s)))
      return false;
    return new Date(s).toISOString().slice(0, 10) === s;
  }
  function range(market, settings) {
    const { start, end, capital, fee, slip, dividends } = settings;
    if (!validDate(start) || !validDate(end) || start > end)
      throw new Error('请检查日期，开始日须早于或等于结束日');
    if (start < market.dates[0].slice(0, 10) || end > market.dates.at(-1).slice(0, 10))
      throw new Error(`可用日期为 ${market.dates[0]} 至 ${market.dates.at(-1)}`);
    if (!Number.isFinite(capital) || capital < 1 || capital > 1e12)
      throw new Error('初始资金范围为 1 至 1 万亿美元');
    if (![fee, slip].every((x) => Number.isFinite(x) && x >= 0 && x <= 10))
      throw new Error('手续费和滑点都应在 0% 至 10% 之间');
    if (typeof dividends !== 'boolean') throw new Error('请检查分红选项');
    const first = market.dates.findIndex((s) => s >= start);
    let last = market.length - 1;
    while (last >= 0 && market.dates[last].slice(0, 10) > end) last--;
    if (first < 0 || last <= first)
      throw new Error(market.hourly ? '所选区间至少需要两根已收盘的小时线' : '所选区间至少需要两根完整日线');
    return windowAt(market, first, last, start, end);
  }
  // Use exact inclusive bar indices. Hourly validation may split a trading day.
  function span(market, first, last) {
    if (
      !Number.isInteger(first) ||
      !Number.isInteger(last) ||
      first < 0 ||
      last >= market.length ||
      last <= first
    )
      throw new Error('计算区间至少需要两根已收盘的 K 线');
    const days =
      (Date.parse(market.dates[last].slice(0, 10)) - Date.parse(market.dates[first].slice(0, 10))) / DAY + 1;
    return { first, last, days, n: last - first + 1 };
  }
  function windowAt(market, first, last, requestedStart, requestedEnd) {
    const limits = span(market, first, last);
    const dates = market.dates.slice(first, last + 1);
    const gaps = (market.missing || []).filter((stamp) =>
      requestedStart
        ? stamp.slice(0, 10) >= requestedStart && stamp.slice(0, 10) <= requestedEnd
        : stamp >= dates[0] && stamp <= dates.at(-1),
    );
    return { ...limits, dates, gaps };
  }
  const empty = () => ({ PNL: NaN, TRAIL: NaN, BARS: 0, ENTRY: NaN, HELD: 0 });
  const action = (held, buy, sell) =>
    held ? (sell === 1 ? 'sell' : '') : buy === 1 && sell !== 1 ? 'buy' : '';
  function simulate(market, config, plan = null, batch = null) {
    // Both modes share the execution loop. In bulk runs only the statistics are retained.
    const detailed = !batch;
    const window = batch?.window || range(market, config),
      { first, last, n, days } = window;
    const { fields: F, scale } = market;
    const capital = config.capital,
      fee = config.fee / 100,
      slip = config.slip / 100;
    const ev = batch?.ev || evaluator(market);
    const buy = plan ? ev.read(plan.buy) : 0,
      sell = plan ? ev.read(plan.sell) : 0;
    const equity = detailed && new Float64Array(n),
      drawdown = detailed && new Float64Array(n),
      position = detailed && new Uint8Array(n),
      buySignal = detailed && new Float64Array(n).fill(NaN),
      sellSignal = detailed && new Float64Array(n).fill(NaN),
      returns = detailed && new Float64Array(n),
      signals = detailed && [],
      trades = detailed && [],
      periods = detailed && {},
      monthly = detailed && {};
    let previousValue = capital,
      fills = 0;
    let money = capital,
      qty = 0,
      invested = 0,
      entry = NaN,
      entryDay = -1,
      highWater = 0;
    let maxEq = capital,
      maxIndex = -1,
      lowest = 0,
      ddBegin = -1,
      ddEnd = -1,
      occupied = 0;
    let costs = 0,
      slippage = 0,
      dividendTotal = 0,
      wins = 0,
      rounds = 0,
      conflicts = 0;
    let sumR = 0,
      M2 = 0,
      validBuy = 0,
      validSell = 0,
      pending = '',
      signalDate = '',
      next = '';
    const prev = empty();
    if (!plan) {
      pending = 'buy';
    } else if (first > 0) {
      const preBuy = at(buy, first - 1, prev),
        preSell = at(sell, first - 1, prev);
      pending = action(false, preBuy, preSell);
      if (preBuy === 1 && preSell === 1) conflicts++;
      signalDate = market.dates[first - 1];
    }
    for (let idx = 0; idx < n; idx++) {
      const i = first + idx,
        date = market.dates[i],
        open = F.OPEN[i],
        close = F.CLOSE[i];
      // Ex-date belongs to the previous close's holders, including sellers at today's open.
      const payout = config.dividends ? qty * F.DIV[i] : 0;
      dividendTotal += payout;
      if (pending) {
        const entering = pending === 'buy',
          price = open * (entering ? 1 + slip : 1 - slip);
        if (entering) {
          invested = money;
          entry = price;
          entryDay = idx;
          highWater = invested;
          qty = money / (price * (1 + fee));
          money = 0;
        }
        const gross = qty * price,
          commission = gross * fee,
          friction = qty * Math.abs(open - price);
        costs += commission;
        slippage += friction;
        if (!entering) {
          money = gross - commission + payout;
          rounds++;
          if (money > invested) wins++;
        }
        fills++;
        if (detailed)
          trades.push({
            idx,
            date,
            side: pending,
            signalDate,
            price,
            qty,
            gross,
            fee: commission,
            slip: friction,
            open,
            net: entering ? -invested : money,
            profit: entering ? null : money - invested,
            rate: entering ? null : money / invested - 1,
            heldBars: entering ? null : idx - entryDay,
            vix: signalDate ? F.VIX[i - 1] : null,
          });
        if (!entering) {
          qty = 0;
          entry = NaN;
          entryDay = -1;
          invested = highWater = 0;
        }
      }
      if (qty > 0 && payout > 0) qty += payout / close;
      const value = money + qty * close;
      if (!Number.isFinite(value) || value <= 0)
        throw new Error('模拟资产数值超出可用范围，请缩短日期或调整成本');
      const held = qty > 0;
      if (detailed) {
        equity[idx] = value;
        position[idx] = +held;
      }
      occupied += +held;
      const lastValue = previousValue;
      previousValue = value;
      const r = value / lastValue - 1;
      if (detailed) returns[idx] = r;
      const oldMean = sumR;
      sumR += (r - oldMean) / (idx + 1);
      M2 += (r - oldMean) * (r - sumR);
      if (detailed) {
        const year = date.slice(0, 4),
          ym = date.slice(0, 7);
        if (!periods[year]) periods[year] = { base: lastValue, first: date };
        if (!monthly[ym]) monthly[ym] = { base: lastValue, first: date };
        for (const row of [periods[year], monthly[ym]]) {
          row.end = date;
          row.value = value;
          row.return = value / row.base - 1;
        }
      }
      if (value >= maxEq) {
        maxEq = value;
        maxIndex = idx;
      }
      const draw = value / maxEq - 1;
      if (detailed) drawdown[idx] = draw;
      if (draw < lowest) {
        lowest = draw;
        ddBegin = maxIndex;
        ddEnd = idx;
      }
      pending = '';
      if (plan) {
        if (held) highWater = Math.max(highWater, value);
        const state = held
          ? {
              PNL: value / invested - 1,
              TRAIL: value / highWater - 1,
              BARS: idx - entryDay + 1,
              ENTRY: entry,
              HELD: 1,
            }
          : prev;
        const b = at(buy, i, state);
        const s = at(sell, i, state);
        if (detailed) {
          buySignal[idx] = b;
          sellSignal[idx] = s;
        }
        validBuy += +Number.isFinite(b);
        validSell += +Number.isFinite(s);
        if (b === 1 && s === 1) conflicts++;
        pending = action(held, b, s);
        signalDate = date;
        if (detailed && pending) signals.push({ idx, side: pending });
        if (i === last) next = pending;
      }
    }
    const end = previousValue,
      std = Math.sqrt(Math.max(0, M2 / (n - 1)));
    const cagr = days >= 365 ? Math.pow(end / capital, 365.2425 / days) - 1 : null;
    const volatility = n >= 30 ? std * Math.sqrt(scale) : null;
    const sharpe = n >= 30 && std > 1e-13 ? (sumR / std) * Math.sqrt(scale) : null;
    const stats = {
      end,
      total: end / capital - 1,
      profit: end - capital,
      cagr,
      maxDD: lowest,
      ddBegin,
      ddEnd,
      exposure: occupied / n,
      volatility,
      sharpe,
      winRate: rounds ? wins / rounds : null,
      wins,
      rounds,
      fees: costs,
      slip: slippage,
      dividends: dividendTotal,
      fills,
      conflicts,
      validBuy,
      validSell,
      next,
      held: qty > 0,
      qty,
    };
    if (!detailed) return stats;
    return {
      window,
      stats,
      plan,
      periods,
      monthly,
      trades,
      signals,
      equity,
      position,
      returns,
      drawdown,
      buySignal,
      sellSignal,
      tracked: ev.tracked,
      reportConfig: { ...config },
    };
  }

  // Reconstruct the actual position at a historical close, including an optional pre-start bar.
  function explain(market, result, j) {
    const i = result.window.first + j;
    if (!result.plan || !Number.isInteger(j) || j < -1 || i < 0 || j >= result.window.n)
      throw new Error('当前 K 线没有可复核的规则信号');
    const ev = evaluator(market);
    let state = empty();
    if (j >= 0 && result.position[j]) {
      const open = result.trades.findLast((t) => t.idx <= j && t.side === 'buy');
      const basis = -open.net;
      let top = basis;
      for (let k = open.idx; k <= j; k++) top = Math.max(top, result.equity[k]);
      state = {
        PNL: result.equity[j] / basis - 1,
        TRAIL: result.equity[j] / top - 1,
        BARS: j - open.idx + 1,
        ENTRY: open.price,
        HELD: 1,
      };
    }
    const read = (x, offset = 0) => (i + offset < 0 ? NaN : at(ev.read(x), i + offset, state));
    const seen = new Set(),
      checks = [];
    const join = new Set(['AND', 'OR']),
      cmp = new Set(['>', '>=', '<', '<=', '==', '!=', 'CROSSUP', 'CROSSDOWN']);
    function label(x, depth = 0) {
      if (x.op === 'field') return x.name;
      if (x.op === 'literal') return x.type === 'boolean' ? (x.value ? 'TRUE' : 'FALSE') : String(x.value);
      if (depth > 3) return x.op + '(…)';
      const args = x.args.map((a) => label(a, depth + 1));
      if (['+', '-', '*', '/', '>', '>=', '<', '<=', '==', '!=', 'AND', 'OR'].includes(x.op))
        return '(' + args.join(' ' + x.op + ' ') + ')';
      return x.op + '(' + args.join(', ') + ')';
    }
    function inspect(x, side) {
      if (seen.has(x) || checks.length >= 40) return;
      seen.add(x);
      if (join.has(x.op)) {
        x.args.forEach((arg) => inspect(arg, side));
        return;
      }
      const fact = { side, expression: label(x), met: read(x), op: x.op };
      if (cmp.has(x.op)) {
        fact.values = x.args.map((a) => read(a));
        if (x.op.startsWith('CROSS')) fact.previous = x.args.map((a) => read(a, -1));
      }
      checks.push(fact);
    }
    const buy = read(result.plan.buy),
      sell = read(result.plan.sell);
    inspect(result.plan.buy, 'buy');
    seen.clear();
    inspect(result.plan.sell, 'sell');
    return { date: market.dates[i], i, state, buy, sell, checks, action: action(state.HELD, buy, sell) };
  }

  // Re-run both subperiods with the same capital and parameters. Do not carry positions through the split.
  function split(market, config, plan, cutoff) {
    const { dates, n } = range(market, config);
    const k = dates.findIndex((day) => day >= cutoff);
    if (!validDate(cutoff) || k < 2 || k > n - 2) throw new Error('分界日两侧都需要至少两根已收盘的 K 线');
    const left = simulate(market, { ...config, end: dates[k - 1].slice(0, 10) }, plan);
    const right = simulate(market, { ...config, start: dates[k].slice(0, 10) }, plan);
    return { left: left.stats, right: right.stats, leftEnd: dates[k - 1], rightStart: dates[k] };
  }

  function summarize(market, config, plan, window, ev) {
    return simulate(market, config, plan, { window, ev });
  }
  const api = { simulate, summarize, span, windowAt, split, explain, range, action, validDate };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.QLEngine = api;
})(
  globalThis,
  typeof module === 'object' && module.exports ? require('./indicators.js') : globalThis.QLIndicators,
);
