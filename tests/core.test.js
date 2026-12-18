'use strict';

const assert = require('node:assert/strict');
const C = require('../src/catalog.js'),
  R = require('../src/rules.js'),
  I = require('../src/indicators.js'),
  E = require('../src/engine.js');
const DB = require('./fixtures.cjs').market;
let count = 0;
function test(name, fn) {
  fn();
  ++count;
  console.log('OK', name);
}
function close(a, b, tol = 1e-9) {
  assert.ok(Number.isFinite(a) && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} != ${b}`);
}
const date = (i) => new Date(Date.UTC(2020, 0, 1 + i)).toISOString().slice(0, 10);
function mock(closes, opens = closes, div = [], vix = []) {
  const rows = closes.map((c, i) => [
    date(i),
    opens[i],
    Math.max(c, opens[i]) + 1,
    Math.min(c, opens[i]) - 1,
    c,
    1000 + i,
    div[i] || 0,
  ]);
  return I.loadMarket(
    { assets: { BTC: rows }, vix: vix.map((x, i) => [date(i), x]).filter((x) => x[1] != null) },
    'BTC',
  );
}
const config = (m) => ({
  start: m.dates[0],
  end: m.dates.at(-1),
  capital: 10000,
  fee: 0,
  slip: 0,
  dividends: true,
});
const run = (m, txt, options = {}) =>
  E.simulate(m, { ...config(m), ...options }, txt ? R.compile(txt)[0] : null);
const vec = (m, expr) => I.evaluator(m).read(R.parseExpr(expr));
const arr = [100, 110, 90, 105, 120],
  market = mock(arr);
test('安全语法与错误定位', () => {
  for (const expr of [
    'globalThis.alert(1)',
    'constructor',
    '1/0 > 1',
    'CLOSE > REF(CLOSE, -1)',
    'MA(0)>0',
    'MA(20.5)>0',
    'CLOSE > MA(200',
    'MA(2) > 0 > 0',
    'VIX AND TRUE',
    'CLOSE',
    'MA(BARS, 3)>5',
    'MA(6000)>0',
    'IF(1,2,3) > 1',
    '!!(window)',
  ]) {
    assert.throws(() => R.compile('买入: ' + expr + '\n卖出: FALSE'), /第|括号/);
  }
  assert.throws(() => R.compile('买入: TRUE'), /卖出/);
  assert.throws(() => R.compile('N = [10,10]\n买入: TRUE\n卖出: FALSE'), /重复/);
  assert.throws(() => R.compile('NN=[1,2,3,4]\nMM=[1,2,3,4]\n买入: TRUE\n卖出: FALSE'), /12/);
});
test('中文、全角、百分数、布尔优先级、跨行与交叉', () => {
  const x = R.compile(
    'N＝２ # 参数\n买入：收盘价大于MA（N） 且 (RET ≥ 5%\n 或 VIX < 10)；卖出：收盘价下穿MA2',
  )[0];
  const ev = I.evaluator(market);
  assert.equal(ev.read(x.buy)[1], 1);
  assert.equal(ev.read(x.sell)[2], 1);
  assert.equal(vec(market, 'TRUE OR FALSE AND FALSE'), 1);
  assert.deepEqual([...vec(market, '上穿(CLOSE,100)')], [NaN, 1, 0, 1, 0]);
});
test('多组参数笛卡尔积与变量引用', () => {
  const x = R.compile('高线 = [25,30,35]\n低线 = [15,18]\n买入: VIX > 高线\n卖出: VIX < 低线');
  assert.equal(x.length, 6);
  assert.deepEqual(x[3].params, ['高线=30', '低线=18']);
  assert.ok(x.every((y) => R.compile(y.code).length === 1));
});
test('均线、极值、波动和递推', () => {
  const m = mock([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual([...vec(m, 'MA(3)')], [NaN, NaN, 2, 3, 4, 5, 6, 7, 8]);
  close(vec(m, 'EMA(3)')[8], 8);
  close(vec(m, 'WMA(3)')[8], (7 + 16 + 27) / 6);
  close(vec(m, 'STD(3)')[8], Math.sqrt(2 / 3));
  close(vec(m, 'RSI(3)')[3], 100);
  close(vec(m, 'ATR(3)')[5], 2);
  close(vec(m, 'HHV(3)')[4], 6);
  close(vec(m, 'LLV(3)')[4], 2);
  close(vec(m, 'ROC(3)')[4], 1.5);
  close(vec(m, 'SUM(CLOSE, 3)')[4], 12);
  close(vec(m, 'BOLL_LOW(3,2)')[4], 4 - 2 * Math.sqrt(2 / 3));
  close(vec(m, 'ADX(3)')[6], 100);
});
test('缺失历史不触发，逻辑短路、连续和计数', () => {
  assert.ok(Number.isNaN(vec(market, 'NOT(CLOSE>MA(10))')[3]));
  assert.equal(vec(market, 'CLOSE>MA(10) OR TRUE')[3], 1);
  assert.equal(vec(market, 'LOW<MA(10) AND FALSE')[3], 0);
  assert.equal(vec(market, 'ALL(CLOSE>100,2)')[4], 1);
  assert.equal(vec(market, 'COUNT(CLOSE>100,4)')[4], 3);
  assert.equal(vec(market, 'ANY(CLOSE>100,2)')[2], 1);
  assert.ok(Number.isNaN(vec(market, 'REF(CLOSE>100,1)')[0]));
});
test('VIX 只用已知日线，不回填未来值', () => {
  const m = mock(arr, arr, [], [null, 32, null, null, 17]);
  assert.deepEqual([...m.fields.VIX], [NaN, 32, 32, 32, 17]);
  assert.deepEqual([...m.fields.VIX_NEW], [0, 1, 0, 0, 1]);
  const out = run(m, '买入: VIX>30\n卖出: VIX<18');
  assert.equal(out.trades[0].date, date(2));
  assert.equal(out.trades.length, 1);
  assert.equal(out.stats.next, 'sell');
});
test('收盘信号次开盘执行，末日信号不成交', () => {
  const m = mock([100, 120, 80, 130], [90, 105, 130, 70]);
  const out = run(m, '买入: CLOSE > 110\n卖出: CLOSE < 100');
  assert.deepEqual(
    out.trades.map((t) => [t.side, t.signalDate, t.date, t.price]),
    [
      ['buy', date(1), date(2), 130],
      ['sell', date(2), date(3), 70],
    ],
  );
  close(out.stats.end, (10000 * 70) / 130);
  assert.equal(out.stats.next, 'buy');
  assert.equal(out.stats.rounds, 1);
});
test('区间外预热与首日执行', () => {
  const out = run(market, '买入: CLOSE > MA2\n卖出: FALSE', { start: date(2) });
  assert.equal(out.trades[0].signalDate, date(1));
  assert.equal(out.trades[0].price, 90);
  close(out.stats.end, (10000 * 120) / 90);
  const no = run(market, '买入: CLOSE > MA200\n卖出: FALSE');
  assert.equal(no.stats.fills, 0);
  close(no.stats.end, 10000);
  assert.equal(no.stats.winRate, null);
});

test('双边费用及滑点精算', () => {
  const m = mock([100, 101, 120], [100, 105, 115]);
  const out = run(m, '买入: DAY = 1\n卖出: DAY = 2', { fee: 1, slip: 2 });
  const qty = 10000 / (105 * 1.02 * 1.01);
  close(out.stats.end, qty * 115 * 0.98 * 0.99);
  close(out.stats.fees, 0.01 * qty * (105 * 1.02 + 115 * 0.98));
  close(out.stats.slip, qty * 220 * 0.02);
  close(out.stats.winRate, 1);
  assert.equal(out.stats.held, false);
});
test('除息归属、卖出日分红和收盘再投', () => {
  const p = [100, 99, 100, 110],
    m = mock(p, p, [0, 1, 3, 0]);
  close(run(m).stats.end, (10000 / 100) * (100 / 99) * (103 / 100) * 110);
  close(run(m, null, { dividends: false }).stats.end, 11000);
  const out = run(m, '买入: DAY = 1\n卖出: DAY = 2');
  close(out.stats.end, (10000 / 99) * 103);
  close(out.stats.dividends, (10000 / 99) * 3);
});
test('持仓收益、回撤止损、持有时长', () => {
  const m = mock([100, 100, 120, 106, 150]);
  for (const condition of [
    'TRAIL < -10%',
    'PNL<10% AND BARS>1',
    '持仓天数 >= 3',
    'BARS >= 3 且 ENTRY=100 且 HELD',
  ]) {
    const out = run(m, '买入: DAY = 1\n卖出: ' + condition);
    assert.equal(out.trades[1].idx, 4);
    close(out.stats.end, 15000);
  }
});
test('两侧同时为真时卖出优先，空仓不入场', () => {
  const x = run(market, '买入: TRUE\n卖出: TRUE');
  assert.equal(x.stats.fills, 0);
  assert.equal(x.stats.conflicts, 5);
  const y = run(market, '买入: TRUE\n卖出: DAY>=2');
  assert.deepEqual(
    y.trades.map((x) => x.side),
    ['buy', 'sell'],
  );
});
test('最大回撤从本金开始，最后不强卖', () => {
  const out = run(mock([80, 120, 75, 90], [100, 100, 110, 70]));
  close(out.stats.maxDD, 75 / 120 - 1);
  assert.equal(out.stats.ddBegin, 1);
  assert.equal(out.stats.ddEnd, 2);
  close(out.stats.end, 9000);
  assert.equal(out.stats.held, true);
  assert.equal(out.stats.fills, 1);
  close(out.stats.exposure, 1);
  assert.equal(out.stats.cagr, null);
});
test('禁止无效输入和空区间', () => {
  for (const bad of [
    { start: '1901-01-01' },
    { end: '2020-01-01' },
    { end: '2020-02-30' },
    { fee: -0.1 },
    { slip: 50 },
    { capital: NaN },
    { capital: 0 },
  ])
    assert.throws(() => run(market, null, bad));
});
test('行情数据完整，全部示例、指标、三标的回归', () => {
  for (const key of ['VOO', 'QQQ', 'BTC']) {
    const m = I.loadMarket(DB, key);
    for (const [i, r] of m.bars.entries()) {
      assert.ok(!i || r[0] > m.dates[i - 1]);
      assert.ok(r[2] >= Math.max(r[1], r[4]) && r[3] <= Math.min(r[1], r[4]));
      assert.ok(m.vixDays[i] <= r[0] && m.fields.VIX[i] > 0);
    }
    const ev = I.evaluator(m);
    for (const item of C.catalog)
      if (!item.dynamic) {
        const seq = ev.read(R.parseExpr(item.code));
        assert.ok(Number.isFinite(seq.at(-1)), item.code);
      }
    const cfg = { ...config(m), start: '2020-01-01', fee: 0.03, slip: 0.02 };
    for (const x of C.templates)
      for (const p of R.compile(x.code)) {
        const out = E.simulate(m, cfg, p);
        assert.ok(out.equity.every((v) => v > 0 && Number.isFinite(v)));
        assert.ok(out.drawdown.every((v) => v <= 1e-9 && v >= -1));
        assert.ok(out.trades.every((v, i) => v.signalDate < v.date && v.side === (i % 2 ? 'sell' : 'buy')));
        close(
          Object.values(out.periods).reduce((acc, y) => acc * (1 + y.return), 1),
          1 + out.stats.total,
        );
      }
    close(run(m, '买入: TRUE\n卖出: FALSE', cfg).stats.end, run(m, null, cfg).stats.end);
  }
});
test('改变未来行情不会改变过去值与过去交易', () => {
  const m = I.loadMarket(DB, 'QQQ'),
    k = m.length - 80;
  const cut = I.loadMarket({ ...DB, assets: { QQQ: m.bars.slice(0, k) } }, 'QQQ');
  const full = { ...config(m), start: '2022-01-01' },
    part = { ...full, end: cut.dates.at(-1) };
  for (const item of C.catalog.filter((x) => !x.dynamic)) {
    const a = vec(m, item.code),
      b = vec(cut, item.code);
    assert.deepEqual(a.slice(0, k), b);
  }
  for (const x of C.templates) {
    const p = R.compile(x.code)[0],
      a = E.simulate(m, full, p),
      b = E.simulate(cut, part, p);
    assert.deepEqual(a.equity.slice(0, b.equity.length), b.equity);
    assert.deepEqual(
      a.trades.filter((t) => t.date <= part.end),
      b.trades,
    );
  }
});

test('中文后置条件与参数引用校验', () => {
  const a = R.compile('当 VIX 大于 30 时买入，VIX 小于 18 时卖出');
  assert.equal(a.length, 1);
  assert.throws(() => R.compile('N=[30,50]\n买入: CLOSE > MA(200)\n卖出: FALSE'), /没有用于/);
  assert.throws(() => R.compile('# 示例\n\n买入: UNKNOWN > 1\n卖出: FALSE'), /第 3 行/);
  assert.equal(R.compile('N=[30,50]\n线 = MA(N)\n买入: CLOSE>线 卖出: CLOSE<线').length, 2);
});
test('按成交反查原始信号，包括开仓前和持仓中', () => {
  const m = I.loadMarket(DB, 'QQQ');
  const cfg = { ...config(m), start: '2021-12-17', fee: 0.03, slip: 0.02 };
  for (const x of C.templates) {
    const out = E.simulate(m, cfg, R.compile(x.code)[0]);
    for (const trade of out.trades.slice(0, 6)) {
      const at = trade.idx - 1,
        q = E.explain(m, out, at);
      assert.equal(q.date, trade.signalDate);
      assert.equal(q.action, trade.side);
      assert.ok(q.checks.length >= 2);
      if (at >= 0) {
        assert.equal(q.buy, out.buySignal[at]);
        assert.equal(q.sell, out.sellSignal[at]);
        assert.equal(q.state.HELD, out.position[at]);
      }
    }
  }
});
test('2024 完整年度含分红的长期持有结果', () => {
  for (const [symbol, expected] of DB.demo ? [
    ['VOO', -0.04588851457145404],
    ['QQQ', 0.04097146378333494],
    ['BTC', -0.8228965488653299],
  ] : [
    ['VOO', 0.24975939221354237],
    ['QQQ', 0.2557656801428605],
    ['BTC', 1.21054746592571],
  ]) {
    const m = I.loadMarket(DB, symbol);
    const x = run(m, null, { start: '2023-12-20', end: '2024-12-31' });
    close(x.periods['2024'].return, expected, 0.00001);
  }
});

test('分段复验不继承前一段的仓位，两段不重叠', () => {
  const m = mock([100, 101, 102, 103, 104, 105]);
  const p = R.compile('买入: DAY=1\n卖出: FALSE')[0],
    cfg = config(m);
  const result = E.split(m, cfg, p, date(3));
  assert.equal(result.leftEnd, date(2));
  assert.equal(result.rightStart, date(3));
  assert.equal(result.left.fills, 1);
  assert.equal(result.right.fills, 0);
  close(result.left.end, (10000 * 102) / 101);
  close(result.right.end, 10000);
  assert.throws(() => E.split(m, cfg, p, date(1)), /至少/);
});
console.log('通过', count, '项测试');
