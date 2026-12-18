/* A closed expression grammar. No dynamic JavaScript or user-provided code execution. */
(function (root, catalog) {
  'use strict';

  const { fields, functions, aliases } = catalog;
  const limit = 12,
    maxPeriod = 5000;
  const operations = new Map(
    Object.entries({
      OR: 1,
      AND: 2,
      '>': 3,
      '<': 3,
      '>=': 3,
      '<=': 3,
      '==': 3,
      '!=': 3,
      CROSSUP: 3,
      CROSSDOWN: 3,
      '+': 4,
      '-': 4,
      '*': 5,
      '/': 5,
    }),
  );
  const bool = 'boolean',
    num = 'number';
  const fail = (message) => {
    throw new Error(message);
  };
  const constNode = (value, type = num) => ({
    op: 'literal',
    value,
    type,
    dynamic: false,
    args: [],
    depth: 1,
  });
  function fieldNode(name) {
    const info = fields.get(name);
    return { op: 'field', name, type: info.type, dynamic: info.dynamic, args: [], depth: 1 };
  }
  function node(op, args, type = num) {
    const depth = 1 + Math.max(0, ...args.map((a) => a.depth));
    if (depth > 48) fail('嵌套过深，请拆分或简化表达式');
    return { op, args, type, depth, dynamic: args.some((a) => a.dynamic) };
  }
  function wants(x, type, id) {
    if (!x || x.type !== type)
      fail(`${id} 需要${type === num ? '数值或指标' : '条件（例如 CLOSE > MA(20)）'}`);
  }
  function constant(x, id) {
    if (x.op !== 'literal' || x.type !== num || !Number.isFinite(x.value))
      fail(`${id} 的参数必须是固定数字或数字参数名`);
    return x.value;
  }
  function period(x, id) {
    const p = constant(x, id);
    if (!Number.isInteger(p) || p < 1 || p > maxPeriod)
      fail(`${id} 周期只允许 1–${maxPeriod} 的整数，不能引用未来`);
    return p;
  }
  function call(id, given) {
    if (!functions.has(id)) fail(`没有函数「${id}」，可在左侧搜索指标`);
    const meta = functions.get(id),
      a = given.slice();
    const arity = (n) => {
      if (a.length !== n) fail(`${id} 应写为 ${meta.code}`);
    };
    const requireNum = () => a.forEach((x) => wants(x, num, id));
    if (['ABS', 'MAX', 'MIN'].includes(id)) {
      arity(id === 'ABS' ? 1 : 2);
      requireNum();
      return node(id, a);
    }
    if (a.some((x) => x.dynamic)) fail(`${id} 不能回看持仓状态，请直接写 PNL、BARS 等比较条件`);
    let type = meta.type;
    if (id === 'CROSSUP' || id === 'CROSSDOWN') {
      arity(2);
      requireNum();
    } else if (id === 'TR' || id === 'OBV') {
      arity(0);
    } else if (['MA', 'EMA', 'WMA', 'RSI', 'STD', 'ROC', 'MOM', 'HHV', 'LLV'].includes(id)) {
      if (a.length === 1) a.unshift(fieldNode(id === 'HHV' ? 'HIGH' : id === 'LLV' ? 'LOW' : 'CLOSE'));
      arity(2);
      requireNum();
      period(a[1], id);
    } else if (['ALL', 'ANY', 'COUNT', 'REF', 'SUM'].includes(id)) {
      arity(2);
      period(a[1], id);
      if (id === 'REF') type = a[0].type;
      else wants(a[0], id === 'SUM' ? num : bool, id);
    } else if (['DIF', 'DEA', 'HIST'].includes(id)) {
      if (!a.length) a.push(constNode(12), constNode(26));
      if (a.length === 2 && id !== 'DIF') a.push(constNode(9));
      arity(id === 'DIF' ? 2 : 3);
      const p = a.map((x) => period(x, id));
      if (p[0] >= p[1]) fail('MACD 快线周期必须小于慢线周期');
    } else if (id === 'BOLL_UP' || id === 'BOLL_LOW') {
      if (a.length === 1) a.push(constNode(2));
      arity(2);
      period(a[0], id);
      if (constant(a[1], id) <= 0) fail('布林带倍数必须大于 0');
    } else {
      arity(1);
      const n = period(a[0], id);
      if (id === 'HV' && n < 2) fail('HV 至少需要 2 根收益');
    }
    return node(id, a, type);
  }
  function binary(op, l, r) {
    if (op === 'CROSSUP' || op === 'CROSSDOWN') return call(op, [l, r]);
    const logic = op === 'AND' || op === 'OR';
    const eq = op === '==' || op === '!=';
    if (eq && l.type !== r.type) fail('等号两侧类型要相同');
    if (!eq) {
      wants(l, logic ? bool : num, op);
      wants(r, logic ? bool : num, op);
    }
    if (op === '/' && r.op === 'literal' && r.value === 0) fail('不能除以 0');
    return node(op, [l, r], operations.get(op) <= 3 ? bool : num);
  }
  function normalize(source) {
    return source
      .normalize('NFKC')
      .replace(/\r\n?/g, '\n')
      .replace(/。/g, '.')
      .replace(/[−–—]/g, '-')
      .replace(/[×✕]/g, '*')
      .replace(/÷/g, '/')
      .replace(/≥/g, '>=')
      .replace(/≤/g, '<=')
      .replace(/≠|<>/g, '!=')
      .replace(/【/g, '[')
      .replace(/】/g, ']')
      .replace(/、/g, ',');
  }

  function tokenize(expr) {
    expr = expr
      .replace(/大于等于|不低于|高于等于/g, '>=')
      .replace(/小于等于|不高于|低于等于/g, '<=')
      .replace(/不等于/g, '!=')
      .replace(/等于/g, '==')
      .replace(/大于|高于|超过/g, '>')
      .replace(/小于|低于/g, '<')
      .replace(/同时满足|并且|而且|以及|且/g, ' AND ')
      .replace(/或者|或/g, ' OR ')
      .replace(/上穿|金叉/g, ' CROSSUP ')
      .replace(/下穿|死叉/g, ' CROSSDOWN ')
      .replace(/非(?=[( ])/g, ' NOT ')
      .replace(/&&|&/g, ' AND ')
      .replace(/\|\||\|/g, ' OR ');
    const regex =
      /\s+|(?:\d+(?:\.\d*)?|\.\d+)%?|[A-Za-z_\u3400-\u9fff][A-Za-z0-9_\u3400-\u9fff]*|==|!=|>=|<=|[><=+\-*/!(),]/gy;
    const tokens = [];
    for (let i = 0; i < expr.length; ) {
      regex.lastIndex = i;
      const hit = regex.exec(expr);
      if (!hit) fail(`无法识别「${expr.slice(i, i + 8)}」，请检查符号`);
      i = regex.lastIndex;
      if (!hit[0].trim()) continue;
      tokens.push(hit[0] === '=' ? '==' : hit[0].toUpperCase());
      if (tokens.length > 260) fail('单行过长，建议将指标单独命名');
    }
    return tokens;
  }
  function parseExpr(text, env) {
    const tokens = tokenize(text);
    let index = 0;
    const peek = () => tokens[index];
    function argument(depth) {
      const word = tokens[index++];
      if (!word) fail('条件尚未写完');
      if (word === '(') {
        const sub = expr(1, depth + 1);
        if (tokens[index++] !== ')') fail('缺少右括号 )');
        return sub;
      }
      if (word === '!' || word === 'NOT' || word === '-' || word === '+') {
        const neg = word === '!' || word === 'NOT';
        const val = expr(neg ? 3 : 6, depth + 1);
        wants(val, neg ? bool : num, word);
        if (word === '+') return val;
        if (!neg && val.op === 'literal') return constNode(-val.value);
        return node(neg ? 'NOT' : 'NEG', [val], neg ? bool : num);
      }
      if (/^[\d.]/.test(word)) {
        const v = Number.parseFloat(word) / (word.endsWith('%') ? 100 : 1);
        if (!Number.isFinite(v) || v > 1e15) fail('数字超出范围');
        return constNode(v);
      }
      if (['TRUE', 'FALSE', '真', '假', '是', '否'].includes(word))
        return constNode(+['TRUE', '真', '是'].includes(word), bool);
      if (env.has(word)) return env.get(word);
      const id = aliases.get(word) || word;
      if (peek() === '(') {
        ++index;
        const params = [];
        if (peek() !== ')') {
          do {
            params.push(expr(1, depth + 1));
            if (peek() !== ',') break;
            ++index;
          } while (true);
        }
        if (tokens[index++] !== ')') fail(`检查 ${word} 的括号与逗号`);
        return call(id, params);
      }
      if (fields.has(id)) return fieldNode(id);
      const compact = word.match(/^(MA|SMA|EMA|WMA|RSI|ATR|均线|VMA|ADX|ROC|BIAS|CCI|HHV|LLV)(\d+)$/);
      if (compact) return call(aliases.get(compact[1]), [constNode(+compact[2])]);
      if (functions.has(id)) {
        if (['OBV', 'TR', 'DIF', 'DEA', 'HIST'].includes(id)) return call(id, []);
        fail(`${word} 需要参数，例如 ${functions.get(id).code}`);
      }
      fail(`不认识「${word}」，可从指标面板插入，或先在上方定义它`);
    }
    function expr(min, depth) {
      if (depth > 45) fail('括号或嵌套过深');
      let left = argument(depth);
      while ((operations.get(peek()) || 0) >= min) {
        const op = tokens[index++];
        const right = expr(operations.get(op) + 1, depth + 1);
        left = binary(op, left, right);
      }
      return left;
    }
    const ast = expr(1, 0);
    if (index !== tokens.length) fail(`「${peek()}」附近缺少运算符或括号，多项条件请用 且 / 或 连接`);
    return ast;
  }
  const actionKey = (id) =>
    ['BUY', '买入', '买', '买入条件', '开仓', '入场'].includes(id)
      ? 'buy'
      : ['SELL', '卖出', '卖', '卖出条件', '平仓', '离场'].includes(id)
        ? 'sell'
        : null;
  function linesFor(code) {
    if (typeof code !== 'string' || !code.trim()) fail('先写入买入和卖出条件');
    if (code.length > 4800) fail('一条规则最多 4800 个字符');
    const list = [];
    let unclosed = 0;
    normalize(code)
      .split('\n')
      .forEach((line, i) => {
        const cleaned = line
          .split(/#|\/\//)[0]
          .replace(/(买入|卖出)\s*,/g, '$1;')
          .replace(/(?:\s*,\s*|\s+)(?=(?:买入|卖出|BUY|SELL)\s*[:=])/gi, ';');
        for (let text of cleaned.split(';')) {
          text = text.trim();
          if (!text) continue;
          // Also understand compact Chinese postfix conditions such as “VIX 大于 30 时买入”.
          const postfix = text.match(/^(?:当|如果)?\s*(.+?)\s*(?:时就|时|则|就)?\s*(买入|卖出)\s*[.]?$/);
          if (postfix && !/^(?:买入|卖出|BUY|SELL)\s*[:=]/i.test(text)) text = postfix[2] + ': ' + postfix[1];
          if (unclosed > 0 || (list.length && /^(?:且|或|并且|AND\b|OR\b|&&|\|\|)/i.test(text))) {
            list[list.length - 1].text += ' ' + text;
          } else list.push({ text, line: i + 1 });
          unclosed += (text.match(/\(/g) || []).length - (text.match(/\)/g) || []).length;
          if (unclosed < 0) fail(`第 ${i + 1} 行 · 右括号过多`);
        }
      });
    if (unclosed) fail('有左括号没有闭合');
    if (list.length > 42) fail('一条规则最多 42 个定义或条件');
    return list;
  }

  function definitions(code) {
    const lines = linesFor(code),
      definitions = [];
    const used = new Set();
    for (const { text, line } of lines) {
      const match = text.match(/^([a-zA-Z_\u3400-\u9fff][a-zA-Z0-9_\u3400-\u9fff]*)\s*(?::=|:|=)\s*(.*)$/);
      if (!match) fail(`第 ${line} 行 · 请写「买入: 条件」「卖出: 条件」或「名称 = 数值」`);
      const name = match[1],
        id = name.toUpperCase(),
        expr = match[2].trim(),
        key = actionKey(id);
      if (!expr) fail(`第 ${line} 行 · ${name} 后面还缺条件或数值`);
      if (used.has(key || id)) fail(`第 ${line} 行 · ${name} 重复，请用 且 / 或 连接条件`);
      used.add(key || id);
      if (
        !key &&
        (aliases.has(id) ||
          operations.has(id) ||
          /^(?:NOT|TRUE|FALSE|真|假|是|否)$/.test(id) ||
          id.match(/且|或|上穿|下穿|大于|小于|等于/))
      )
        fail(`第 ${line} 行 · 「${name}」已被指标或运算符占用，请换个参数名`);
      let options = [expr];
      const batch = expr.startsWith('[');
      if (batch) {
        if (key || !expr.endsWith(']')) fail(`第 ${line} 行 · 参数组请写成 N = [50, 100, 200]`);
        options = expr
          .slice(1, -1)
          .split(',')
          .map((x) => x.trim());
        if (options.some((x) => !/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)%?$/.test(x)))
          fail(`第 ${line} 行 · 参数列表里只能写数字或百分比`);
        if (
          new Set(options.map((x) => Number.parseFloat(x) / (x.endsWith('%') ? 100 : 1))).size !==
          options.length
        )
          fail(`第 ${line} 行 · 参数列表中有重复值`);
      }
      definitions.push({ name, id, key, expr, line, options, batch });
    }
    if (!used.has('buy')) fail('还缺买入条件，例如 买入: CLOSE > MA(200)');
    if (!used.has('sell')) fail('还缺卖出条件，若要一直持有可写 卖出: FALSE');
    return definitions;
  }
  function expand(code) {
    let variants = [{ lines: [], params: [] }];
    for (const { name, id, key, line, options, batch } of definitions(code)) {
      if (variants.length * options.length > limit) fail(`参数组合过多，每次最多生成 ${limit} 组`);
      variants = variants.flatMap((v) =>
        options.map((s) => ({
          params: batch ? [...v.params, `${name}=${s}`] : v.params,
          lines: [...v.lines, { name, id, key, expr: s, line }],
        })),
      );
    }
    return variants.map((v) => ({
      lines: v.lines,
      params: v.params,
      code: v.lines
        .map((x) => `${x.key === 'buy' ? '买入: ' : x.key === 'sell' ? '卖出: ' : x.name + ' = '}${x.expr}`)
        .join('\n'),
    }));
  }
  function compile(code) {
    return expand(code).map(compileOne);
  }
  function compileOne(v) {
    const env = new Map(),
      rule = { params: v.params, code: v.code },
      used = new Set(),
      deps = new Map();
    for (const { name, id, expr, key, line } of v.lines) {
      try {
        const x = parseExpr(expr, env);
        const refs = tokenize(expr).filter((token) => env.has(token));
        if (key) {
          wants(x, bool, name);
          rule[key] = x;
          for (const ref of refs) used.add(ref);
        } else {
          env.set(id, x);
          deps.set(id, refs);
        }
      } catch (err) {
        fail('第 ' + line + ' 行 · ' + err.message);
      }
    }
    for (const name of used) for (const dep of deps.get(name) || []) used.add(dep);
    for (const param of v.params) {
      const name = param.split('=')[0];
      if (!used.has(name.toUpperCase()))
        fail('参数「' + name + '」没有用于买卖条件，请把公式中的固定数字换成该参数名');
    }
    return rule;
  }
  const api = {
    compile,
    compileOne,
    definitions,
    expand,
    parseExpr: (s) => parseExpr(normalize(s), new Map()),
    limit,
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.QLRules = api;
})(globalThis, typeof module === 'object' && module.exports ? require('./catalog.js') : globalThis.QLCatalog);
