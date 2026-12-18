(function (root, R, I, E) {
  'use strict';

  // A candidate is an index, never a pre-expanded copy of an entire rule or curve.
  const MAX_COMBINATIONS = 10000000,
    MAX_AXIS = 10000,
    TOP = 100;
  const METRICS = ['total', 'maxDD', 'sharpe'];
  const finite = Number.isFinite;
  const numeric = /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)%?$/;
  const clean = (s) =>
    String(s ?? '')
      .normalize('NFKC')
      .replace(/[−–—]/g, '-')
      .trim();
  function integer(v, lo, hi, name) {
    const x = Number(v);
    if (clean(v) === '' || !Number.isSafeInteger(x) || x < lo || x > hi)
      throw new Error(`${name}应为 ${lo} 至 ${hi} 的整数`);
    return x;
  }
  function decimal(x) {
    if (!finite(x) || Math.abs(x) > 1e15) throw new Error('参数数值超出范围');
    const [mantissa, exponent] = String(Math.abs(x)).split('e');
    const sign = x < 0 ? '-' : '';
    if (!exponent) return sign + mantissa;
    const digits = mantissa.replace('.', '');
    const n = (mantissa.indexOf('.') < 0 ? mantissa.length : mantissa.indexOf('.')) + Number(exponent);
    return (
      sign +
      (n <= 0
        ? '0.' + '0'.repeat(-n) + digits
        : n >= digits.length
          ? digits.padEnd(n, '0')
          : digits.slice(0, n) + '.' + digits.slice(n))
    );
  }
  function valuesOf(input) {
    let values;
    if (input.type === 'range') {
      const parts = [input.start, input.end, input.step].map(clean);
      if (parts.some((s) => !numeric.test(s))) throw new Error('起点、终点和步长请填数字');
      const percent = parts[0].endsWith('%');
      if (percent !== parts[1].endsWith('%') || (!percent && parts[2].endsWith('%')))
        throw new Error('百分比的起点和终点都要带 %，例如 1% 到 15%，步长 1%');
      const places = Math.max(...parts.map((x) => (x.replace('%', '').split('.')[1] || '').length));
      if (places > 10) throw new Error('等距参数最多保留 10 位小数');
      const unit = 10 ** places;
      const [lo, hi, step] = parts.map((s) => Math.round(parseFloat(s) * unit));
      if (![lo, hi, step, hi - lo].every(Number.isSafeInteger) || lo > hi || step <= 0)
        throw new Error('起点不能大于终点，步长须为正数且数值不能过大');
      const count = Math.floor((hi - lo) / step) + 1;
      if (count > MAX_AXIS) throw new Error('单个参数最多 10,000 个取值，请增大步长');
      values = Array.from(
        { length: count },
        (_, i) => decimal((lo + i * step) / unit) + (percent ? '%' : ''),
      );
    } else {
      values = clean(input.list)
        .split(/[,、\s]+/)
        .filter(Boolean);
    }
    if (!values.length || values.length > MAX_AXIS || values.some((v) => !numeric.test(v)))
      throw new Error('请输入 1 至 10,000 个数值，列表用逗号分隔');
    const numbers = values.map((v) => Number.parseFloat(v) / (v.endsWith('%') ? 100 : 1));
    if (numbers.some((x) => !finite(x) || Math.abs(x) > 1e15)) throw new Error('参数超出范围');
    if (new Set(numbers).size !== values.length) throw new Error('包含重复的参数值');
    return values;
  }
  function inputs(code) {
    return R.definitions(code)
      .filter((x) => !x.key && (x.batch || numeric.test(x.expr)))
      .map((x) => ({ name: x.name, id: x.id, type: 'list', list: x.options.join(', '), batch: x.batch }));
  }
  // Turn literal constants in existing rules into editable parameters without executing text.
  function exposeNumbers(code) {
    const defs = R.definitions(code),
      names = new Set(defs.map((x) => x.id)),
      rows = [],
      byValue = new Map();
    let next = 1;
    const param = (v) => {
      if (byValue.has(v)) return byValue.get(v);
      let name;
      do {
        name = 'P' + next++;
      } while (names.has(name));
      rows.push(name + ' = ' + v);
      byValue.set(v, name);
      return name;
    };
    const lines = defs.map((d) => {
      if (!d.key && (numeric.test(d.expr) || d.batch)) return d.name + ' = ' + d.expr;
      const expr = d.expr
        .replace(
          /(MA|SMA|EMA|WMA|RSI|ATR|均线|VMA|ADX|ROC|BIAS|CCI|HHV|LLV)(\d+)(?![A-Za-z0-9_])/gi,
          (all, id, v, offset, str) =>
            names.has(all.toUpperCase()) || /[A-Za-z0-9_]/.test(str[offset - 1] || '')
              ? all
              : id + '(' + v + ')',
        )
        .replace(/(?<![A-Za-z0-9_.])(?:\d+(?:\.\d*)?|\.\d+)%?/g, (v, offset, str) => {
          const prefix = str.slice(0, offset);
          const word = prefix.match(/[a-zA-Z_\u3400-\u9fff][a-zA-Z0-9_\u3400-\u9fff]*$/)?.[0];
          if (word && !/(?:大于|小于|等于|高于|低于|超过|不高于|不低于|上穿|下穿)$/.test(word)) return v;
          return param(v);
        });
      return d.name + (d.key ? ': ' : ' = ') + expr;
    });
    if (!rows.length) throw new Error('没有找到可提取的数字。可以自行添加 N = 20 并在条件中引用 N。');
    const result = rows.concat(lines).join('\n');
    if (result.length > 4800) throw new Error('提取后超出 4,800 字，请手动设置参数。');
    makeGrid(result);
    return result;
  }
  function indexAxes(axes) {
    let count = 1;
    for (const a of axes.slice().reverse()) {
      a.stride = count;
      a.size = a.values.length;
      count *= a.size;
      if (!Number.isSafeInteger(count) || count > MAX_COMBINATIONS)
        throw new Error('单次上限 1,000 万组。请缩小范围、增大步长或分批运行。');
    }
    return count;
  }
  function makeGrid(code, overrides = {}) {
    const defs = R.definitions(code),
      axes = [];
    const lines = defs.map((d) => {
      const { name, id, key, expr, line } = d;
      const row = { name, id, key, expr, line };
      if (!key && (d.batch || numeric.test(expr))) {
        const input = Object.hasOwn(overrides, id)
          ? overrides[id]
          : { type: 'list', list: d.options.join(',') };
        let values;
        try {
          values = valuesOf(input);
        } catch (e) {
          throw new Error(name + ' · ' + e.message);
        }
        row.axis = axes.length;
        axes.push({ name, id, values, batch: d.batch });
      }
      return row;
    });
    const grid = { kind: 'grid', axes, lines, count: indexAxes(axes) };
    // Syntax and references are checked once. An illegal *value* in the search
    // (e.g. MACD fast >= slow) is skipped, never silently converted or reordered.
    let checked = false,
      firstError;
    for (const i of new Set([0, grid.count - 1, Math.floor(grid.count / 2)])) {
      try {
        planAt(grid, i);
        checked = true;
        break;
      } catch (e) {
        firstError ||= e;
      }
    }
    if (!checked && (grid.count === 1 || !/周期|不能除以|倍数|至少需要|快线/.test(firstError.message)))
      throw firstError;
    return grid;
  }
  const axisIndex = (axis, i) => Math.floor(i / axis.stride) % axis.size;
  const valueAt = (axis, i) => axis.values[axisIndex(axis, i)];
  function materialize(space, id) {
    const lines = space.lines.map((l) =>
      l.axis == null ? l : { ...l, expr: valueAt(space.axes[l.axis], id) },
    );
    const params = space.axes.filter((a) => a.size > 1 || a.batch).map((a) => a.name + '=' + valueAt(a, id));
    return { lines, params };
  }
  function formula(space, id) {
    if (space.kind === 'combo') {
      const buy = valueAt(space.axes[0], id),
        sell = valueAt(space.axes[1], id);
      return '买入: ' + buy.expr + '\n卖出: ' + sell.expr;
    }
    return materialize(space, id)
      .lines.map((l) => l.name + (l.key ? ': ' : ' = ') + l.expr)
      .join('\n');
  }
  function planAt(space, id) {
    if (space.kind === 'combo') return R.compile(formula(space, id))[0];
    const variant = materialize(space, id);
    const plan = R.compileOne(variant);
    if (variant.lines.reduce((n, l) => n + l.expr.length + l.name.length + (l.key ? 3 : 4), -1) > 4800)
      throw new Error('该组代入后的规则超出 4,800 字');
    return plan;
  }
  function label(space, id) {
    if (space.kind === 'combo')
      return '入 ' + valueAt(space.axes[0], id).name + '  /  出 ' + valueAt(space.axes[1], id).name;
    const axes = space.axes.filter((a) => a.size > 1);
    return (
      (axes.length ? axes : space.axes).map((a) => a.name + '=' + valueAt(a, id)).join('  ·  ') || '固定规则'
    );
  }

  // Expand validated expression trees to avoid collisions between local variable
  // names in two unrelated user strategies. Never use eval or new Function.
  function expression(ast) {
    let remaining = 245;
    function visit(x) {
      if (--remaining < 0) throw new Error('条件展开过长，请使用较短的单条规则');
      if (x.op === 'field') return x.name;
      if (x.op === 'literal') return x.type === 'boolean' ? (x.value ? 'TRUE' : 'FALSE') : decimal(x.value);
      const args = x.args.map(visit);
      if (x.op === 'NEG' || x.op === 'NOT') return '(' + (x.op === 'NEG' ? '-' : 'NOT ') + args[0] + ')';
      if (['+', '-', '*', '/', '==', '!=', '<', '>', '<=', '>=', 'AND', 'OR'].includes(x.op))
        return '(' + args.join(' ' + x.op + ' ') + ')';
      return x.op + '(' + args.join(', ') + ')';
    }
    const s = visit(ast);
    R.parseExpr(s);
    return s;
  }
  function subsets(items, depth, join) {
    if (!Array.isArray(items) || items.length < 1 || items.length > 24)
      throw new Error('买入和卖出各选择 1 至 24 条条件');
    depth = integer(depth, 1, 4, '单组条件上限');
    if (!['AND', 'OR'].includes(join)) throw new Error('请选择条件连接方式');
    const seen = new Set(),
      cleanItems = [];
    for (const item of items) {
      const raw = clean(item.expr);
      if (raw.length > 2000) throw new Error('组合条件过长');
      const ast = R.parseExpr(raw);
      if (ast.type !== 'boolean') throw new Error('条件必须有判断，例如 CLOSE > MA(50)');
      const expr = expression(ast);
      if (seen.has(expr)) continue;
      seen.add(expr);
      cleanItems.push({ name: item.name || raw, expr });
    }
    const groups = [];
    const expand = (from, chosen, wanted) => {
      if (chosen.length === wanted) {
        groups.push({
          name: chosen.map((x) => x.name).join(join === 'AND' ? ' ∧ ' : ' ∨ '),
          expr: chosen.map((x) => '(' + x.expr + ')').join(' ' + join + ' '),
        });
        return;
      }
      for (let i = from; i < cleanItems.length; i++) expand(i + 1, [...chosen, cleanItems[i]], wanted);
    };
    for (let k = 1; k <= Math.min(depth, cleanItems.length); k++) expand(0, [], k);
    return groups;
  }
  function makeCombo(settings) {
    const axes = [
      { name: '买入组', id: 'BUY', values: subsets(settings.buys, settings.buyDepth, settings.buyOp) },
      { name: '卖出组', id: 'SELL', values: subsets(settings.sells, settings.sellDepth, settings.sellOp) },
    ];
    const space = { kind: 'combo', axes, count: indexAxes(axes) };
    planAt(space, 0);
    return space;
  }
  function partitions(range, options) {
    const { first, last, n } = range;
    if (options.mode === 'walk') {
      if (n < 4) throw new Error('滚动验证至少需要 4 根已收盘 K 线');
      const train = integer(options.train, 2, n - 2, '训练长度'),
        test = integer(options.test, 2, n - train, '验证长度');
      const count = Math.floor((n - train) / test);
      if (count > 300) throw new Error('最多 300 轮，请增加每轮验证长度');
      // End-align whole windows. No incomplete final test and no overlap in test samples.
      const offset = n - train - count * test;
      return Array.from({ length: count }, (_, k) => {
        const split = first + offset + train + k * test;
        return {
          train: [options.expanding ? first + offset : split - train, split - 1],
          test: [split, split + test - 1],
        };
      });
    }
    const holdout = integer(options.holdout, 0, 90, '样本外比例');
    if (!holdout) return [{ train: [first, last], test: null }];
    const size = Math.ceil((n * holdout) / 100);
    if (n - size < 2 || size < 2) throw new Error('训练段和样本外各需至少两根 K 线，请调整比例或延长区间');
    return [{ train: [first, last - size], test: [last - size + 1, last] }];
  }

  // Resample realized *net* returns in circular blocks. Each path starts with
  // its own deterministic 32-bit state, independent of batches and scheduling.
  const FAN_PATHS = 10000,
    FAN_STEPS = 32;
  function monteSpec(data, opts) {
    const n = data?.length || 0;
    if (n < 2 || data.some((x) => !finite(x) || x <= -1)) throw new Error('缺少有效的策略收益序列');
    const count = integer(opts.count, 100, 200000, '模拟条数'),
      horizon = integer(opts.horizon, 1, 50000, '每条路径长度'),
      block = integer(opts.block, 1, Math.min(n, horizon), '连续抽样长度'),
      seed = integer(opts.seed, 0, 4294967295, '随机种子'),
      limit = Number(opts.limit) / 100;
    if (!finite(limit) || limit <= 0 || limit > 1) throw new Error('回撤警戒线应大于 0% 且不超过 100%');
    if (count * horizon > 4000000000) throw new Error('本次超过 40 亿个模拟点，请缩短路径或减少条数');
    const k = Math.min(FAN_STEPS, horizon);
    const steps = Array.from({ length: k }, (_, i) => Math.ceil(((i + 1) * horizon) / k));
    return { count, horizon, block, seed, limit, steps, sample: Math.min(count, FAN_PATHS), returns: data };
  }
  function sample(mc, from, size) {
    const { horizon, block, seed, steps, returns } = mc,
      n = returns.length;
    const paths = new Float64Array(size * 2),
      fan = new Float64Array(Math.max(0, Math.min(size, mc.sample - from)) * steps.length);
    for (let path = 0; path < size; path++) {
      const id = path + from;
      let state = (seed ^ Math.imul(id + 1, 0x9e3779b1)) >>> 0;
      // Scramble the path id before the Mulberry32 sequence.
      state = Math.imul(state ^ (state >>> 16), 0x7feb352d);
      state = Math.imul(state ^ (state >>> 15), 0x846ca68b);
      state ^= state >>> 16;
      let value = 1,
        peak = 1,
        dd = 0,
        j = 0,
        left = 0,
        point = 0;
      for (let t = 1; t <= horizon; t++) {
        if (!left) {
          state = (state + 0x6d2b79f5) | 0;
          let z = Math.imul(state ^ (state >>> 15), 1 | state);
          z = (z + Math.imul(z ^ (z >>> 7), 61 | z)) ^ z;
          j = Math.floor((((z ^ (z >>> 14)) >>> 0) / 4294967296) * n);
          left = block;
        }
        value *= 1 + returns[j];
        if (++j === n) j = 0;
        left--;
        if (value > peak) peak = value;
        else dd = Math.min(dd, value / peak - 1);
        if (id < mc.sample && t === steps[point]) {
          fan[path * steps.length + point] = value - 1;
          ++point;
        }
      }
      if (!finite(value) || value <= 0) throw new Error('模拟资金溢出，请缩短路径或检查策略收益。');
      paths[2 * path] = value - 1;
      paths[2 * path + 1] = dd;
    }
    return { from, size, paths, fan };
  }
  function quantile(sorted, p) {
    const n = sorted.length;
    if (!n) return null;
    const i = Math.max(0, Math.min(1, p)) * (n - 1),
      j = Math.floor(i);
    return sorted[j] + (sorted[Math.min(n - 1, j + 1)] - sorted[j]) * (i - j);
  }
  const percentiles = (sorted) => [0.05, 0.25, 0.5, 0.75, 0.95].map((p) => quantile(sorted, p));
  function histogram(sorted, buckets = 28) {
    const n = sorted.length;
    const a = sorted[0],
      b = sorted[n - 1];
    if (a === b) return [{ lo: a, hi: b, count: n }];
    const width = (b - a) / buckets;
    const bins = Array.from({ length: buckets }, (_, i) => ({
      lo: a + i * width,
      hi: i === buckets - 1 ? b : a + (i + 1) * width,
      count: 0,
    }));
    for (const v of sorted) bins[Math.max(0, Math.min(buckets - 1, Math.floor((v - a) / width)))].count++;
    return bins;
  }
  function monteReport(mc, paths, fan) {
    const totals = new Float64Array(mc.count),
      draws = new Float64Array(mc.count);
    let loss = 0,
      hit = 0;
    for (let i = 0; i < mc.count; i++) {
      totals[i] = paths[2 * i];
      draws[i] = paths[2 * i + 1];
      if (totals[i] < -1e-14) ++loss;
      if (draws[i] <= -mc.limit + 1e-14) ++hit;
    }
    totals.sort();
    draws.sort();
    const column = new Float64Array(mc.sample);
    const curves = mc.steps.map((t, idx) => {
      for (let i = 0; i < mc.sample; i++) column[i] = fan[i * mc.steps.length + idx];
      column.sort();
      return [t, ...percentiles(column)];
    });
    return {
      loss: loss / mc.count,
      hit: hit / mc.count,
      curves,
      totals: percentiles(totals),
      draws: percentiles(draws),
      hist: histogram(totals),
      ddHist: histogram(draws),
    };
  }

  // Workers transmit typed, compact summaries only. A second pass evaluates
  // the frozen, training-only lists on unseen bars. It cannot alter rankings.
  const COLS = 7;
  function writeStats(a, p, s) {
    a[p] = s.total;
    a[p + 1] = s.maxDD;
    a[p + 2] = s.sharpe ?? NaN;
    a[p + 3] = s.fills;
    a[p + 4] = s.exposure;
    a[p + 5] = s.winRate ?? NaN;
    a[p + 6] = s.cagr ?? NaN;
  }
  function readStats(a, p, id) {
    return {
      id,
      total: a[p],
      maxDD: a[p + 1],
      sharpe: finite(a[p + 2]) ? a[p + 2] : null,
      fills: a[p + 3],
      exposure: a[p + 4],
      winRate: finite(a[p + 5]) ? a[p + 5] : null,
      cagr: finite(a[p + 6]) ? a[p + 6] : null,
    };
  }
  function workerContext(spec, market, cache) {
    if (spec.mc) return { spec };
    const windows = spec.windows.map((w) => ({
      train: E.span(market, ...w.train),
      test: w.test && E.span(market, ...w.test),
    }));
    return { spec, market, windows, cache: cache || I.seriesCache(market) };
  }
  function compute(ctx, task) {
    const { spec, market, cache, windows } = ctx,
      { from, size, verify } = task;
    if (spec.mc) return sample(spec.mc, from, size);
    const rows = new Float64Array(size * COLS),
      errors = [];
    const before = cache.hits;
    for (let j = 0; j < size; j++) {
      const i = from + j,
        p = j * COLS;
      const id = verify ? verify[j].id : i % spec.space.count;
      const fold = verify ? verify[j].fold : Math.floor(i / spec.space.count);
      try {
        const plan = planAt(spec.space, id);
        const sub = windows[fold][verify ? 'test' : 'train'];
        const result = E.summarize(market, spec.cfg, plan, sub, I.evaluator(market, cache));
        writeStats(rows, p, result);
      } catch (e) {
        rows[p] = NaN;
        if (!errors.length) errors.push({ id, fold, reason: e.message });
      }
    }
    return { from, size, rows, errors, hits: cache.hits - before };
  }

  // Larger is better for all three metrics. Drawdowns are signed (e.g. -0.12).
  function better(a, b, key) {
    if (!a || !finite(a[key])) return false;
    if (!b) return true;
    return (
      a[key] > b[key] || (a[key] === b[key] && (a.total > b.total || (a.total === b.total && a.id < b.id)))
    );
  }
  function rank(list, r, k) {
    if (!finite(r[k]) || (list.length === TOP && !better(r, list.at(-1), k))) return;
    let lo = 0,
      hi = list.length;
    while (lo < hi) {
      const m = (lo + hi) >>> 1;
      if (better(r, list[m], k)) hi = m;
      else lo = m + 1;
    }
    list.splice(lo, 0, r);
    if (list.length > TOP) list.pop();
  }
  function heatGrid(space, preferred) {
    const varying = space.axes.filter((a) => a.size > 1);
    const x = varying.find((a) => a.id === preferred?.[0]) || varying[0] || space.axes[0];
    if (!x) return null;
    const y = varying.find((a) => a !== x && a.id === preferred?.[1]) || varying.find((a) => a !== x);
    const cols = Math.min(y ? 16 : 60, x.size),
      rows = y ? Math.min(16, y.size) : 1;
    const bins = Array.from({ length: cols * rows }, () =>
      Object.fromEntries(METRICS.map((k) => [k, { sum: 0, partial: 0, correction: 0, n: 0, best: null }])),
    );
    return { x, y, cols, rows, bins, extra: varying.filter((a) => a !== x && a !== y).length };
  }
  function heatIndex(heat, id) {
    const col = Math.floor((axisIndex(heat.x, id) * heat.cols) / heat.x.size);
    const row = heat.y ? Math.floor((axisIndex(heat.y, id) * heat.rows) / heat.y.size) : 0;
    return row * heat.cols + col;
  }
  function heatLabel(axis, bin, count) {
    if (!axis) return '';
    const a = Math.ceil((bin * axis.size) / count),
      b = Math.ceil(((bin + 1) * axis.size) / count) - 1;
    if (typeof axis.values[a] === 'string') return axis.values[a] + (b > a ? '…' + axis.values[b] : '');
    return '#' + (a + 1) + (b > a ? '–' + (b + 1) : '');
  }
  function collect(spec) {
    if (spec.mc)
      return {
        count: spec.mc.count,
        paths: new Float64Array(spec.mc.count * 2),
        fan: new Float64Array(spec.mc.sample * spec.mc.steps.length),
        done: 0,
      };
    const walk = spec.mode === 'walk';
    const count = spec.space.count * spec.windows.length;
    return {
      count,
      done: 0,
      rejected: 0,
      invalid: 0,
      missing: 0,
      hits: 0,
      firstError: null,
      validationErrors: 0,
      ranks: { total: [], sharpe: [], maxDD: [] },
      eligible: { total: 0, sharpe: 0, maxDD: 0 },
      heat: walk ? null : heatGrid(spec.space, spec.axes),
      folds: spec.windows.map((w, fold) => ({ fold, best: null, valid: 0, seen: 0 })),
      all: !walk && count <= 20000 ? new Float64Array(count * COLS).fill(NaN) : null,
      validation: new Map(),
    };
  }
  function merge(spec, out, batch, verify = null) {
    const { from, size, rows } = batch;
    if (spec.mc) {
      out.paths.set(batch.paths, from * 2);
      if (batch.fan.length) out.fan.set(batch.fan, from * spec.mc.steps.length);
      out.done += size;
      return;
    }
    out.hits += batch.hits;
    if (batch.errors.length) {
      const e = batch.errors[0];
      if (!out.firstError || e.id < out.firstError.id) out.firstError = e;
    }
    if (!verify && out.all) out.all.set(rows, from * COLS);
    const walk = spec.mode === 'walk';
    for (let j = 0; j < size; j++) {
      const i = from + j,
        p = j * COLS;
      if (verify) {
        const { id, fold } = verify[j];
        if (!finite(rows[p])) {
          out.validationErrors++;
          continue;
        }
        out.validation.set(fold + ':' + id, readStats(rows, p, id));
        continue;
      }
      const id = i % spec.space.count,
        fold = Math.floor(i / spec.space.count);
      const f = out.folds[fold];
      f.seen++;
      if (!finite(rows[p])) {
        out.invalid++;
        continue;
      }
      if (rows[p + 3] < spec.minFills) {
        out.rejected++;
        continue;
      }
      const r = readStats(rows, p, id);
      if (!finite(r.sharpe)) out.missing++;
      if (finite(r[spec.metric])) f.valid++;
      if (better(r, f.best, spec.metric)) f.best = r;
      if (walk) continue;
      const cell = out.heat?.bins[heatIndex(out.heat, id)];
      for (const key of METRICS) {
        if (!finite(r[key])) continue;
        rank(out.ranks[key], r, key);
        out.eligible[key]++;
        if (cell) {
          // Compensated accumulation keeps averages stable when workers finish out of order.
          const b = cell[key],
            x = r[key],
            t = b.partial + x;
          b.correction += Math.abs(b.partial) >= Math.abs(x) ? b.partial - t + x : x - t + b.partial;
          b.partial = t;
          b.sum = t + b.correction;
          b.n++;
          if (better(r, cell[key].best, key)) cell[key].best = r;
        }
      }
    }
    if (!verify) out.done += size;
  }
  function validationQueue(spec, out) {
    if (spec.mc || !spec.windows[0].test) return [];
    if (spec.mode === 'walk')
      return out.folds.filter((f) => f.best).map((f) => ({ fold: f.fold, id: f.best.id }));
    const ids = new Set();
    for (const k of METRICS) for (const r of out.ranks[k]) ids.add(r.id);
    return [...ids].sort((a, b) => a - b).map((id) => ({ fold: 0, id }));
  }
  function prepare(market, cfg, opts) {
    const window = E.range(market, cfg);
    if (opts.mode === 'mc')
      return { mode: opts.mode, cfg, mc: monteSpec(opts.returns, opts), count: Number(opts.count) };
    if (!['grid', 'combo', 'walk'].includes(opts.mode)) throw new Error('不支持的研究类型');
    if (!METRICS.includes(opts.metric)) throw new Error('请选择训练评价指标');
    const minFills = integer(opts.minFills, 0, 100000, '最少成交笔数');
    const space = opts.space;
    if (!space || !space.count) throw new Error('缺少候选策略');
    const windows = partitions(window, opts);
    if (windows.length * space.count > 50000000)
      throw new Error('滚动计算超过 5,000 万次，请减少组合或验证轮数');
    if (
      opts.mode === 'walk' &&
      opts.metric === 'sharpe' &&
      windows.every((w) => w.train[1] - w.train[0] < 29)
    )
      throw new Error('用夏普比率选参时，训练段至少需要 30 根 K 线');
    return {
      mode: opts.mode,
      cfg,
      space,
      minFills,
      metric: opts.metric,
      windows,
      axes: opts.axes,
      count: windows.length * space.count,
    };
  }
  function compactMarket(m) {
    const { symbol, dates, length, scale, fields, hourly } = m;
    return { symbol, dates, length, scale, fields, hourly };
  }
  const api = {
    MAX_COMBINATIONS,
    MAX_AXIS,
    TOP,
    METRICS,
    COLS,
    integer,
    decimal,
    inputs,
    exposeNumbers,
    valuesOf,
    makeGrid,
    makeCombo,
    formula,
    label,
    planAt,
    expression,
    partitions,
    monteSpec,
    sample,
    quantile,
    monteReport,
    histogram,
    workerContext,
    compute,
    collect,
    merge,
    validationQueue,
    prepare,
    compactMarket,
    readStats,
    heatLabel,
    heatIndex,
    better,
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.QLResearch = api;
})(
  globalThis,
  typeof module === 'object' && module.exports ? require('./rules.js') : globalThis.QLRules,
  typeof module === 'object' && module.exports ? require('./indicators.js') : globalThis.QLIndicators,
  typeof module === 'object' && module.exports ? require('./engine.js') : globalThis.QLEngine,
);
