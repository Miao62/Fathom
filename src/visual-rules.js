(function (root, library, R) {
  'use strict';
  const { catalog } = library;
  // Keep the strategy file format identical across both editors. Only map
  // trees that can be reconstructed without losing definitions or grouping.
  const maxRows = 8;
  const meta = new Map(catalog.map((m) => [m.id, m]));
  const percentages = new Set(['RET', 'PNL', 'TRAIL', 'BIAS', 'ROC', 'DD', 'HV']);
  const comparisons = [
    ['>', '高于'],
    ['<', '低于'],
    ['>=', '大于等于'],
    ['<=', '小于等于'],
    ['CROSSUP', '上穿'],
    ['CROSSDOWN', '下穿'],
    ['==', '等于'],
    ['!=', '不等于'],
  ];
  const special = new Set(['ANY', 'ALL', 'COUNT', 'CROSSUP', 'CROSSDOWN']);
  const options = catalog.filter((x) => !special.has(x.id));
  const lookup = new Map(options.map((x) => [x.id, x]));
  const operators = new Map(comparisons);
  const stages = ['buy', 'sell'];
  const sideTitle = (side) => (side === 'buy' ? '买入' : '卖出');
  const commonSource = {
    MA: 'CLOSE',
    EMA: 'CLOSE',
    WMA: 'CLOSE',
    RSI: 'CLOSE',
    STD: 'CLOSE',
    ROC: 'CLOSE',
    MOM: 'CLOSE',
    HHV: 'HIGH',
    LLV: 'LOW',
  };
  const noMapping = () => {
    throw new Error('含有需要在公式编辑器里修改的条件');
  };
  const isBoolean = (id) => meta.get(id)?.type === 'boolean';
  const isField = (id) => meta.get(id)?.field && !isBoolean(id) && !meta.get(id)?.dynamic;
  const sourceOptions = options.filter((x) => isField(x.id));
  const presets = [
    ['blank', '从空白开始', 'TRUE', 'FALSE'],
    ['ma', '均线趋势', 'CLOSE > MA(200)', 'CLOSE < MA(200)'],
    ['vix', 'VIX 高低', 'VIX > 30', 'VIX < 18'],
    ['cross', '双均线交叉', 'CROSSUP(MA(20), MA(60))', 'CROSSDOWN(MA(20), MA(60))'],
    ['rsi', 'RSI 回调', 'RSI(14) < 30', 'RSI(14) > 70'],
    ['macd', 'MACD 交叉', 'CROSSUP(DIF(12, 26), DEA(12, 26, 9))', 'CROSSDOWN(DIF(12, 26), DEA(12, 26, 9))'],
    ['trend', '趋势与止损', 'CLOSE > MA(200) 且 RSI(14) < 45', 'CLOSE < MA(200) 或 PNL <= -8%'],
  ];
  const protections = [
    ['loss', '止损', 'PNL <= -8%'],
    ['profit', '止盈', 'PNL >= 20%'],
    ['trail', '跟踪回撤', 'TRAIL <= -10%'],
    ['bars', '持有期限', 'BARS >= 20'],
  ];
  const clone = (value) => JSON.parse(JSON.stringify(value));
  function decimal(n) {
    // The DSL deliberately excludes exponential notation.
    const str = String(n);
    if (!/e/i.test(str)) return str;
    const [raw, power] = String(Math.abs(n)).split('e');
    const digits = raw.replace('.', '');
    const pos = +power + raw.split('.')[0].length;
    return (
      (n < 0 ? '-' : '') +
      (pos <= 0
        ? '0.' + '0'.repeat(-pos) + digits
        : pos >= digits.length
          ? digits.padEnd(pos, '0')
          : digits.slice(0, pos) + '.' + digits.slice(pos))
    );
  }
  function literal(n, pct = false) {
    if (pct) {
      // Decimal input must round-trip exactly even for fractional percentages.
      const scaled = +(n * 100).toPrecision(14);
      if (scaled / 100 === n) return { id: 'PCT', args: [decimal(scaled)] };
      if ((n * 100) / 100 === n) return { id: 'PCT', args: [decimal(n * 100)] };
    }
    return { id: 'NUM', args: [decimal(n)] };
  }
  function fromOperand(node, pct = false) {
    if (node.type === 'number' && node.op === 'literal') return literal(node.value, pct);
    if (node.op === 'field' && lookup.has(node.name)) return { id: node.name, args: [] };
    if (!lookup.has(node.op) || node.type !== 'number') return noMapping();
    const args = node.args.map((a) => {
      if (a.op === 'literal' && a.type === 'number') return decimal(a.value);
      if (a.op === 'field' && isField(a.name)) return a.name;
      return noMapping();
    });
    const result = { id: node.op, args };
    // Source pickers handle series, period and multiplier inputs handle numbers.
    // A typed formula using a constant in a series slot stays in the text editor.
    if (args.some((v, i) => argType(result.id, i) === 'source' && !isField(v))) return noMapping();
    return result;
  }
  function makeOperand(id) {
    if (id === 'NUM' || id === 'PCT') return { id, args: ['0'] };
    const info = lookup.get(id);
    if (!info) return noMapping();
    return fromOperand(R.parseExpr(info.code));
  }
  function argType(id, i) {
    if (id === 'NUM' || id === 'PCT') return 'value';
    if (((commonSource[id] || id === 'REF' || id === 'SUM') && i === 0) || ['MAX', 'MIN', 'ABS'].includes(id))
      return 'source';
    if ((id === 'BOLL_UP' || id === 'BOLL_LOW') && i === 1) return 'multiple';
    return 'period';
  }
  function fromRow(node) {
    let when = 'now',
      period = '3';
    if (node.op === 'ALL' || node.op === 'ANY') {
      when = node.op;
      period = String(node.args[1].value);
      node = node.args[0];
    }
    const flag = node.op === 'NOT' ? node.args[0] : node;
    if (flag.op === 'field' && flag.type === 'boolean') {
      return { left: fromOperand(flag), op: node.op === 'NOT' ? 'no' : 'yes', right: null, when, period };
    }
    if (!operators.has(node.op) || node.args.some((a) => a.type !== 'number')) return noMapping();
    const left = fromOperand(node.args[0]);
    if (left.id === 'NUM' || left.id === 'PCT') return noMapping();
    const right = fromOperand(node.args[1], percentages.has(left.id));
    return { left, op: node.op, right, when, period };
  }
  function decode(code) {
    try {
      if (/#|\/\//.test(code) || R.definitions(code).some((x) => !x.key)) return null;

      const plan = R.compile(code)[0];
      const model = fromPlan(plan);
      if (!model) return null;
      // The parser stores percentages as ratios. Recover the unit chosen in
      // the visual editor even if the left-hand series is a custom source.
      for (const d of R.definitions(code)) {
        const group = model[d.key];
        const parts = d.expr.split(group.join === 'AND' ? ' 且 ' : ' 或 ');
        if (group.rows.length !== parts.length) continue;
        group.rows.forEach((row, i) => {
          if (!['NUM', 'PCT'].includes(row.right?.id)) return;
          const match = parts[i].match(/([-+]?(?:\d+(?:\.\d*)?|\.\d+))(%?)\)*(?:,\s*\d+\))?$/);
          if (!match) return;
          const value = +match[1] / (match[2] ? 100 : 1);
          if (value !== R.parseExpr(operandText(row.right)).value) return;
          row.right = { id: match[2] ? 'PCT' : 'NUM', args: [decimal(+match[1])] };
        });
      }
      return model;
    } catch {
      return null;
    }
  }
  // Used only for an independent copy of an already expanded parameter set.
  function fromPlan(compiled) {
    try {
      const model = {};
      for (const side of stages) {
        const ast = compiled[side];
        const join = ast.op === 'OR' || ast.op === 'AND' ? ast.op : side === 'sell' ? 'OR' : 'AND';
        const rows = [];
        function flatten(n) {
          if (n.op === join) n.args.forEach(flatten);
          else rows.push(fromRow(n));
        }
        if (!(ast.op === 'literal' && ast.type === 'boolean' && ast.value === (side === 'buy' ? 1 : 0)))
          flatten(ast);
        if (rows.length > maxRows) return null;
        model[side] = { join, rows };
      }
      const [again] = R.compile(encode(model));
      if (stages.some((k) => !sameTree(compiled[k], again[k], model[k].join))) return null;
      return model;
    } catch {
      return null;
    }
  }
  function sameTree(a, b, join) {
    const flat = (n) => (n.op === join ? n.args.flatMap(flat) : [n]);
    return JSON.stringify(flat(a)) === JSON.stringify(flat(b));
  }
  const preset = (key) => {
    const [, , buy, sell] = presets.find((x) => x[0] === key);
    return decode(`买入: ${buy}\n卖出: ${sell}`);
  };
  function operandText(part, axis = null, ref = '') {
    const { id, args } = part;
    const literal = id === 'NUM' || id === 'PCT';
    if (!literal && !lookup.has(id)) return noMapping();
    const values = args.map((v, i) => {
      if (axis?.target.includes(ref + '.' + i)) return axis.name;
      const type = argType(id, i);
      if (type === 'source') {
        if (!isField(v)) throw new Error('请选择数据来源');
        return v;
      }
      let text = String(v).normalize('NFKC').trim().replace('−', '-');
      if (!/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text))
        throw new Error(type === 'period' ? '请填写周期根数' : '请填写有效数值');
      const number = +text;
      if (!Number.isFinite(number) || Math.abs(number) > 1e15) throw new Error('数值过大');
      if (type === 'period' && (!Number.isInteger(number) || number < 1 || number > 5000))
        throw new Error(`${id} 周期应为 1 到 5000 的整数`);
      if (type === 'multiple' && number <= 0) throw new Error('布林带倍数应大于 0');
      return decimal(number);
    });
    if (literal) return values[0] + (id === 'PCT' && values[0] !== axis?.name ? '%' : '');
    if (meta.get(id).field) return id;
    if (commonSource[id] === values[0] && values.length > 1) values.shift();
    return `${id}(${values.join(', ')})`;
  }
  function rowText(row, axis = null, ref = '') {
    const a = operandText(row.left, axis, ref + '.left');
    let text;
    if (isBoolean(row.left.id)) text = row.op === 'no' ? `NOT (${a})` : a;
    else {
      if (!operators.has(row.op)) throw new Error('请选择比较方式');
      if (row.risk) {
        const n = Number(String(row.right.args[0]).normalize('NFKC').trim().replace('−', '-'));
        if (row.risk === 'bars') {
          if (!Number.isSafeInteger(n) || n <= 0) throw new Error('持有根数应为正整数');
        } else {
          const magnitude = row.risk === 'profit' ? n : -n;
          if (!(magnitude > 0)) throw new Error('请填写正数，例如 8 表示 8%');
        }
      }
      const b = operandText(row.right, axis, ref + '.right');
      text = row.op.startsWith('CROSS') ? `${row.op}(${a}, ${b})` : `${a} ${row.op} ${b}`;
    }
    if (row.when !== 'now') {
      const period = String(row.period).normalize('NFKC').trim();
      if (!['ALL', 'ANY'].includes(row.when) || !/^\d+$/.test(period) || +period < 1 || +period > 5000)
        throw new Error('持续根数应为 1 到 5000 的整数');
      const span = axis?.target.includes(ref + '.when.0') ? axis.name : +period;
      text = `${row.when}(${text}, ${span})`;
    }
    if (!axis) R.parseExpr(text);
    return text;
  }
  function encode(model, axis = null) {
    return stages
      .map((side) => {
        const { rows, join } = model[side];
        if (rows.length > maxRows) throw new Error('每组最多添加 ' + maxRows + ' 条条件');
        const text = rows
          .map((row, i) => {
            try {
              return rowText(row, axis, side + '.' + i);
            } catch (e) {
              const err = new Error(`${sideTitle(side)}条件 ${i + 1} · ${e.message}`);
              err.row = side + '.' + i;
              throw err;
            }
          })
          .join(join === 'AND' ? ' 且 ' : ' 或 ');
        return sideTitle(side) + ': ' + (text || (side === 'buy' ? 'TRUE' : 'FALSE'));
      })
      .join('\n');
  }

  // Defaults are editable examples. A new indicator should start with a meaningful
  // unit and comparison even when the previous row compared two prices.
  function makeRow(id, side) {
    const buy = side === 'buy';
    const fallback = buy ? '>' : '<';
    const low = buy ? '<' : '>';
    const defaults = {
      CLOSE: [fallback, 'MA(200)'],
      OPEN: [fallback, 'MA(20)'],
      HIGH: [fallback, 'MA(20)'],
      LOW: [fallback, 'MA(20)'],
      VOL: [fallback, 'VMA(20)'],
      VIX: [fallback, buy ? '30' : '18'],
      RET: [low, buy ? '-2%' : '2%'],
      RSI: [low, buy ? '30' : '70'],
      MFI: [low, buy ? '20' : '80'],
      K: [low, buy ? '20' : '80'],
      D: [low, buy ? '20' : '80'],
      J: [low, buy ? '20' : '80'],
      EMA: [fallback, 'EMA(60)'],
      WMA: [fallback, 'WMA(60)'],
      MA: [fallback, 'MA(60)'],
      VMA: [fallback, 'VMA(60)'],
      VWMA: [fallback, 'VWMA(60)'],
      DIF: [buy ? 'CROSSUP' : 'CROSSDOWN', 'DEA(12, 26, 9)'],
      PDI: [fallback, 'MDI(14)'],
      MDI: [low, 'PDI(14)'],
      PNL: ['<=', '-8%'],
      BARS: ['>=', '20'],
      TRAIL: ['<=', '-10%'],
      ENTRY: [low, 'CLOSE'],
      DD: [low, buy ? '-15%' : '-5%'],
      ADX: [fallback, '25'],
      VRATIO: [fallback, '1.5'],
      CCI: [low, buy ? '-100' : '100'],
      WR: [low, buy ? '-80' : '-20'],
      HOUR: ['==', buy ? '10' : '15'],
      MINUTE: ['==', '30'],
      MONTH: ['==', buy ? '1' : '12'],
      DAY: ['==', buy ? '1' : '28'],
      WEEKDAY: ['==', buy ? '1' : '5'],
    };
    const left = makeOperand(id);
    if (isBoolean(id)) return { left, op: 'yes', right: null, period: '3', when: 'now' };
    if (id === 'MA') left.args[1] = '20';
    const [op, rhs] = defaults[id] || [fallback, percentages.has(id) ? '0%' : '0'];
    return { left, op, right: fromOperand(R.parseExpr(rhs), percentages.has(id)), when: 'now', period: '3' };
  }
  function nameFor(model) {
    const { buy, sell } = model;
    const buyRow = buy.rows[0];
    const sellRow = sell.rows[0];
    if (!buyRow) return sellRow ? '入场后择时卖出' : '持续持有';
    const left = buyRow.left.id;
    const right = buyRow.right;
    const count = buy.rows.length + sell.rows.length;
    const same = left === sellRow?.left.id;
    const value = (part) => part?.args[0] ?? '';
    let name = meta.get(left)?.field ? meta.get(left).title : left;
    if (left === 'CLOSE' && ['MA', 'WMA', 'EMA'].includes(right?.id))
      name = right.id + right.args[1] + ' 趋势';
    else if (['MA', 'WMA', 'EMA'].includes(left) && right?.id === left)
      name =
        left +
        ' ' +
        buyRow.left.args[1] +
        '/' +
        right.args[1] +
        (buyRow.op.startsWith('CROSS') ? ' 交叉' : ' 趋势');
    else if (left === 'DIF' && right?.id === 'DEA') name = 'MACD 交叉';
    else if (['VIX', 'RSI', 'MFI', 'ADX', 'K', 'D', 'J'].includes(left) && right?.id === 'NUM')
      name =
        left + ' ' + value(right) + (same && sellRow.right?.id === 'NUM' ? '/' + value(sellRow.right) : '');
    else if (right && !['NUM', 'PCT'].includes(right.id)) name += ' · ' + right.id;
    if (count > 2) name += ' 组合';
    return name.slice(0, 40);
  }
  const protect = (key) => fromRow(R.parseExpr(protections.find((x) => x[0] === key)[2]));

  // A sweep uses one existing parameter list in the DSL. The first value
  // remains the one in the row. No additional fields in saved workspaces.
  function axes(model, synced = false) {
    const all = [];
    for (const side of stages) {
      model[side].rows.forEach((row, i) => {
        const rowId = side + '.' + i;
        const add = (key, j, kind, id, raw) => {
          const paired =
            synced &&
            kind === 'period' &&
            i === 0 &&
            model[side === 'buy' ? 'sell' : 'buy'].rows[0]?.[key]?.id === id;
          if (paired && side === 'sell') return;
          const paths = paired ? ['buy.0', 'sell.0'] : [rowId];
          const field = kind === 'value' ? row.left.id : id;
          const pct = id === 'PCT';
          const title =
            kind === 'window'
              ? '连续根数'
              : kind === 'period'
                ? ['DIF', 'DEA', 'HIST'].includes(id)
                  ? ['快线', '慢线', '信号线'][j] + '周期'
                  : '周期'
                : kind === 'multiple'
                  ? '倍数'
                  : '阈值';
          const name =
            '对比' +
            (kind === 'window' ? '根数' : kind === 'period' ? '周期' : kind === 'multiple' ? '倍数' : '阈值');
          const rank =
            row.left.id === row.right?.id && key !== 'when' ? (key === 'left' ? '左侧' : '右侧') : '';
          const scope = (paired ? '买卖同步' : sideTitle(side) + ' ' + (i + 1)) + (rank ? ' · ' + rank : '');
          const reverse =
            pct &&
            ['TRAIL', 'PNL'].includes(field) &&
            row.op === '<=' &&
            (+raw < 0 || ['trail', 'loss'].includes(row.risk));
          const label = reverse ? (field === 'PNL' ? '止损幅度' : '跟踪回撤') : field + ' ' + title;
          const target = paths.map((p) => p + '.' + key + '.' + j);
          all.push({
            key: rowId + '.' + key + '.' + j,
            field,
            kind,
            label: scope + ' · ' + label,
            unit: pct
              ? '%'
              : kind === 'period' || kind === 'window' || field === 'BARS'
                ? '根'
                : kind === 'multiple'
                  ? '倍'
                  : '',
            current: reverse ? String(raw).replace(/^-/, '') : String(raw),
            target,
            name,
            reverse,
            positive: row.risk === 'profit',
            signature: [field, id, kind, key, j, row.risk || '', reverse].join('/'),
          });
        };
        for (const key of ['left', 'right']) {
          const part = row[key];
          part?.args.forEach((n, j) => {
            const kind = argType(part.id, j);
            if (kind !== 'source') add(key, j, kind, part.id, n);
          });
        }
        if (row.when !== 'now') add('when', 0, 'window', row.left.id, row.period);
      });
    }
    return all;
  }
  function variable(axis, raw) {
    const s = String(raw).normalize('NFKC').trim().replace('−', '-');
    if (!/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(s)) throw new Error('请填写有效的对比值');
    const n = +s;
    if (Math.abs(n) > 1e15) throw new Error('对比值过大');
    if (axis.positive && n <= 0) throw new Error('止盈幅度请填正数');
    if (axis.reverse && n <= 0) throw new Error('止损或回撤幅度请填正数');
    if (['window', 'period'].includes(axis.kind) && (!Number.isInteger(n) || n < 1 || n > 5000))
      throw new Error('根数应为 1 到 5000 的整数');
    if (axis.field === 'BARS' && (!Number.isInteger(n) || n < 1)) throw new Error('持有根数应为正整数');
    if (axis.kind === 'multiple' && n <= 0) throw new Error('倍数应大于 0');
    return decimal(axis.reverse ? -n : n) + (axis.unit === '%' ? '%' : '');
  }
  function groupCode(model, axis, extra = []) {
    const base = encode(model);
    if (!extra.length) return base;
    if (!axis) throw new Error('对比条件已变化，请重新选择要比较的参数');
    if (extra.length >= R.limit) throw new Error(`每次最多比较 ${R.limit} 组`);
    const values = [axis.current, ...extra].map((v) => variable(axis, v));
    if (new Set(values).size !== values.length) throw new Error('参数重复，请移除与当前值相同的对比值');
    const formulas = encode(model, axis);
    const code = axis.name + ' = [' + values.join(', ') + ']\n' + formulas;
    const plans = R.compile(code);
    const first = R.compile(base)[0];
    if (stages.some((side) => !sameTree(first[side], plans[0][side], model[side].join)))
      throw new Error('同步的参数不一致，请重新选择要比较的参数');
    return code;
  }
  function readGroup(code) {
    try {
      const defs = R.definitions(code);
      const first = defs[0];
      if (
        defs.length !== 3 ||
        !first.batch ||
        !/^对比(周期|阈值|倍数|根数)$/.test(first.name) ||
        first.options.length < 2
      )
        return null;
      const simple = code
        .slice(code.indexOf('\n') + 1)
        .split(first.name)
        .join(first.options[0]);
      const model = decode(simple);
      if (!model) return null;
      for (const synced of [false, true]) {
        for (const axis of axes(model, synced)) {
          if (axis.name !== first.name) continue;
          const extra = first.options
            .slice(1)
            .map((v) => (axis.reverse ? v.replace(/^-/, '') : v).replace(/%$/, ''));
          try {
            if (groupCode(model, axis, extra) === code) return { model, synced, key: axis.key, extra };
          } catch {}
        }
      }
    } catch {}
    return null;
  }
  const api = {
    axes,
    groupCode,
    readGroup,
    meta,
    options,
    sourceOptions,
    operators,
    comparisons,
    maxRows,
    presets,
    preset,
    protections,
    protect,
    stages,
    sideTitle,
    commonSource,
    argType,
    makeOperand,
    makeRow,
    isBoolean,
    decode,
    fromPlan,
    encode,
    operandText,
    rowText,
    nameFor,
    clone,
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.QLVisualRules = api;
})(
  globalThis,
  typeof module === 'object' && module.exports ? require('./catalog.js') : globalThis.QLCatalog,
  typeof module === 'object' && module.exports ? require('./rules.js') : globalThis.QLRules,
);
