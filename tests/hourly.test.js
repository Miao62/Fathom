'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path');
const F = require('../src/feed.js'),
  R = require('../src/rules.js'),
  I = require('../src/indicators.js'),
  E = require('../src/engine.js');
const db = require('./fixtures.cjs').market,
  seed = require('./fixtures.cjs').hours;
let total = 0;
const test = (s, f) => {
  f();
  console.log('OK', ++total, s);
};
const epoch = (s) => Date.parse(s + 'Z') / 1000;
function fixture(symbol, start, times, values, now, end, interval = '1h') {
  const q = { open: [], high: [], low: [], close: [], volume: [] };
  for (const x of values) {
    q.open.push(x);
    q.high.push(x == null ? null : x + 1);
    q.low.push(x == null ? null : x - 1);
    q.close.push(x);
    q.volume.push(x == null ? null : 10);
  }
  const period = { start, end };
  const meta = {
    symbol,
    currency: 'USD',
    dataGranularity: interval,
    regularMarketTime: now,
    regularMarketPrice: values.at(-1),
    previousClose: 91,
    tradingPeriods: [[period]],
    currentTradingPeriod: { regular: period },
  };
  return { chart: { result: [{ timestamp: times, meta, indicators: { quote: [q] } }] } };
}
test('最新报价、未收盘小时线、空值和尾部快照互相分开', () => {
  const start = epoch('2026-06-15T00:00'),
    now = start + 3 * 3600 + 1300;
  const raw = fixture(
    'BTC-USD',
    start,
    [start, start + 3600, start + 7200, start + 10800, now],
    [90, null, 92, 93, 95],
    now,
    start + 86400,
  );
  const x = F.parseHour('BTC', raw, now);
  assert.equal(x.bars.length, 2);
  assert.deepEqual(x.missing, [start + 3600]);
  assert.equal(x.quote.price, 95);
  assert.deepEqual(x.active, [start + 10800, start + 14400, 93, 95, 92, 95, 10]);
  assert.ok(x.bars.every((r) => r[1] <= now));
  assert.throws(() => F.parseHour('QQQ', raw, now));
  assert.throws(() => F.parseHour('BTC', raw, now + 86400));
  assert.throws(() => F.parseHour('BTC', raw, now - 3600));
  const complete = F.parseHour(
    'BTC',
    fixture(
      'BTC-USD',
      start,
      [0, 1, 2, 3, 4].map((i) => start + i * 3600),
      [90, 91, 92, 93, 95],
      start + 14400,
      start + 86400,
    ),
    start + 14400,
  );
  const y = F.mergeHour(x, complete, false);
  assert.equal(y.bars.length, 4);
  assert.deepEqual(y.missing, []);
  assert.throws(() => F.mergeHour(y, x, false));
  assert.throws(() => F.mergeHour(x, { ...complete, splits: [now] }, false));
});
test('美股早收市的末根仅 30 分钟，收市报价不会增加一根', () => {
  const start = epoch('2026-11-27T14:30'),
    end = epoch('2026-11-27T18:00');
  const raw = fixture(
    'QQQ',
    start,
    [start, start + 3600, start + 7200, start + 10800, end],
    [90, 91, 92, 93, 96],
    end,
    end,
  );
  const x = F.parseHour('QQQ', raw, end + 10);
  assert.equal(x.bars.length, 4);
  assert.equal(x.bars.at(-1)[1] - x.bars.at(-1)[0], 1800);
  assert.equal(x.bars.at(-1)[5], 93);
  assert.equal(x.quote.price, 96);
  assert.equal(x.active, null);
  assert.equal(F.clock(x.bars.at(-1)[0], 'QQQ'), '2026-11-27 12:30');
});
test('美股夏令时与冬令时同为纽约开盘 09:30，BTC 为 UTC', () => {
  assert.equal(F.clock(epoch('2025-03-07T14:30'), 'QQQ'), '2025-03-07 09:30');
  assert.equal(F.clock(epoch('2025-03-10T13:30'), 'VOO'), '2025-03-10 09:30');
  assert.equal(F.clock(epoch('2025-03-10T13:30'), 'BTC'), '2025-03-10 13:30');
});
test('日线也排除未结束的交易日，拒绝缺历史的更新', () => {
  const start = epoch('2026-06-15T13:30'),
    end = start + 23400;
  const times = [start - 4 * 86400, start - 3 * 86400, start];
  const q = fixture('VOO', start, times, [110, 112, 120], end - 1, end, '1d');
  assert.equal(F.parseDay('VOO', q, end - 1).length, 2);
  q.chart.result[0].meta.regularMarketTime = end;
  assert.equal(F.parseDay('VOO', q, end + 1).length, 3);
  assert.throws(() => F.updateDaily(db, { ...db.assets, QQQ: db.assets.QQQ.slice(1) }, db.vix));
  const current = F.updateDaily(db, db.assets, db.vix);
  assert.equal(current.awaiting, false);
  assert.throws(() => F.parseVix('<html>failure</html>'));
});
test('VIX 按真实收盘时间对齐，未收盘的未来 VIX 不改变较早信号', () => {
  const a = epoch('2026-11-18T14:30');
  const bars = [0, 1, 2].map((i) => [a + i * 3600, a + i * 3600 + 3600, 20, 25, 18, 21, 100]);
  const data = {
    QQQ: { bars, missing: [] },
    VIX: {
      bars: [
        [a - 1800, a + 1800, 10],
        [a + 1800, a + 5400, 22],
        [a + 5400, a + 9000, 44],
      ],
    },
  };
  const market = I.loadMarket(F.hourView(db, data, 'QQQ'), 'QQQ');
  assert.deepEqual([...market.fields.VIX], [10, 22, 44]);
  assert.deepEqual([...market.fields.VIX_NEW], [1, 1, 1]);
  assert.deepEqual([...market.fields.HOUR], [9, 10, 11]);
  assert.deepEqual([...market.fields.MINUTE], [30, 30, 30]);
  data.VIX.bars[2][2] = 99;
  assert.deepEqual([...I.loadMarket(F.hourView(db, data, 'QQQ'), 'QQQ').fields.VIX], [10, 22, 99]);
  const plan = R.compile('买入: VIX > 15\n卖出: FALSE')[0];
  const output = E.simulate(
    market,
    { capital: 1000, start: '2026-11-18', end: '2026-11-18', fee: 0, slip: 0, dividends: false },
    plan,
  );
  assert.equal(output.trades.length, 1);
  assert.equal(output.trades[0].date, '2026-11-18 11:30');
  assert.equal(output.trades[0].signalDate, '2026-11-18 10:30');
});
for (const s of F.symbols)
  test(s + ' 全部小时线、日历、分红、交易和时间对齐', () => {
    const view = F.hourView(db, seed, s),
      m = I.loadMarket(view, s),
      [start, end] = F.bounds(seed, s);
    const settings = {
      symbol: s,
      start,
      end,
      capital: 10000,
      fee: 0.03,
      slip: 0.02,
      dividends: true,
      frequency: 'hour',
    };
    let k = -1;
    const vix = seed.VIX.bars,
      seen = new Set();
    for (let i = 0; i < m.length; i++) {
      const r = m.times[i],
        d = m.dates[i].slice(0, 10);
      assert.ok(r[1] <= seed[s].quote.t && r[0] < r[1] && r[1] - r[0] <= 3600);
      assert.ok(i === 0 || m.dates[i] > m.dates[i - 1]);
      assert.ok(r[4] <= Math.min(r[2], r[5]) && r[3] >= Math.max(r[2], r[5]));
      assert.equal(m.fields.MINUTE[i], s === 'BTC' ? 0 : 30);
      if (s !== 'BTC') assert.ok(m.fields.HOUR[i] >= 9 && m.fields.HOUR[i] <= 15);
      if (m.fields.DIV[i] > 0) {
        assert.ok(!seen.has(d));
        seen.add(d);
        assert.ok(i === 0 || !m.dates[i - 1].startsWith(d));
      }
      while (k + 1 < vix.length && vix[k + 1][1] <= r[1]) k++;
      if (k >= 0) {
        assert.equal(m.fields.VIX[i], vix[k][2]);
        assert.equal(view.available[i].t, vix[k][1]);
      } else assert.ok(Number.isNaN(m.fields.VIX[i]));
    }
    const plan = R.compile('买入: MA(12)>MA(55) 且 VIX < 30\n卖出: MA(12)<MA(55) 或 PNL <= -6%')[0];
    const out = E.simulate(m, settings, plan);
    assert.equal(out.window.n, m.length);
    assert.equal(out.window.gaps.length, seed[s].missing.length);
    for (const t of out.trades) {
      assert.equal(t.signalDate, m.dates[t.idx - 1]);
      assert.equal(t.open, m.fields.OPEN[t.idx]);
      assert.equal(t.vix, m.fields.VIX[t.idx - 1]);
    }
    const mid = m.dates[Math.floor(m.length / 2)].slice(0, 10);
    const split = E.split(m, settings, plan, mid);
    assert.ok(split.leftEnd.slice(0, 10) < mid && split.rightStart.slice(0, 10) === mid);
    let units = settings.capital / (m.fields.OPEN[0] * (1 + settings.slip / 100) * (1 + settings.fee / 100));
    for (let i = 1; i < m.length; i++) units *= 1 + m.fields.DIV[i] / m.fields.CLOSE[i];
    const hold = E.simulate(m, settings);
    assert.ok(Math.abs(hold.stats.end - units * m.fields.CLOSE.at(-1)) < 1e-5);
  });
test('小时规则实例可编译且入场在信号之后', () => {
  const list = R.compile(fs.readFileSync(path.join(__dirname, '../examples/05-小时线时段过滤.txt'), 'utf8'));
  assert.equal(list.length, 3);
  const q = I.loadMarket(F.hourView(db, seed, 'QQQ'), 'QQQ');
  const out = E.simulate(
    q,
    { start: '2025-04-01', end: '2025-06-30', capital: 10000, slip: 0, fee: 0, dividends: true },
    list[0],
  );
  assert.ok(out.trades.some((t) => t.signalDate.endsWith('09:30') && t.date.endsWith('10:30')));
});
test('合法缓存可读取，异常报价与乱序缓存拒绝', () => {
  const now = db.demo ? seed.BTC.quote.t : F.sec();
  const data = { version: 2, db, feed: seed, at: now };
  assert.equal(F.verifyCache(data, db, seed, now), data);
  const copy = structuredClone(data);
  copy.feed.BTC.bars[5][1] = copy.feed.BTC.bars[5][0] - 1;
  assert.throws(() => F.verifyCache(copy, db, seed, now));
  assert.throws(() => F.verifyCache({ ...data, at: data.at + 86400 }, db, seed, now));
});
