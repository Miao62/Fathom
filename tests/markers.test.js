'use strict';
const assert = require('node:assert/strict');
const C = require('../src/candles');
const db = require('./fixtures.cjs').market;
let checks = 0, total = 0;
const ok = (s) => console.log('OK', ++checks, s);

function checkLayout(list, width, height, dpr) {
  const box = { L: 9, R: 9 + width, T: 10, B: 10 + height };
  const pitch = width / list.length;
  const scale = C.scale(Math.min(...list.map(b => b.l)), Math.max(...list.map(b => b.h)), height);
  const y = price => box.B - height * (price - scale.low) / (scale.high - scale.low);
  const geom = list.map((b, i) => C.geometry(b, box.L + pitch * (i + 0.5), y, pitch, dpr));
  const tags = C.tradeMarkers(list, geom, box);
  const expected = list.flatMap((b, i) =>
    [...new Set(b.fills.map(t => t.side))].map(s => `${i}-${s}`));
  assert.deepEqual(tags.map(m => `${m.index}-${m.fill.side}`).sort(), expected.sort());
  const labels = tags.filter(t => t.r);
  for (const m of tags) {
    const bar = list[m.index];
    const side = m.buy ? 'buy' : 'sell';
    const source = geom[m.index];
    assert.equal(m.fill, bar.fills.filter(t => t.side === side).at(-1));
    assert.equal(m.pinX, source.mid);
    assert.ok(m.buy ? m.pinY > source.wickBottom : m.pinY < source.wickTop);
    if (!m.r) continue;
    assert.ok(m.r >= 9);
    assert.ok(m.x - m.r >= box.L && m.x + m.r <= box.R);
    assert.ok(m.y - m.r >= box.T && m.y + m.r <= box.B);
    assert.ok((m.y - m.pinY) * (m.buy ? 1 : -1) >= m.r + 8.99);
    for (const p of geom) {
      // Independently check the distance from each square to every real
      // body and wick. The border needs extra blank pixels on each side.
      const gap = (half, top, bottom) => Math.max(
        Math.abs(m.x - p.mid) - half - m.r, top - m.y - m.r, m.y - m.r - bottom);
      assert.ok(gap(p.wickWidth / 2, p.wickTop, p.wickBottom) >= 3.99);
      assert.ok(gap(p.bodyWidth / 2, p.bodyTop, p.bodyTop + p.bodyHeight) >= 3.99);
    }
    for (const other of labels) {
      if (other !== m)
        assert.ok(Math.max(Math.abs(m.x - other.x), Math.abs(m.y - other.y)) >= m.r + other.r + 3.99);
    }
  }
  total += tags.length;
  return tags;
}

const source = db.assets.QQQ.slice(-60);
const fills = [0, 1, 8, 19, 28, 29, 30, 59].map((idx, i) => ({
  idx, date: source[idx][0], price: source[idx][1], side: i % 2 ? 'sell' : 'buy',
}));
const rows = C.rollup(source, 0, source.length, 'day', fills);
let tags = checkLayout(rows, 994, 488, 2);
assert.equal(tags.length, fills.length);
assert.ok(tags.every(m => m.r));
assert.deepEqual(tags.map(m => m.fill), fills);
ok('成交落在实际执行的 K 线上，首尾与相邻方框完整，和实体、影线均留白');

for (const period of ['day', 'week', 'month']) {
  const series = C.rollup(source, 0, source.length, period, fills);
  const combined = C.bucket(series, 0, series.length - 1, 1, 'none').list;
  const both = checkLayout(combined, 780, 245, 1.25);
  assert.deepEqual(both.map(m => m.fill), [fills.at(-2), fills.at(-1)]);
  assert.ok(both.every(m => m.r) && both[0].y > both[1].y);
  assert.deepEqual(combined[0].fills, fills);
}
ok('日周月合并保留每笔记录，双向成交分列上下，指向各方向最后一笔');

const hold = C.rollup(source, 0, source.length, 'day', [fills[0]]);
assert.deepEqual(checkLayout(hold.slice(1), 965, 393, 2), []);
assert.deepEqual(checkLayout([{...hold.at(-1), forming: true}], 800, 312, 1), []);
assert.equal(checkLayout(hold, 850, 268, 1)[0].fill, fills[0]);
ok('窗口从持仓中途开始、没有新成交或末根未收盘时均不产生虚假标记');

for (const symbol of ['VOO', 'QQQ', 'BTC']) {
  const bars = db.assets[symbol].slice(-1053);
  const orders = bars.flatMap(([date, price], idx) =>
    idx % 17 < 2 ? [{ idx, date, price, side: idx % 17 ? 'sell' : 'buy' }] : []);
  const daily = C.rollup(bars, 0, bars.length, 'day', orders);
  for (const [w, h] of [[240, 205], [476, 251], [693, 324], [980, 486], [1560, 642]]) {
    for (const count of [30, 60, 120, 1053]) {
      const view = C.bucket(daily, 1053 - count, 1052, Math.floor(w / 5.9), 'VOL').list;
      for (const dpr of [1, 1.25, 1.5, 1.75, 2, 2.5, 3]) checkLayout(view, w, h, dpr);
    }
  }
}
ok('三个标的、420 种区间与显示组合，检查位置、图表边缘、字母间距和指向');

const many = rows.map((bar, idx) => ({
  ...bar, fills: ['sell', 'buy'].map(side => ({side, idx, date: bar.date, price: bar.o})),
}));
tags = checkLayout(many, 390, 248, 1.5);
assert.equal(tags.length, 120);
assert.ok(tags.some(t => t.r === 0) && tags.some(t => t.r && t.buy) && tags.some(t => t.r && !t.buy));
assert.ok(checkLayout(many, 1600, 600, 1.5).every(t => t.r));
ok('极密成交保留每根每个方向的锚点，放大后恢复全部方框');
console.log('PASS', checks, 'suites,', total, 'trade anchors');
