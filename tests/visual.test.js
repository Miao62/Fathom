'use strict';
const assert = require('node:assert/strict');
const V = require('../src/visual-rules'),
  R = require('../src/rules'),
  C = require('../src/catalog');
const I = require('../src/indicators'),
  E = require('../src/engine'),
  F = require('../src/feed');
const daily = require('./fixtures.cjs').market,
  hours = require('./fixtures.cjs').hours;
let passed = 0,
  total = 0;
function test(name, fn) {
  fn();
  console.log('OK', ++passed, name);
}
function canonical(model) {
  const code = V.encode(model);
  const decoded = V.decode(code);
  assert.ok(decoded, code);
  assert.equal(V.encode(decoded), code);
  total++;
}
test('七个起点、空仓与持有、快捷风控和布尔条件可以往返', () => {
  for (const [key] of V.presets) {
    const model = V.preset(key);
    canonical(model);
    assert.ok(V.nameFor(model).length <= 40);
    for (const [risk] of V.protections) {
      const copy = V.clone(model);
      copy.sell.rows.push(V.protect(risk));
      canonical(copy);
    }
  }
  assert.equal(V.encode(V.preset('blank')), '买入: TRUE\n卖出: FALSE');
  const code = '买入: NOT (VIX_NEW) 或 RET < -0.75%\n卖出: HELD 且 BARS >= 3';
  assert.equal(V.encode(V.decode(code)), code);
});
test('指标库的每个可选项都能用于合法的比较和重新编辑', () => {
  assert.equal(V.options.length + 5, C.catalog.length);
  for (const item of V.options) {
    const model = V.preset('ma');
    const row = V.makeRow(item.id, 'sell');
    model.sell.rows = [row];
    canonical(model);
    if (!item.dynamic) {
      row.when = 'ALL';
      canonical(model);
      row.when = 'ANY';
      canonical(model);
    }
    if (item.type === 'number') {
      model.sell.rows = [V.makeRow('CLOSE', 'sell')];
      model.sell.rows[0].right = V.makeOperand(item.id);
      canonical(model);
    }
  }
});
test('比较运算、阈值、数据来源和非默认周期逐个往返', () => {
  const model = V.preset('ma');
  const row = model.buy.rows[0];
  for (const [op] of V.comparisons) {
    row.op = op;
    for (const input of V.sourceOptions) {
      row.right.args[0] = input.id;
      row.right.args[1] = '85';
      canonical(model);
    }
  }
  model.sell.rows = [V.makeRow('RET', 'sell')];
  for (const n of ['0.0000008', '-1.02', '-0.0005', '-0.1', '22.7', '8.125']) {
    model.sell.rows[0].right.args[0] = n;
    canonical(model);
  }
});
test('非法数字、未来值、超长条件和错误方向要报明具体行', () => {
  const model = V.preset('ma');
  for (const v of ['', '-1', '0', '1.5', '5001', '1e2', 'Infinity', '0x10', '2) 或 TRUE', 'alert(1)']) {
    model.buy.rows[0].right.args[1] = v;
    assert.throws(
      () => V.encode(model),
      (e) => e.row === 'buy.0' && /买入条件 1/.test(e.message),
    );
  }
  const a = V.preset('macd');
  a.sell.rows[0].left.args[0] = '55';
  assert.throws(() => V.encode(a), /卖出条件 1.*MACD/);
  const b = V.preset('ma');
  b.sell.rows[0] = { ...V.protect('loss'), risk: 'loss' };
  b.sell.rows[0].right.args[0] = '8';
  assert.throws(() => V.encode(b), /请填写正数/);
  b.sell.rows = Array.from({ length: V.maxRows + 1 }, () => V.protect('bars'));
  assert.throws(() => V.encode(b), /每组最多/);
});
test('复杂公式与变量定义不可静默降级，只允许无损复制已展开的一组', () => {
  for (const code of [
    '买入: VIX > 30 或 (CLOSE > MA(20) 且 VIX_NEW)\n卖出: FALSE',
    '买入: CLOSE > REF(HHV(HIGH, 20), 1)\n卖出: FALSE',
    '买入: CLOSE > MA(200) # 重要注释\n卖出: FALSE',
    '买入: CLOSE > MA(200) // 说明\n卖出: FALSE',
    'N = [10, 20]\n买入: CLOSE > MA(N)\n卖出: FALSE',
    '买入: CLOSE * 2 > HIGH\n卖出: FALSE',
    '买入: OPEN > CLOSE\n卖出: TRUE',
    '买入: COUNT(VIX>20,5) > 3\n卖出: FALSE',
    '买入: 未知代码\n卖出: FALSE',
  ])
    assert.equal(V.decode(code), null, code);
  const plans = R.compile('N = [10, 20]\n买入: CLOSE > MA(N)\n卖出: FALSE');
  assert.equal(V.encode(V.fromPlan(plans[1])), '买入: CLOSE > MA(20)\n卖出: FALSE');
  assert.equal(plans[0].params[0], 'N=10');
});
test('内置模板转换为条件后，日线与小时线的每笔成交、资金曲线和所有绩效指标完全一致', () => {
  let matched = 0,
    kept = 0;
  const cases = [];
  for (const t of C.templates) {
    for (const original of R.compile(t.code)) {
      const model = V.fromPlan(original);
      if (!model) {
        kept++;
        continue;
      }
      matched++;
      cases.push([original, R.compile(V.encode(model))[0]]);
    }
  }
  assert.ok(matched >= 11 && kept > 0);
  for (const symbol of ['VOO', 'QQQ', 'BTC']) {
    for (const hourly of [false, true]) {
      const market = I.loadMarket(hourly ? F.hourView(daily, hours, symbol) : daily, symbol);
      const settings = {
        symbol,
        start: market.dates.at(-1150).slice(0, 10),
        end: market.dates.at(-1).slice(0, 10),
        fee: 0.03,
        slip: 0.02,
        capital: 10555.78,
        dividends: true,
        frequency: hourly ? 'hour' : 'day',
      };
      for (const [original, roundTrip] of cases) {
        const a = E.simulate(market, settings, original),
          b = E.simulate(market, settings, roundTrip);
        assert.deepEqual(b.stats, a.stats);
        assert.deepEqual(b.equity, a.equity);
        assert.deepEqual(b.trades, a.trades);
      }
    }
  }
  console.log('核对回测', cases.length * 6, '组，公式专用', kept, '组');
});

