'use strict';
const assert = require('node:assert/strict');
const A = require('../src/research'),
  I = require('../src/indicators'),
  E = require('../src/engine'),
  R = require('../src/rules'),
  F = require('../src/feed'),
  C = require('../src/catalog');
const db = require('./fixtures.cjs').market,
  intraday = require('./fixtures.cjs').hours;
const cfg = {
  symbol: 'QQQ',
  frequency: 'day',
  start: db.assets.QQQ.at(-1260)[0],
  end: db.assets.QQQ.at(-1)[0],
  capital: 10000,
  fee: 0.03,
  slip: 0.02,
  dividends: true,
};
const m = I.loadMarket(db, 'QQQ');
let count = 0;
function test(title, fn) {
  fn();
  console.log('OK', ++count, title);
}
const setup = { mode: 'grid', metric: 'total', minFills: 1, holdout: 30 };
const range = (start, end, step = 1) => ({ type: 'range', start, end, step });
const code = '快=10\n慢=80\n风控=6%\n买入: MA(快)>MA(慢) 且 RSI(14)<75\n卖出: MA(快)<MA(慢) 或 TRAIL<=-风控';
const space = A.makeGrid(code, {
  快: range(10, 30, 5),
  慢: range(50, 100, 10),
  风控: range('3%', '6%', '1%'),
});
function processBatch(spec, market, step = 13, reverse = false) {
  const out = A.collect(spec),
    ctx = A.workerContext(spec, A.compactMarket(market));
  const process = (size, verify) => {
    const list = [];
    for (let from = 0; from < size; from += step)
      list.push({ from, size: Math.min(step, size - from), verify: verify?.slice(from, from + step) });
    for (const task of reverse ? list.reverse() : list) A.merge(spec, out, A.compute(ctx, task), task.verify);
  };
  process(spec.count);
  const queue = A.validationQueue(spec, out);
  process(queue.length, queue);
  return out;
}
test('整数、百分数、小数、全角、列表和非法步长', () => {
  assert.deepEqual(A.valuesOf(range('1%', '3%', '.5%')), ['1%', '1.5%', '2%', '2.5%', '3%']);
  assert.deepEqual(A.valuesOf(range(-0.2, 0.2, 0.1)), ['-0.2', '-0.1', '0', '0.1', '0.2']);
  assert.deepEqual(A.valuesOf({ list: '20，30、40' }), ['20', '30', '40']);
  assert.deepEqual(A.valuesOf(range(1, 10, 4)), ['1', '5', '9']);
  for (const x of [
    range('1%', '3', 1),
    range(1, 9999999),
    range('1e2', 110),
    range(1, 2, 0),
    range(0, -1),
    { list: '1,100%' },
  ])
    assert.throws(() => A.valuesOf(x));
  assert.throws(() => A.makeGrid(code, { 快: range(1, 5000), 慢: range(1, 5000) }), /上限/);
  assert.throws(() => A.makeGrid('N=[1,2]\n买入:TRUE\n卖出:FALSE'), /没有用于/);
  assert.throws(() => A.makeGrid('N=1\n买入:fetch(5)\n卖出:FALSE'));
});
test('5,593,020 组按索引生成，高维参数无预展开', () => {
  const grid = A.makeGrid(
    '均值=100\n下限=30\n上限=60\n止损=5%\n买入:CLOSE>MA(均值) 且 RSI(14)<下限\n卖出:RSI(14)>上限 或 PNL<=-止损',
    { 均值: range(10, 300), 下限: range(10, 40), 上限: range(60, 90), 止损: range('1%', '20%', '1%') },
  );
  assert.equal(grid.count, 5593020);
  assert(JSON.stringify(grid).length < 8000);
  assert.match(A.formula(grid, 0), /均值 = 10\n下限 = 10\n上限 = 60\n止损 = 1%/);
  assert.match(A.formula(grid, 5593019), /均值 = 300\n下限 = 40\n上限 = 90\n止损 = 20%/);
  for (const j of [0, 1, 12547, 5593019]) assert.equal(R.compile(A.formula(grid, j)).length, 1);
});
test('内嵌数字、百分数、中文后置及多参数列表保持含义', () => {
  for (const rule of [
    '买入:CLOSE>MA200 且 RSI(14)<40\n卖出:RSI(14)>65 或 TRAIL<=-10%',
    'VIX 大于 30 时买入，VIX 小于 18 时卖出',
    'P1=20\n买入:MA(P1)>MA(35)\n卖出:PNL < -.01',
  ]) {
    const before = R.compile(rule)[0],
      after = R.compile(A.exposeNumbers(rule))[0];
    assert.deepEqual(E.simulate(m, cfg, before).stats, E.simulate(m, cfg, after).stats);
  }
  const list = A.makeGrid('N=[20,50,100,150,200,250];Fast=[5,10,15];买入:MA(Fast)>MA(N);卖出:MA(Fast)<MA(N)');
  assert.equal(list.count, 18);
  assert.throws(
    () => R.compile('N=[20,50,100,150,200,250];Fast=[5,10,15];买入:MA(Fast)>MA(N);卖出:MA(Fast)<MA(N)'),
    /最多/,
  );
});
test('三标的日线与小时线，紧凑统计和完整成交引擎逐项相等', () => {
  let scenarios = 0;
  for (const symbol of ['VOO', 'QQQ', 'BTC'])
    for (const hourly of [false, true]) {
      const market = I.loadMarket(hourly ? F.hourView(db, intraday, symbol) : db, symbol);
      const cfg2 = {
        ...cfg,
        symbol,
        start: market.dates.at(-1300).slice(0, 10),
        end: market.dates.at(-1).slice(0, 10),
      };
      const w = E.range(market, cfg2),
        cache = I.seriesCache(market, 1 << 20);
      for (const p of [null, ...C.templates.flatMap((t) => R.compile(t.code)), ...R.compile(code)]) {
        const one = E.simulate(market, cfg2, p);
        const compact = E.summarize(market, cfg2, p, w, I.evaluator(market, cache));
        assert.deepEqual(compact, one.stats);
        scenarios++;
      }
      assert.ok(cache.hits > 0);
      assert.ok(cache.values.size <= cache.capacity);
      assert.throws(() => I.evaluator(m, cache), /不一致/);
    }
  console.log('  exact on', scenarios, 'sets of all statistics');
});
test('三榜排序、热图、成交过滤、未见样本和倒序分发', () => {
  const spec = A.prepare(m, cfg, { ...setup, space });
  const a = processBatch(spec, m),
    b = processBatch(spec, m, 17, true);
  assert.equal(a.done, 120);
  assert.equal(a.invalid, 0);
  assert(a.hits > 0);
  assert.deepEqual(a.ranks, b.ranks);
  assert.deepEqual(a.validation, b.validation);
  for (const k of A.METRICS) {
    assert.equal(a.ranks[k].length, A.TOP);
    assert.equal(
      a.heat.bins.reduce((n, cell) => n + cell[k].n, 0),
      a.eligible[k],
    );
    const gold = Array.from({ length: 120 }, (_, i) => A.readStats(a.all, i * A.COLS, i))
      .filter((x) => Number.isFinite(x[k]))
      .sort((x, y) => y[k] - x[k] || y.total - x.total || x.id - y.id)
      .slice(0, A.TOP);
    assert.deepEqual(gold, a.ranks[k]);
    const id = gold[0].id,
      plan = R.compile(A.formula(space, id))[0];
    const train = E.simulate(m, { ...cfg, end: m.dates[spec.windows[0].train[1]] }, plan);
    const later = E.simulate(m, { ...cfg, start: m.dates[spec.windows[0].test[0]] }, plan);
    assert.equal(gold[0].total, train.stats.total);
    assert.equal(a.validation.get('0:' + id).total, later.stats.total);
  }
  const skip = processBatch(A.prepare(m, cfg, { ...setup, space, minFills: 1000 }), m);
  assert.equal(skip.rejected, 120);
  assert.equal(skip.validation.size, 0);
});
test('只更改样本外行情，训练排名及所有训练值保持一致', () => {
  const s = A.makeGrid(C.templates[0].code, { N: range(10, 100, 5) });
  const spec = A.prepare(m, cfg, { ...setup, space: s });
  const copy = I.loadMarket(db, 'QQQ');
  for (let j = spec.windows[0].test[0]; j < m.length; j++) {
    copy.fields.CLOSE[j] *= j % 2 ? 1.04 : 0.9;
    copy.fields.OPEN[j] *= j % 2 ? 0.9 : 1.04;
  }
  const a = processBatch(spec, m),
    b = processBatch(spec, copy);
  assert.deepEqual(a.ranks, b.ranks);
  assert.deepEqual(a.all, b.all);
  assert.notDeepEqual(a.validation, b.validation);
});
test('小时线同一天内滚动和扩展，验证块无重叠，各轮训练冠军逐组核验', () => {
  const btc = I.loadMarket(F.hourView(db, intraday, 'BTC'), 'BTC');
  const config = {
    ...cfg,
    symbol: 'BTC',
    start: btc.dates.at(-245).slice(0, 10),
    end: btc.dates.at(-1).slice(0, 10),
  };
  const s = A.makeGrid(C.templates[0].code, { N: range(4, 30, 2) });
  for (const expanding of [true, false]) {
    const spec = A.prepare(btc, config, {
      ...setup,
      mode: 'walk',
      train: 120,
      test: 19,
      space: s,
      expanding,
    });
    const out = processBatch(spec, btc, 5, true);
    assert.equal(spec.windows.at(-1).test[1], btc.length - 1);
    assert(spec.windows.length > 4);
    for (const [i, w] of spec.windows.entries()) {
      if (i) assert.equal(spec.windows[i - 1].test[1] + 1, w.test[0]);
      assert.equal(w.train[1] + 1, w.test[0]);
      assert.equal(w.test[1] - w.test[0] + 1, 19);
      assert.equal(w.train[1] - w.train[0] + 1, 120 + (expanding ? 19 * i : 0));
      const gold = Array.from({ length: s.count }, (_, id) => ({
        id,
        ...E.summarize(btc, config, A.planAt(s, id), E.windowAt(btc, ...w.train)),
      }))
        .filter((x) => x.fills > 0)
        .sort((a, b) => b.total - a.total || a.id - b.id)[0];
      assert.equal(gold?.id, out.folds[i].best?.id);
      if (gold)
        assert.equal(
          out.validation.get(i + ':' + gold.id).total,
          E.summarize(btc, config, A.planAt(s, gold.id), E.windowAt(btc, ...w.test)).total,
        );
    }
  }
});
test('策略组合独立解析，同名中间变量隔离，重复信号去重', () => {
  const sources = [C.templates[4], C.templates[8], C.templates[5]].map((t) => R.compile(t.code)[0]);
  const parts = (k) => sources.map((p, i) => ({ name: 'test' + i, expr: A.expression(p[k]) }));
  const s = A.makeCombo({
    buys: parts('buy').concat(parts('buy')),
    sells: parts('sell'),
    buyDepth: 2,
    sellDepth: 1,
    buyOp: 'AND',
    sellOp: 'OR',
  });
  assert.equal(s.count, 18);
  for (let i = 0; i < 3; i++)
    assert.deepEqual(E.simulate(m, cfg, A.planAt(s, i * 3 + i)).stats, E.simulate(m, cfg, sources[i]).stats);
  assert(A.formula(s, 17).includes(' AND '));
  assert.equal(processBatch(A.prepare(m, cfg, { ...setup, mode: 'combo', space: s }), m).invalid, 0);
  assert.throws(() => A.makeCombo({ buys: [{ expr: 'MA(20)' }], sells: [], buyDepth: 1, buyOp: 'AND' }));
});
test('错误周期不参与排名，空仓与无夏普值单独统计', () => {
  const s = A.makeGrid('N=1\n买入: CLOSE>MA(N)\n卖出:FALSE', { N: { list: '0,200,10.1,2' } });
  const out = processBatch(A.prepare(m, cfg, { ...setup, space: s }), m);
  assert.equal(out.invalid, 2);
  assert.equal(out.eligible.total, 2);
  const no = A.makeGrid('买入:FALSE\n卖出:FALSE');
  const flat = processBatch(A.prepare(m, cfg, { ...setup, minFills: 0, space: no }), m);
  assert.equal(flat.eligible.sharpe, 0);
  assert.equal(flat.ranks.total[0].total, 0);
});
test('同种子、不同调度、批次及重排，蒙特卡洛输出逐值一致', () => {
  const returns = E.simulate(m, cfg, R.compile(code)[0]).returns;
  const opts = { mode: 'mc', returns, count: 10550, seed: 238740, horizon: 80, block: 7, limit: 10 };
  const spec = A.prepare(m, cfg, opts);
  const a = processBatch(spec, m, 512),
    b = processBatch(spec, m, 77, true);
  assert.deepEqual(a.paths, b.paths);
  assert.deepEqual(a.fan, b.fan);
  for (let i = 0; i < spec.mc.sample; i++) {
    assert.equal(a.fan[(i + 1) * spec.mc.steps.length - 1], a.paths[i * 2]);
    assert(a.paths[i * 2 + 1] <= Math.min(0, a.paths[i * 2]) + 1e-14);
  }
  const rep = A.monteReport(spec.mc, a.paths, a.fan);
  assert.equal(
    rep.hist.reduce((s, b) => s + b.count, 0),
    opts.count,
  );
  assert.equal(
    rep.ddHist.reduce((s, b) => s + b.count, 0),
    opts.count,
  );
  assert.notDeepEqual(A.sample({ ...spec.mc, seed: 2 }, 0, 3).paths, A.sample(spec.mc, 0, 3).paths);
});
test('循环区块抽样已知收益、复利、回撤和分位数', () => {
  const opts = { count: 500, seed: 0, horizon: 4, block: 2, limit: 10 };
  const mc = A.monteSpec([0.1, -0.1], opts);
  const { paths, fan } = A.sample(mc, 0, mc.count);
  const rep = A.monteReport(mc, paths, fan);
  for (const t of rep.totals) assert.ok(Math.abs(t - (0.99 ** 2 - 1)) < 1e-12);
  assert.equal(rep.loss, 1);
  assert.equal(rep.hit, 1);
  assert.equal(A.quantile([10, 20, 30], 0.25), 15);
  const flat = A.monteSpec([0, 0], opts);
  const x = A.sample(flat, 0, flat.count),
    r = A.monteReport(flat, x.paths, x.fan);
  assert.equal(r.loss, 0);
  assert.equal(r.hit, 0);
  assert.equal(r.hist.length, 1);
  assert.throws(() => A.monteSpec([0.1, 0.1], { ...opts, block: 3 }));
  assert.throws(() => A.monteSpec([0.1, -1], opts));
});
console.log('PASS', count, 'research suites');
