'use strict';
const assert = require('node:assert/strict');
const C = require('../src/candles.js');
const db = require('./fixtures.cjs').market;

let cases = 0,
  checked = 0;
function test(label, fn) {
  fn();
  cases++;
  console.log('OK', label);
}
function periodKey(date, period) {
  if (period === 'month') return date.slice(0, 7);
  if (period === 'day') return date;
  // Independently map a UTC trading date to its Monday rather than using the plot's week index.
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
function verifyBar(result, raw, before, from, to) {
  assert.deepEqual(
    [
      result.start,
      result.date,
      result.first,
      result.last,
      result.prev,
      result.o,
      result.h,
      result.l,
      result.c,
      result.v,
    ],
    [
      raw[0][0],
      raw.at(-1)[0],
      from,
      to,
      before,
      raw[0][1],
      Math.max(...raw.map((r) => r[2])),
      Math.min(...raw.map((r) => r[3])),
      raw.at(-1)[4],
      raw.reduce((sum, r) => sum + r[5], 0),
    ],
  );
  checked++;
}
for (const [symbol, bars] of Object.entries(db.assets)) {
  for (const period of ['day', 'week', 'month'])
    test(`${symbol} ${period} · all OHLCV, boundaries and date mapping`, () => {
      const rows = C.rollup(bars, 0, bars.length, period, []);
      let begin = 0;
      for (const r of rows) {
        let end = begin;
        const key = periodKey(bars[begin][0], period);
        while (end + 1 < bars.length && periodKey(bars[end + 1][0], period) === key) end++;
        verifyBar(r, bars.slice(begin, end + 1), begin ? bars[begin - 1][4] : NaN, begin, end);
        assert.equal(r.v, r.aux);
        begin = end + 1;
      }
      assert.equal(begin, bars.length);
      // Even the farthest zoom must preserve the true extremes and every unit of volume.
      const grouped = C.bucket(rows, 0, rows.length - 1, 117, 'VOL');
      assert.ok(grouped.list.length <= 117);
      let start = 0;
      for (const r of grouped.list) {
        assert.equal(start, r.first);
        verifyBar(r, bars.slice(start, r.last + 1), start ? bars[start - 1][4] : NaN, start, r.last);
        assert.equal(r.v, r.aux);
        start = r.last + 1;
      }
      assert.equal(start, bars.length);
    });
}
test('partial months and partial weeks keep trades, prev close, end-of-group indicators and volumes', () => {
  const bars = db.assets.BTC;
  const from = bars.findIndex((b) => b[0] === '2023-12-29');
  const fills = [
    { idx: 0, side: 'buy' },
    { idx: 1, side: 'sell' },
    { idx: 3, side: 'buy' },
    { idx: 7, side: 'sell' },
  ];
  const line = { values: bars.map((b) => 2 * b[4]) };
  const aux = bars.map((_, idx) => idx % 80);
  for (const period of ['week', 'month']) {
    const r = C.rollup(bars, from, 8, period, fills, [line], aux);
    assert.equal(r.length, 2);
    assert.equal(r[0].date, '2023-12-31');
    assert.equal(r[1].start, '2024-01-01');
    assert.equal(r[1].date, '2024-01-05');
    assert.deepEqual(r[0].fills, fills.slice(0, 2));
    assert.deepEqual(r[1].fills, fills.slice(2));
    assert.equal(r[0].prev, bars[from - 1][4]);
    assert.equal(r[0].aux, aux[from + 2]);
    assert.equal(r[1].lines[0], line.values[from + 7]);
    const merged = C.bucket(r, 0, 1, 1, 'RSI').list[0];
    assert.equal(merged.aux, aux[from + 7]);
    assert.deepEqual(merged.fills, fills);
    verifyBar(merged, bars.slice(from, from + 8), bars[from - 1][4], 0, 7);
  }
});
test('solid, centered bodies with upper & lower wicks at 100% to 300% DPI', () => {
  for (const dpr of [1, 1.25, 1.5, 1.75, 2, 2.5, 3])
    for (const pitch of [5.9, 8, 12, 15.5, 22, 57, 100]) {
      const bar = { o: 22, c: 30, h: 39, l: 12 },
        y = (v) => 50 - v;
      const g = C.geometry(bar, 25.4, y, pitch, dpr);
      for (const value of [
        g.bodyLeft,
        g.bodyWidth,
        g.wickLeft,
        g.wickWidth,
        g.bodyTop,
        g.bodyHeight,
        g.wickTop,
        g.wickBottom,
      ]) {
        assert.ok(Math.abs(value * dpr - Math.round(value * dpr)) < 1e-7);
      }
      assert.ok(g.bodyWidth > g.wickWidth && g.bodyWidth < pitch);
      assert.ok(Math.abs(g.mid - g.bodyLeft - g.bodyWidth / 2) < 1e-8);
      assert.ok(Math.abs(g.mid - g.wickLeft - g.wickWidth / 2) < 1e-8);
      assert.ok(g.wickTop < g.bodyTop && g.wickBottom > g.bodyTop + g.bodyHeight);
      const canvas = {
        rects: [],
        fillRect(...args) {
          this.rects.push([this.fillStyle, ...args]);
        },
      };
      C.candle(canvas, g, '#abc');
      assert.deepEqual(canvas.rects, [
        ['#abc', g.wickLeft, g.wickTop, g.wickWidth, g.wickBottom - g.wickTop],
        ['#abc', g.bodyLeft, g.bodyTop, g.bodyWidth, g.bodyHeight],
      ]);
      const bear = { ...bar, o: 30, c: 22 };
      assert.deepEqual(C.geometry(bear, 25.4, y, pitch, dpr), g);
      assert.equal(C.tone(bear, C.colors(true)), C.tone(bar, C.colors(false)));
      assert.notEqual(C.tone(bear, C.colors(true)), C.tone(bear, C.colors(false)));
      const doji = { o: 20, c: 20, h: 20, l: 20 };
      assert.ok(C.geometry(doji, 25.4, y, pitch, dpr).bodyHeight * dpr >= 1);
      assert.equal(C.tone(doji, C.colors(true)), C.colors(false).flat);
    }
});
test('single day and flat bars remain visible on a nonzero scale', () => {
  const bars = db.assets.QQQ;
  const row = C.rollup(bars, 0, 1, 'day', []);
  assert.equal(row.length, 1);
  assert.equal(C.bucket(row, 0, 0, 100, 'VOL').list[0], row[0]);
  for (const price of [0, 1.5, 800, 180000]) {
    const scale = C.scale(price, price, 200);
    assert.ok(scale.low < price && scale.high > price && scale.levels.every(Number.isFinite));
  }
});

test('持仓色带覆盖首根已持仓、合成内反复交易、未收盘与尾组', () => {
  const pos = Uint8Array.from([0, 1, 1, 1, 0, 1, 0, 1, 1, 0, 1]);
  const list = [
    { first: 2, last: 4 },
    { first: 5, last: 8 },
    { first: 9, last: 10 },
    { first: 11, last: 11, forming: true },
  ];
  assert.deepEqual(C.holdingSpans(list, pos), [
    [0, 2 / 3],
    [1, 1.25],
    [1.5, 2],
    [2.5, 3],
  ]);
  assert.deepEqual(C.holdingSpans(list, new Uint8Array(11)), []);
  assert.deepEqual(C.holdingSpans(list, new Uint8Array(11).fill(1)), [[0, 3]]);
  const daily = C.rollup(db.assets.BTC, 0, 11, 'day', []);
  const whole = C.holdingSpans(daily, pos);
  assert.deepEqual(whole, [
    [1, 4],
    [5, 6],
    [7, 9],
    [10, 11],
  ]);
  for (const period of ['day', 'week', 'month']) {
    const rows = C.rollup(db.assets.BTC, 0, pos.length, period, []);
    for (const size of [1, 2, 4, 7, 15]) {
      const { list } = C.bucket(rows, 0, rows.length - 1, size, 'VOL');
      const ranges = C.holdingSpans(list, pos);
      assert.equal(ranges.length, whole.length);
      for (const [k, bar] of list.entries()) {
        for (let j = bar.first; j <= bar.last; j++) {
          const x = k + (j - bar.first + 0.5) / (bar.last - bar.first + 1);
          assert.equal(
            ranges.some(([a, b]) => x >= a && x < b),
            Boolean(pos[j]),
          );
        }
      }
    }
  }
});
test('BTC 1,053 根日线按 7 根显示，末组 3 根保持真实高低、量价和前收', () => {
  const bars = db.assets.BTC;
  const rows = C.rollup(bars, bars.length - 1053, 1053, 'day', []);
  const { stride, list } = C.bucket(rows, 0, 1052, 165, 'VOL');
  assert.equal(stride, 7);
  assert.equal(list.length, 151);
  const last = list.at(-1);
  assert.equal(last.count, 3);
  verifyBar(last, bars.slice(-3), bars.at(-4)[4], 1050, 1052);
});
console.log(`${cases} suites, ${checked} historical candles independently checked`);
