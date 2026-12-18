(function (root) {
  'use strict';
  // Static indicator series are calculated once. Position variables are evaluated after each close.

  const finite = Number.isFinite;
  const at = (series, i, state) =>
    typeof series === 'number' ? series : typeof series === 'function' ? series(i, state) : series[i];
  const make = (length, project) => {
    const result = new Float64Array(length);
    for (let i = 0; i < length; i++) result[i] = project(i);
    return result;
  };
  function roll(a, n, method = 'MA') {
    const r = new Float64Array(a.length).fill(NaN);
    let sum = 0,
      weighted = 0,
      count = 0,
      mean = 0,
      m2 = 0;
    for (let i = 0; i < a.length; i++) {
      const x = a[i];
      if (!finite(x)) {
        count = sum = weighted = mean = m2 = 0;
        continue;
      }
      if (count === n) {
        const out = a[i - n];
        weighted -= sum;
        sum -= out;
        if (n > 1 && method === 'STD') {
          const old = mean;
          mean += (mean - out) / (n - 1);
          m2 -= (out - old) * (out - mean);
        }
        count--;
      }
      ++count;
      sum += x;
      weighted += count * x;
      if (method === 'STD') {
        if (count === 1) {
          mean = x;
          m2 = 0;
        } else {
          const d = x - mean;
          mean += d / count;
          m2 += d * (x - mean);
        }
      }
      if (count < n) continue;
      if (method === 'STD') r[i] = Math.sqrt(Math.max(0, m2) / n);
      else if (method === 'WMA') r[i] = weighted / ((n * (n + 1)) / 2);
      else if (method === 'MA') r[i] = sum / n;
      else if (method === 'ALL') r[i] = +(sum === n);
      else if (method === 'ANY') r[i] = +(sum > 0);
      else r[i] = sum;
    }
    return r;
  }
  function smooth(a, n, alpha = 2 / (n + 1), seed = NaN) {
    let prev = seed,
      sum = 0,
      count = 0;
    return make(a.length, (i) => {
      if (!finite(a[i])) {
        count = sum = 0;
        prev = seed;
        return NaN;
      }
      if (finite(prev)) return (prev += alpha * (a[i] - prev));
      sum += a[i];
      if (++count === n) return (prev = sum / n);
      return NaN;
    });
  }
  function extreme(a, n, highest) {
    const queue = new Int32Array(a.length);
    let left = 0,
      right = 0,
      valid = 0;
    return make(a.length, (i) => {
      if (!finite(a[i])) {
        left = right = valid = 0;
        return NaN;
      }
      if (left < right && queue[left] <= i - n) ++left;
      while (right > left && (highest ? a[i] >= a[queue[right - 1]] : a[i] <= a[queue[right - 1]])) --right;
      queue[right++] = i;
      return ++valid >= n ? a[queue[left]] : NaN;
    });
  }
  function ratio(up, down) {
    return make(up.length, (i) => (up[i] + down[i] === 0 ? 50 : (100 * up[i]) / (up[i] + down[i])));
  }
  function rsi(a, n) {
    const up = make(a.length, (i) => Math.max(0, a[i] - a[i - 1]));
    const down = make(a.length, (i) => Math.max(0, a[i - 1] - a[i]));
    return ratio(smooth(up, n, 1 / n), smooth(down, n, 1 / n));
  }
  // Booleans use 1 / 0. A missing history window remains NaN, including under NOT.
  function scalar(op, l, r) {
    if (op === 'AND') return l === 0 || r === 0 ? 0 : l === 1 && r === 1 ? 1 : NaN;
    if (op === 'OR') return l === 1 || r === 1 ? 1 : l === 0 && r === 0 ? 0 : NaN;
    if (!finite(l) || (r !== undefined && !finite(r))) return NaN;
    let val;
    switch (op) {
      case 'NEG':
        return -l;
      case 'NOT':
        return +(l === 0);
      case 'ABS':
        return Math.abs(l);
      case 'MIN':
        return Math.min(l, r);
      case 'MAX':
        return Math.max(l, r);
      case '>':
        return +(l > r);
      case '<':
        return +(l < r);
      case '>=':
        return +(l >= r);
      case '<=':
        return +(l <= r);
      case '==':
        return +(l === r);
      case '!=':
        return +(l !== r);
      case '+':
        val = l + r;
        break;
      case '-':
        val = l - r;
        break;
      case '*':
        val = l * r;
        break;
      case '/':
        val = l / r;
        break;
      default:
        throw new Error('未实现的算符 ' + op);
    }
    return finite(val) ? val : NaN;
  }
  const pointOps = new Set([
    'AND',
    'OR',
    'NOT',
    'NEG',
    'ABS',
    'MAX',
    'MIN',
    '>',
    '<',
    '>=',
    '<=',
    '==',
    '!=',
    '+',
    '-',
    '*',
    '/',
  ]);
  function loadMarket(data, symbol) {
    const bars = data.assets[symbol];
    if (!bars || bars.length < 2) throw new Error('缺少标的行情');
    const length = bars.length,
      dates = bars.map((r) => r[0]),
      vixDays = [];
    const fields = {};
    for (const [pos, key] of ['OPEN', 'HIGH', 'LOW', 'CLOSE', 'VOL', 'DIV'].entries()) {
      fields[key] = make(length, (i) => bars[i][pos + 1]);
    }

    const hourly = data.frequency === 'hour';
    let j = -1;
    fields.VIX = make(length, (i) => {
      if (hourly) {
        const latest = data.available[i];
        vixDays.push(latest?.time || '');
        return latest?.value ?? NaN;
      }
      while (j + 1 < data.vix.length && data.vix[j + 1][0] <= dates[i]) ++j;
      vixDays.push(j >= 0 ? data.vix[j][0] : '');
      return j >= 0 ? data.vix[j][1] : NaN;
    });
    fields.VIX_NEW = make(length, (i) =>
      hourly
        ? +(!!data.available[i] && data.available[i].t > (i ? data.times[i - 1][1] : data.times[i][0]))
        : +(dates[i] === vixDays[i]),
    );
    fields.RET = make(length, (i) => fields.CLOSE[i] / fields.CLOSE[i - 1] - 1);
    fields.HOUR = make(length, (i) => (hourly ? Number(dates[i].slice(11, 13)) : symbol === 'BTC' ? 0 : 9));
    fields.MINUTE = make(length, (i) =>
      hourly ? Number(dates[i].slice(14, 16)) : symbol === 'BTC' ? 0 : 30,
    );
    fields.WEEKDAY = make(length, (i) => new Date(dates[i].slice(0, 10)).getUTCDay() || 7);
    fields.MONTH = make(length, (i) => +dates[i].slice(5, 7));
    fields.DAY = make(length, (i) => +dates[i].slice(8, 10));
    const scale = symbol === 'BTC' ? 365 * (hourly ? 24 : 1) : 252 * (hourly ? 7 : 1);
    return {
      symbol,
      bars,
      dates,
      vixDays,
      length,
      fields,
      scale,
      hourly,
      missing: data.missing || [],
      times: data.times,
    };
  }

  function indicator(market, id, values) {
    const { length: L, scale, fields: F } = market;
    const { CLOSE: c, HIGH: h, LOW: l, VOL: v } = F;
    const seq = (fn) => make(L, fn);
    const asSeq = (x) => (typeof x === 'number' ? new Float64Array(L).fill(x) : x);
    const [a, b, t] = values;
    const tr = () =>
      seq((i) =>
        i ? Math.max(h[i] - l[i], Math.abs(h[i] - c[i - 1]), Math.abs(l[i] - c[i - 1])) : h[i] - l[i],
      );
    const typical = () => seq((i) => (h[i] + l[i] + c[i]) / 3);
    let output;
    switch (id) {
      case 'MA':
      case 'WMA':
      case 'STD':
      case 'ALL':
      case 'ANY':
      case 'COUNT':
      case 'SUM':
        return roll(asSeq(a), b, id);
      case 'EMA':
        return smooth(asSeq(a), b);
      case 'RSI':
        return rsi(asSeq(a), b);
      case 'HHV':
      case 'LLV':
        return extreme(asSeq(a), b, id === 'HHV');
      case 'MOM':
      case 'ROC':
      case 'REF': {
        const x = asSeq(a);
        return seq((i) =>
          i < b
            ? NaN
            : id === 'REF'
              ? x[i - b]
              : id === 'MOM'
                ? x[i] - x[i - b]
                : x[i - b] === 0
                  ? NaN
                  : x[i] / x[i - b] - 1,
        );
      }
      case 'CROSSUP':
      case 'CROSSDOWN': {
        const x = asSeq(a),
          y = asSeq(b);
        return seq((i) => {
          if (!i || !finite(x[i]) || !finite(y[i]) || !finite(x[i - 1]) || !finite(y[i - 1])) return NaN;
          return +(id === 'CROSSUP'
            ? x[i] > y[i] && x[i - 1] <= y[i - 1]
            : x[i] < y[i] && x[i - 1] >= y[i - 1]);
        });
      }
      case 'DIF':
      case 'DEA':
      case 'HIST': {
        const fast = smooth(c, a),
          slow = smooth(c, b),
          dif = seq((i) => fast[i] - slow[i]);
        if (id === 'DIF') return dif;
        const signal = smooth(dif, t);
        return id === 'DEA' ? signal : seq((i) => dif[i] - signal[i]);
      }
      case 'ATR':
        return smooth(tr(), a, 1 / a);
      case 'TR':
        return tr();
      case 'PDI':
      case 'MDI':
      case 'ADX': {
        const plus = seq((i) => (i ? Math.max(h[i] - h[i - 1], 0) : NaN));
        const minus = seq((i) => (i ? Math.max(l[i - 1] - l[i], 0) : NaN));
        const ranges = tr();
        ranges[0] = NaN;
        const atr = smooth(ranges, a, 1 / a);
        const p = smooth(
          seq((i) => (!i ? NaN : plus[i] > minus[i] ? plus[i] : 0)),
          a,
          1 / a,
        );
        const m = smooth(
          seq((i) => (!i ? NaN : minus[i] > plus[i] ? minus[i] : 0)),
          a,
          1 / a,
        );
        if (id === 'ADX')
          return smooth(
            seq((i) => (p[i] + m[i] === 0 ? 0 : (100 * Math.abs(p[i] - m[i])) / (p[i] + m[i]))),
            a,
            1 / a,
          );
        return seq((i) => (atr[i] === 0 ? 0 : (100 * (id === 'PDI' ? p[i] : m[i])) / atr[i]));
      }
      case 'K':
      case 'D':
      case 'J':
      case 'WR': {
        const hi = extreme(h, a, true),
          lo = extreme(l, a, false);
        const rsv = seq((i) => (hi[i] === lo[i] ? 50 : (100 * (c[i] - lo[i])) / (hi[i] - lo[i])));
        if (id === 'WR') return seq((i) => rsv[i] - 100);
        const k = smooth(rsv, a, 1 / 3, 50);
        if (id === 'K') return k;
        const d = smooth(k, a, 1 / 3, 50);
        return id === 'D' ? d : seq((i) => 3 * k[i] - 2 * d[i]);
      }
      case 'CCI': {
        const price = typical(),
          average = roll(price, a);
        return seq((i) => {
          if (i < a - 1) return NaN;
          let dev = 0;
          for (let j = i - a + 1; j <= i; j++) dev += Math.abs(price[j] - average[i]);
          return dev === 0 ? 0 : (price[i] - average[i]) / ((0.015 * dev) / a);
        });
      }
      case 'BOLL_MID':
        return roll(c, a);
      case 'BOLL_UP':
      case 'BOLL_LOW':
      case 'BIAS': {
        const avg = roll(c, a);
        if (id === 'BIAS') return seq((i) => c[i] / avg[i] - 1);
        const sd = roll(c, a, 'STD');
        return seq((i) => avg[i] + (id === 'BOLL_UP' ? 1 : -1) * b * sd[i]);
      }
      case 'HV': {
        const sd = roll(
          seq((i) => Math.log(c[i] / c[i - 1])),
          a,
          'STD',
        );
        return seq((i) => sd[i] * Math.sqrt((scale * a) / (a - 1)));
      }
      case 'DD': {
        const top = extreme(c, a, true);
        return seq((i) => c[i] / top[i] - 1);
      }
      case 'VMA':
        return roll(v, a);
      case 'VRATIO': {
        const avg = roll(v, a);
        return seq((i) => (avg[i] === 0 ? NaN : v[i] / avg[i]));
      }
      case 'VWMA':
      case 'CMF': {
        const amount = roll(v, a, 'SUM');
        const weighted = roll(
          seq(
            (i) =>
              v[i] * (id === 'VWMA' ? c[i] : h[i] === l[i] ? 0 : (2 * c[i] - l[i] - h[i]) / (h[i] - l[i])),
          ),
          a,
          'SUM',
        );
        return seq((i) => (amount[i] === 0 ? NaN : weighted[i] / amount[i]));
      }
      case 'MFI': {
        const p = typical();
        const up = roll(
          seq((i) => (!i ? NaN : p[i] > p[i - 1] ? p[i] * v[i] : 0)),
          a,
          'SUM',
        );
        const down = roll(
          seq((i) => (!i ? NaN : p[i] < p[i - 1] ? p[i] * v[i] : 0)),
          a,
          'SUM',
        );
        return ratio(up, down);
      }
      case 'OBV': {
        let balance = 0;
        return seq((i) => (i ? (balance += Math.sign(c[i] - c[i - 1]) * v[i]) : 0));
      }
      default:
        throw new Error('未实现的指标 ' + id);
    }
  }

  // Each worker owns a bounded cache for ONE immutable market snapshot. Only static
  // arrays/scalars can be reused. Position state and dynamic closures are per plan.
  function seriesCache(market, bytes = 12 * 1024 * 1024) {
    return {
      market,
      ids: new WeakMap(),
      values: new Map(),
      next: 1,
      hits: 0,
      capacity: Math.max(8, Math.min(512, Math.floor(bytes / (market.length * 8)))),
    };
  }
  function evaluator(market, cache = null) {
    if (cache && cache.market !== market) throw new Error('指标缓存与行情不一致');
    const memory = new WeakMap(),
      ids = cache ? cache.ids : new WeakMap(),
      shared = new Map(),
      tracked = [];
    let nextId = 1,
      weight = 0;
    const key = (v) => {
      if (typeof v === 'number') return '#' + v;
      if (!ids.has(v)) ids.set(v, cache ? cache.next++ : nextId++);
      return ids.get(v);
    };
    function describe(ast) {
      if (ast.op === 'literal')
        return ast.type === 'boolean' ? (ast.value ? 'TRUE' : 'FALSE') : String(ast.value);
      if (ast.op === 'field') return ast.name;
      return (
        ast.op +
        '(' +
        ast.args
          .map((a) => (a.op === 'literal' ? a.value : a.op === 'field' ? a.name : a.op + '…'))
          .join(', ') +
        ')'
      );
    }
    function read(ast) {
      if (memory.has(ast)) return memory.get(ast);
      if (ast.op === 'literal') return ast.value;
      if (ast.op === 'field' && !ast.dynamic) return market.fields[ast.name];
      const args = ast.args.map(read);
      const sid = (ast.op === 'field' ? ast.name : ast.op) + '|' + args.map(key).join('/');
      if (shared.has(sid)) return shared.get(sid);
      weight += ast.op === 'CCI' ? Math.max(1, args[0] / 14) : 1;
      if (weight > 600) throw new Error('规则计算量过大，请拆开或减少指标');
      if (cache && !ast.dynamic && cache.values.has(sid)) {
        const value = cache.values.get(sid);
        cache.hits++;
        cache.values.delete(sid);
        cache.values.set(sid, value);
        shared.set(sid, value);
        memory.set(ast, value);
        return value;
      }
      const [l, r] = args;
      let val;
      if (ast.dynamic) {
        if (ast.op === 'field') {
          val = (i, state) => state[ast.name];
        } else {
          let lastState = null,
            lastIndex = -1,
            lastValue;
          val = (i, state) => {
            if (i !== lastIndex || lastState !== state) {
              lastState = state;
              lastIndex = i;
              lastValue = scalar(ast.op, at(l, i, state), r === undefined ? undefined : at(r, i, state));
            }
            return lastValue;
          };
        }
      } else if (pointOps.has(ast.op)) {
        if (args.every((x) => typeof x === 'number')) val = scalar(ast.op, l, r);
        else
          val = make(market.length, (i) => scalar(ast.op, at(l, i), r === undefined ? undefined : at(r, i)));
      } else {
        val = indicator(market, ast.op, args);
        if (ast.type === 'number' && tracked.length < 12) tracked.push({ name: describe(ast), values: val });
      }
      if (cache && !ast.dynamic) {
        cache.values.set(sid, val);
        if (cache.values.size > cache.capacity) cache.values.delete(cache.values.keys().next().value);
      }
      memory.set(ast, val);
      shared.set(sid, val);
      return val;
    }
    return { read, tracked };
  }
  const api = { at, loadMarket, evaluator, seriesCache, make, roll, smooth, extreme, indicator, scalar };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.QLIndicators = api;
})(globalThis);