test('条件参数组同步买卖两侧或仅调整一个参数，保存后可精确重建', () => {
  for (const [id] of V.presets) {
    const m = V.preset(id);
    for (const synced of [false, true])
      for (const a of V.axes(m, synced)) {
        let v =
          a.current === '12'
            ? '11'
            : a.current === '26'
              ? '30'
              : a.current === '9'
                ? '7'
                : a.current === '20'
                  ? '15'
                  : '10';
        const extra = [v];
        const code = V.groupCode(m, a, extra);
        const read = V.readGroup(code);
        assert.ok(read, code);
        const axis = V.axes(read.model, read.synced).find((x) => x.key === read.key);
        assert.equal(V.groupCode(read.model, axis, read.extra), code);
        const plan = R.compile(code)[1];
        const independent = V.clone(m);
        for (const path of a.target) {
          const [side, i, part, j] = path.split('.');
          independent[side].rows[i][part].args[j] = a.reverse ? '-' + v : v;
        }
        const [single] = R.compile(V.encode(independent));
        assert.deepEqual(plan.buy, single.buy);
        assert.deepEqual(plan.sell, single.sell);
      }
  }
  const model = V.preset('ma');
  const first = V.axes(model, true)[0];
  assert.equal(
    V.groupCode(model, first, ['100', '150']),
    '对比周期 = [200, 100, 150]\n买入: CLOSE > MA(对比周期)\n卖出: CLOSE < MA(对比周期)',
  );
  assert.throws(() => V.groupCode(model, first, ['150', '150.0']), /重复/);
  assert.throws(() => V.groupCode(model, first, ['200']), /重复/);
  assert.throws(() => V.groupCode(model, first, ['1; CLOSE']), /有效/);
  assert.throws(() => V.groupCode(model, first, ['0']), /根数/);
  assert.throws(
    () =>
      V.groupCode(
        model,
        first,
        Array.from({ length: 12 }, (_, i) => i + 1),
      ),
    /12 组/,
  );
  assert.equal(V.readGroup('N = [20, 60]\n买入: CLOSE > MA(N)\n卖出: CLOSE < MA(N)'), null);
  assert.equal(V.readGroup(V.groupCode(model, first, ['125']) + ' # 保留'), null);
});
test('数据单位没有被默认值更改，支持持续、倍数、止损对比', () => {
  const cases = [
    '买入: VIX > 12%\n卖出: PNL >= 0.12',
    '买入: ANY(CLOSE > MA(35), 2)\n卖出: CLOSE >= BOLL_UP(20, 1.8)',
    '买入: CLOSE > MA(200)\n卖出: TRAIL <= -12.3%',
    '买入: RET > 1.33%\n卖出: PNL <= -6.5%',
    '买入: ALL(VIX_NEW, 3)\n卖出: CLOSE < MA(50)',
  ];
  for (const formula of cases) {
    const m = V.decode(formula);
    assert.equal(V.encode(m), formula);
    for (const a of V.axes(m)) {
      const code = V.groupCode(m, a, ['5', '7']);
      assert.ok(V.readGroup(code), code);
    }
  }
});
test('小数阈值保留数量级，中文输入法的全角数值能够用于风控和根数', () => {
  for (const small of ['0.00000012', '-0.00000012', '0.000000000000001', '-0.000000000000001']) {
    const m = V.preset('vix');
    m.buy.rows[0].right.args = [small];
    const code = V.encode(m);
    assert.equal(code, '买入: VIX > ' + small + '\n卖出: VIX < 18');
    assert.equal(V.encode(V.decode(code)), code);
    const axis = V.axes(m)[0];
    const group = V.groupCode(m, axis, ['0.00000022']);
    assert.ok(group.startsWith('对比阈值 = [' + small + ', 0.00000022]'));
    assert.ok(V.readGroup(group));
  }
  const m = V.preset('trend');
  Object.assign(m.buy.rows[0], { when: 'ALL', period: '３' });
  const stop = m.sell.rows[1];
  stop.risk = 'loss';
  stop.right.args = ['-８．５'];
  assert.match(V.encode(m), /ALL\(CLOSE > MA\(200\), 3\)[\s\S]*PNL <= -8\.5%/);
});
console.log('PASS', passed, '组，往返', total, '条');
