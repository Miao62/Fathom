'use strict';
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const file = pathToFileURL(require('./fixtures.cjs').page).href;
const db = require('./fixtures.cjs').market;
const I = require('../src/indicators');
const E = require('../src/engine');
const R = require('../src/rules');
const executablePath =
  process.env.QL_BROWSER ||
  (process.env.QL_EDGE
    ? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
    : 'C:/Program Files/Google/Chrome/Application/chrome.exe');
const out = process.env.QL_SCREENSHOTS;
const errors = [];
let n = 0;
const check = (label) => console.log('OK', ++n, label);
const num = (v, digits = 2) =>
  v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
async function run(browser) {
  const p = await browser.newPage({ viewport: { width: 1440, height: 940 }, locale: 'zh-CN', deviceScaleFactor: 2, offline: true });
  p.setDefaultTimeout(6000);
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  p.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url());
  });
  const el = (s) => p.locator(s).first(),
    click = (s) => el(s).click(),
    read = (s) => el(s).innerText();
  const state = () => p.evaluate(() => JSON.parse(localStorage.getItem('hengce.workspace.1')));
  const frame = () =>
    p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const idle = async () => {
    await p.mouse.move(0, 0);
    await frame();
  };
  const image = async (key) => {
    if (!out) return;
    await p.waitForTimeout(240);
    await p.screenshot({ path: path.join(out, `signals-${key}.png`) });
  };
  const resize = async (width, height) => {
    await p.setViewportSize({ width, height });
    await frame();
  };
  const plot = el('#plot');

  await p.goto(file);
  await p.waitForFunction(() => window.hengceReady);
  await p.evaluate(() => {
    // Observe the real commands on the cached plot, not a duplicate of the layout.
    const draw = QLCandles.draw;
    QLCandles.draw = (view, c, ...rest) => {
      window.signalPlot = view;
      const paint = (window.signalPaint = []);
      const rect = c.roundRect, text = c.fillText;
      let box;
      c.roundRect = function (x, y, w, h, ...args) {
        box = {x, y, w, h};
        return rect.call(this, x, y, w, h, ...args);
      };
      c.fillText = function (s, x, y, ...args) {
        if (s === 'B' || s === 'S') paint.push({ s, x, y, box, color: this.fillStyle });
        return text.call(this, s, x, y, ...args);
      };
      try { draw(view, c, ...rest); }
      finally { c.roundRect = rect; c.fillText = text; }
    };
    const proto = CanvasRenderingContext2D.prototype, label = proto.fillText;
    window.axis = [];
    proto.fillText = function (s, ...args) {
      if (this.canvas.id === 'plot') window.axis.push(String(s));
      return label.call(this, s, ...args);
    };
    localStorage.setItem('fathom.gestures.1', '1');
  });
  const geometry = async () => {
    await idle();
    const data = await p.evaluate(() => {
      const {g} = window.signalPlot;
      const {red, green, tradeBuy, tradeSell} = QLView.palette();
      const markers = g.markers.map(({buy, x, y, r, pinX, pinY, index, fill}) =>
        ({buy, x, y, r, pinX, pinY, index, date: fill.date, price: fill.price}));
      return {markers, paint: window.signalPaint, red, green, tradeBuy, tradeSell};
    });
    const {markers, paint, green, red, tradeBuy, tradeSell} = data;
    assert.equal(new Set([green, red, tradeBuy, tradeSell]).size, 4);
    const visible = markers.filter(m => m.r);
    assert.equal(visible.length, paint.length);
    for (const [i, m] of visible.entries()) {
      const {s, color, box, x, y} = paint[i];
      assert.equal(s, m.buy ? 'B' : 'S');
      assert.equal(color.toLowerCase(), m.buy ? tradeBuy : tradeSell);
      assert(box.w >= 18 && box.w === box.h);
      assert.equal(x, box.x + box.w / 2);
      assert(y > box.y && y < box.y + box.h);
      assert(m.buy ? box.y >= m.pinY + 8 : box.y + box.h <= m.pinY - 8);
    }
    return data;
  };
  const hover = async (m, edge = false) => {
    await p.evaluate(() => { window.axis = []; });
    const rect = await plot.boundingBox();
    const offset = edge ? m.r - 2 : 0;
    await p.mouse.move(rect.x + (m.r ? m.x + offset : m.pinX), rect.y + (m.r ? m.y + offset : m.pinY));
    await frame();
    const matched = await read('#tip .fillInfo.targeted');
    assert(matched.includes(m.date) && matched.includes('$' + num(m.price)), matched);
    assert.equal(await read('#tip .targeted .dot'), m.buy ? 'B' : 'S');
    const axis = await p.evaluate(() => window.axis);
    assert(axis.includes(m.date) && axis.includes(num(m.price)), JSON.stringify(axis));
  };
  await click('#strats [data-focus="g3.0"]');
  const initial = await state();
  const qqq = I.loadMarket(db, 'QQQ');
  const strategy = R.compile(initial.groups.find(g => g.id === 'g3').code)[0];
  const run = E.simulate(qqq, initial.settings, strategy);
  const visibleFills = run.trades.filter(t => t.idx >= run.window.n - 60);
  const day = await geometry();
  assert.equal(day.markers.length, visibleFills.length);
  assert.deepEqual(day.markers.map(m => [m.date, m.price, m.buy]),
    visibleFills.map(t => [t.date, t.price, t.side === 'buy']));
  assert.equal(await p.locator('#strats .miniTrace > path:only-child').count(), 4);
  assert.equal(await p.locator('#strats .water').count(), 0);
  assert.equal(await el('.strat.focus').evaluate(e => getComputedStyle(e).backgroundColor), 'rgba(0, 0, 0, 0)');
  await image('day');
  assert(day.markers.length);
  await hover(day.markers.at(-1), true);
  await image('sell');
  check('QQQ 双均线日图与独立引擎逐笔一致，方框角落可选，十字线指向真实成交价和日期');

  await click('#indicatorButton');
  await click('[data-bars="120"]');
  const extended = await geometry();
  assert.deepEqual(extended.markers.map(m=>m.date), run.trades.filter(t => t.idx >= run.window.n - 120).map(t=>t.date));
  await image('120');
  await click('[data-period=week]');
  const week = await geometry();
  const two = week.markers.filter(m => week.markers.some(other => other.index === m.index && other.buy !== m.buy));
  assert(two.length >= 2);
  await image('week');
  for (const m of two) await hover(m);
  await image('both');
  check('120 根日 K、同一周双向成交和指针定位，每个方向独立核对日期、价位及提示');
  const swap = async () => {
    await click('#indicatorButton');
    await click('#colorToggle');
    await p.keyboard.press('Escape');
    await idle();
  };
  const previous = await plot.evaluate(c => c.toDataURL());
  await swap();
  assert.notEqual(previous, await plot.evaluate(c => c.toDataURL()));
  assert.deepEqual(await geometry(), week);
  await image('inverted');
  await swap();
  await click('#theme');
  const light = await geometry();
  assert.deepEqual(light.markers, week.markers);
  assert.notEqual(light.tradeBuy, week.tradeBuy);
  assert.notEqual(light.tradeSell, week.tradeSell);
  await image('light');
  await hover(light.markers.find(m => m.buy));
  await click('#theme');
  await click('#markToggle');
  assert.deepEqual((await geometry()).markers, []);
  await image('off');
  assert.equal(await el('#markToggle').getAttribute('aria-pressed'),'false');
  await click('#markToggle');
  assert.deepEqual(await geometry(), week);
  check('亮暗主题、翻转红绿和开关下，买卖独立配色，开关往返恢复相同的方框');

  await click('[data-tab=trades]');
  const table = await p.locator('#table tbody .token').evaluateAll(nodes => nodes.map(e => [
    e.querySelector('.dot').innerText, e.innerText, getComputedStyle(e.querySelector('.dot')).color]));
  assert(table.length > 1);
  for (const [symbol, label, tone] of table) {
    assert(label.includes(symbol === 'B' ? '买入' : '卖出'));
    const expected = symbol === 'B' ? week.tradeBuy : week.tradeSell;
    assert.equal(tone, `rgb(${expected.slice(1).match(/../g).map(h=>parseInt(h,16)).join(', ')})`);
  }
  await el('#table tbody').scrollIntoViewIfNeeded();
  await image('trades');
  await click('[data-tab=daily]');
  const sell = visibleFills.at(-1);
  const pageSize = await p.locator('#table tbody tr').count();
  await el('#goPage').selectOption(String(Math.floor((run.window.n - 1 - sell.idx) / pageSize)));
  const match = el(`#table tbody tr:has([data-locate="${sell.idx}"])`);
  assert.equal(await match.locator('.token .dot').innerText(), sell.side === 'buy' ? 'B' : 'S');
  assert((await match.innerText()).includes(sell.date));
  await click('[data-tab=compare]');
  await p.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
  check('交易明细与信号核对使用同款 B/S 方框，涨跌和盈亏颜色互不影响');

  await click('[data-period=day]');
  await click('[data-symbol=BTC]');
  await click('#strats [data-focus="g1.0"]');
  await click('[data-do=fit]');
  const full = await geometry();
  const shifted = full.markers.find(m => m.r && Math.abs(m.x - m.pinX) > 4);
  assert(shifted);
  await image('btc');
  await hover(shifted, true);
  await click('[data-period=hour]');
  await click('[data-do=fit]');
  const hour = await geometry();
  assert(hour.markers.length);
  await hover(hour.markers.find(m=>m.r));
  await idle();
  await click('#markToggle');
  await p.reload();
  await p.waitForFunction(()=>window.hengceReady);
  assert.equal(await el('#markToggle').getAttribute('aria-pressed'),'false');
  assert.deepEqual(errors, []);
  check('平移后的方框正确定位原始 K 线，BTC 日线、小时线成交与设置持久化，无外部请求');
  await p.close();
}

(async () => {
  const browser = await chromium.launch({ executablePath, headless: true, chromiumSandbox: true });
  try {
    await run(browser);
    console.log('PASS', n, 'trade marker suites');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e, errors);
  process.exitCode = 1;
});
