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
const percent = (v) => (v > 0 ? '+' : '') + num(v * 100) + '%';
const ohlc = (r) =>
  [r[0][1], Math.max(...r.map((b) => b[2])), Math.min(...r.map((b) => b[3])), r.at(-1)[4]].map((v) => num(v));
async function run(browser) {
  const p = await browser.newPage({ viewport: { width: 1440, height: 940 }, locale: 'zh-CN', offline: true });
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
    await p.screenshot({ path: path.join(out, `home-${key}.png`) });
  };
  const resize = async (width, height) => {
    await p.setViewportSize({ width, height });
    await frame();
  };
  const plot = el('#plot');
  const pop = async (button, panel) => {
    await click(button);
    const opened = el(panel + ':popover-open');
    await opened.waitFor({ state: 'visible' });
    await frame();
    assert.equal(await el(button).getAttribute('aria-expanded'), 'true');
    const fits = await opened.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return (
        r.left >= 0 &&
        r.top >= 0 &&
        r.right <= innerWidth &&
        r.bottom <= innerHeight &&
        el.scrollWidth <= el.clientWidth + 2
      );
    });
    assert(fits, panel + ' outside window');
  };
  const esc = async () => {
    await p.keyboard.press('Escape');
    await frame();
    assert.equal(await p.locator(':popover-open').count(), 0);
  };
  // The right price axis grows by 17px for five-digit quotes.
  const rightAxis = db.assets.BTC.at(-1)[4] >= 10000 ? 87 : 70;
  const point = async (k) => {
    const r = await plot.boundingBox(),
      count = Number(await plot.getAttribute('data-count'));
    const px = r.x + 9 + ((Math.round(r.width) - 9 - rightAxis) * (k + 0.5)) / count;
    await p.mouse.move(px, r.y + r.height * 0.46);
    await frame();
  };
  await p.goto(file);
  await p.waitForFunction(() => window.hengceReady);
  const initial = await state();
  const label = async () => (await read('#chartHeading')).replace(/\s+/g, ' ');
  const geoms = [];
  for (const [w, h] of [
    [1920, 1080],
    [1493, 965],
    [1440, 942],
    [1440, 940],
    [1366, 768],
    [1280, 720],
    [1100, 700],
    [1024, 620],
    [840, 585],
    [810, 550],
  ]) {
    await resize(w, h);
    const report = await p.evaluate(() => {
      const q = (s) => document.querySelector(s),
        rect = (s) => q(s).getBoundingClientRect();
      const overflow = [
        'body',
        '.topbar',
        '#quoteTape',
        '#performance',
        '.summaryBar',
        '.chartTitle',
        '#strats',
        '#chartCard',
        '.chartFoot',
        '.rail',
      ].filter((s) => {
        const e = q(s);
        return e.clientWidth < e.scrollWidth - 2 || (s !== 'body' && e.scrollHeight > e.clientHeight + 2);
      });
      const row = ['#chartTabs', '#periodButtons', '#indicatorButton', '#markToggle', '[data-do=expand]'];
      const mids = row.map((s) => (rect(s).top + rect(s).bottom) / 2);
      // Excludes the date axis, top inset, navigator, shell and toolbar.
      const height = Math.min(rect('#plot').bottom - 25, innerHeight) - rect('#plot').top - 10;
      return {
        overflow,
        height,
        aligned: Math.max(...mids) - Math.min(...mids) < 2,
        bottom: rect('#chartCard').bottom,
        tape: rect('#quoteTape').height,
        overlapped: rect('#quoteTape').right > rect('#sourceStatus').left + 1,
        layers:
          rect('.topbar').bottom <= rect('.summaryBar').top &&
          rect('.summaryBar').bottom <= rect('.chartTitle').top &&
          Math.abs(rect('.chartTitle').bottom - rect('#plot').top) < 1 &&
          rect('#chartHeading').top >= rect('#plot').top,
      };
    });
    assert.deepEqual(report.overflow, [], `${w}×${h} ${JSON.stringify(report)}`);
    assert(
      report.layers &&
        report.aligned &&
        !report.overlapped &&
        report.tape <= 32 &&
        report.bottom <= h + 1 &&
        report.height / h >= 0.6,
      `${w}×${h} ${JSON.stringify(report)}`,
    );
    geoms.push(`${w}×${h} ${report.height.toFixed(0)}px ${((100 * report.height) / h).toFixed(1)}%`);
  }
  check('三行布局与实际绘图区占比 · ' + geoms.join(' / '));

  await resize(1440, 940);
  assert.equal(await p.locator('#chartStrategy,.labLinks,#quoteTape svg').count(), 0);
  assert.equal(await p.locator('.btn.primary:visible').count(), 1);
  assert.equal(await p.locator('[data-bars]:visible,#colorToggle:visible').count(), 0);
  assert.match(await el('[data-quote=BTC]').getAttribute('title'), /最新报价[\s\S]+UTC/);
  await pop('#sourceStatus', '#marketPanel');
  assert.equal(await p.locator('.quoteTimes>div').count(), 4);
  assert.equal(await el('#refreshMarket').isVisible(), false);
  assert.match(await read('#marketSummary'), /离线快照/);
  await click('#marketPanel [data-do=data]');
  await el('#modal[open]').waitFor();
  await click('#modal [data-do=closeModal]');
  await pop('#configButton', '#setup');
  await el('#capital').fill('0');
  await click('#setup button[type=submit]');
  assert(await el('#setup:popover-open').isVisible());
  assert(await el('#configNote.invalid').isVisible());
  assert.deepEqual(await state(), initial);
  await esc();
  await click('[data-do=undo]');
  assert.equal(await el('#capital').inputValue(), String(initial.settings.capital));
  await pop('#strategyMenu', '#newStrategy');
  assert.equal(await p.locator('#newStrategy button:visible').count(), 3);
  await el('#composeStrategy').focus();
  await p.keyboard.press('ArrowDown');
  assert(await el('#create').evaluate((e) => e === document.activeElement));
  await esc();
  await pop('#indicatorButton', '#indicatorPanel');
  await click('[data-do=zoomIn]');
  await frame();
  assert(Number(await plot.getAttribute('data-count')) < 60);
  await click('[data-do=zoomOut]');
  await esc();
  await click('[data-do=expand]');
  await pop('#indicatorButton', '#indicatorPanel');
  await esc();
  assert(await el('#chartCard.large').isVisible());
  await esc();
  assert.equal(await p.locator('#chartCard.large').count(), 0);
  check('行情来源、参数撤销、键盘菜单、图表设置与大图分层退出');
  await click('[data-symbol=BTC]');
  await click('[data-do=fit]');
  await frame();
  const start = await state();
  const m = I.loadMarket(db, 'BTC');
  const base = E.simulate(m, start.settings);
  const rule = R.compile(start.groups.find((g) => g.id === 'g1').code)[0];
  const run = E.simulate(m, start.settings, rule);
  const N = run.window.n,
    size = 1053,
    first = N - size;
  assert(first > 0);
  const nav = await el('#navPlot').boundingBox();
  const x = nav.x + 6,
    y = nav.y + nav.height / 2;
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(x + ((Math.round(nav.width) - 12) * first) / N, y, { steps: 5 });
  await p.mouse.up();
  await idle();
  assert.match(await read('#visibleRange'), /1,053 根日 K/);
  assert.equal(await plot.getAttribute('data-count'), '151');
  assert.equal(await plot.getAttribute('data-stride'), '7');
  assert.equal(await read('#periodButtons .active'), '日K（×7 合成）');
  assert.equal(await read('.perfTotal b'), percent(run.stats.total));
  assert.equal(await read('.perfDD b'), percent(run.stats.maxDD));
  const standby = await label();
  assert.match(standby, /日收盘/);
  assert.equal(await p.locator('.priceLine .priceValue').count(), 1);
  assert(!standby.includes('成交量'));
  assert(
    standby.includes(num(m.bars.at(-1)[4])) &&
      standby.includes(percent(m.bars.at(-1)[4] / m.bars.at(-2)[4] - 1)),
  );
  await image('btc-1053');
  await resize(1280, 720);
  assert.equal(await label(), standby);
  await resize(1440, 940);
  await point(150);
  const block = await label();
  assert(block.includes(m.bars.at(-3)[0]) && block.includes(m.bars.at(-1)[0]) && block.includes('3 根合成'), block);
  assert.match(block, /成交量/);
  assert.deepEqual(await p.locator('.priceLine .priceValue b').allInnerTexts(), ohlc(m.bars.slice(-3)));
  assert(block.includes(percent(m.bars.at(-1)[4] / m.bars.at(-4)[4] - 1)));
  await idle();
  assert.equal(await label(), standby);
  assert.equal(await el('#chartHint').isVisible(), false);
  await point(150);
  assert.equal(await el('#chartHint').isVisible(), false);
  await image('last');
  // The date tag meets the right edge of the axis on the last bar. If
  // it falls short the final year/month tick will poke out from under it.
  const covered = await plot.evaluate((canvas, axis) => {
    const { width, height } = canvas;
    const ctx = canvas.getContext('2d');
    const pixels = ctx.getImageData(width - axis - 9, height - 15, 7, 8).data;
    return pixels.every((v, i) => i % 4 !== 3 || v === 255);
  }, rightAxis);
  assert(covered, '日期浮标没有完整覆盖末端刻度');
  check('拖动导航条复现 BTC 1,053 根日线、7 根合成和末组 3 根，缩放不改变日收盘');

  // Independently recompute every trade in the densest visible group.
  const buckets = new Map();
  for (const t of run.trades.filter((t) => t.idx >= first)) {
    const k = Math.floor((t.idx - first) / 7);
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k).push(t);
  }
  const [k, trades] = [...buckets].sort((a, b) => b[1].length - a[1].length)[0];
  assert(trades.length >= 3);
  await point(k);
  const tooltip = await read('#tip');
  const details = await p.locator('#tip .fillInfo').allInnerTexts();
  assert.equal(details.length, trades.length);
  for (const [i, t] of trades.entries()) {
    assert(details[i].includes(t.date) && details[i].includes('$' + num(t.price)), details[i]);
    const symbol = await p.locator('#tip .fillInfo .dot').nth(i).innerText();
    assert.equal(symbol, t.side === 'sell' ? 'S' : 'B');
    if (t.side === 'sell') {
      assert(
        details[i].includes('本轮盈亏') &&
          details[i].includes(num(Math.abs(t.profit))) &&
          details[i].includes(percent(t.rate)),
        tooltip,
      );
    }
  }
  await image('fills');
  await idle();
  const painted = () =>
    plot.evaluate((c, axis) => {
      const ctx = c.getContext('2d');
      const data = ctx.getImageData(9, 10, c.width - 9 - axis, Math.floor(c.height * 0.6)).data;
      let shade = 0,
        solid = 0;
      for (let j = 3; j < data.length; j += 4) {
        if (data[j] === 18) shade++;
        if (data[j] === 255) solid++;
      }
      return { shade, solid };
    }, rightAxis);
  const on = await painted();
  assert(on.shade < 500 && on.solid > 2000, JSON.stringify(on));
  await click('#markToggle');
  await frame();
  const off = await painted();
  assert(off.shade < 500 && off.solid > 2000 && off.solid + 1000 < on.solid, JSON.stringify({ on, off }));
  await point(k);
  assert.equal(await p.locator('#tip .fillInfo').count(), 0);
  await click('#markToggle');
  await idle();
  assert.deepEqual(await painted(), on);
  check('无持仓底色、合成 K 内多次成交、价格、盈亏、标记开关与实心柱');
  const bars = await p.locator('.benchTrack').evaluateAll((list) =>
    list.map((track) => {
      const frame = track.getBoundingClientRect(),
        bar = track.firstElementChild.getBoundingClientRect();
      return [bar.left, bar.right, bar.width, frame.width];
    }),
  );
  assert(run.stats.total > 0 && base.stats.total < 0);
  assert(Math.abs(bars[0][0] - bars[1][1]) < 0.2);
  assert(Math.abs(bars[0][2] / bars[1][2] + run.stats.total / base.stats.total) < 0.25);
  await click('[data-risk-point=hold]');
  assert.equal((await state()).selected, 'hold');
  assert.equal(await read('.perfTotal b'), percent(base.stats.total));
  await el('[data-risk-point="g1.0"]').focus();
  await p.keyboard.press('Enter');
  assert.equal((await state()).selected, 'g1.0');
  assert.equal(await plot.getAttribute('data-stride'), '7');
  assert.equal(await el('#riskPlot [aria-pressed=true]').evaluate((b) => document.activeElement === b), true);
  assert((await read('#riskReadout')).includes(percent(run.stats.maxDD)));
  await image('risk');
  await click('#theme');
  await idle();
  await image('btc-light');
  await click('#theme');
  await idle();
  const checks = await p.evaluate(() => {
    const tests = [
      [0, 0],
      [0.5, 0.5],
      [-1, 0],
      [0, -1],
      [0, 0.35],
      [-0.46, -0.72],
      [0.09, -0.3],
      [-0.09, 0.3],
    ];
    const chartOk = tests.every(([s, b]) => {
      const { zero, selected, baseline } = QLView.comparison(s, b);
      const aligned = (d, v) =>
        d.width >= 0 &&
        d.left >= 0 &&
        d.left + d.width <= 100.00000001 &&
        Math.abs((v < 0 ? d.left + d.width : d.left) - zero) < 1e-6 &&
        (v !== 0 || d.width === 0);
      return aligned(selected, s) && aligned(baseline, b);
    });
    const samples = [
      { total: 0.3, maxDD: -0.1 },
      { total: -0.1, maxDD: -0.5 },
      { total: 0, maxDD: 0 },
    ];
    const { point, zero } = QLView.riskScale(samples);
    const [a, b, c] = samples.map(point);
    const flat = QLView.riskScale([samples[2]]).point(samples[2]);
    return [chartOk, a.x > b.x, a.y < b.y, c.x === 100, c.y === zero, flat.x === 100 && flat.y === 100];
  });
  assert(checks.every(Boolean));
  check('对比条同一零线、无回撤、扁平样本、散点鼠标和键盘选择、主题切换');
  for (const view of ['return', 'draw', 'price']) {
    await click('[data-view=' + view + ']');
    await frame();
    assert.equal(await plot.getAttribute('data-kind'), view);
    assert(
      await plot.evaluate(
        (c) =>
          c.clientHeight >= 420 &&
          c.clientWidth >= 900 &&
          c
            .getContext('2d')
            .getImageData(0, 0, c.width, c.height)
            .data.some((v, i) => i % 4 === 3 && v === 255),
      ),
    );
    if (view !== 'price') await image(view);
  }
  await click('[data-do=latest]');
  await frame();
  assert.equal(await plot.getAttribute('data-stride'), '1');
  assert(!/合成/.test(await read('#periodButtons')));
  assert.equal(await read('.perfTotal b'), percent(run.stats.total));
  check('收益、回撤、K 线切换后画布可见，恢复原始周期，图表缩放不改变统计');
  for (const [w, h] of [
    [1280, 720],
    [840, 585],
    [390, 844],
    [320, 710],
  ]) {
    await resize(w, h);
    for (const [anchor, panel] of [
      ['#sourceStatus', '#marketPanel'],
      ['#configButton', '#setup'],
      ['#strategyMenu', '#newStrategy'],
      ['#indicatorButton', '#indicatorPanel'],
    ]) {
      await pop(anchor, panel);
      await esc();
    }
  }
  await resize(1440, 940);
  await p.evaluate(() => window.scrollTo(0, 0));
  await frame();
  check('桌面和窄屏共 16 个弹层位置、边界及退出方式');
  // Create identical rule outcomes through the editor, not a patched fixture.
  await click('#strategyMenu');
  await click('#create');
  await el('#ruleName').fill('重复参数比较');
  await el('#ruleCode').fill('周期 = [30, 40, 50]\n买入: CLOSE < -周期\n卖出: FALSE');
  await click('#saveRule');
  await frame();
  const stacked = el('.riskPoint.stacked');
  await stacked.waitFor({ state: 'visible' });
  assert.match(await stacked.getAttribute('aria-label'), /3 组重合/);
  const ids = new Set();
  for (let j = 0; j < 3; j++) {
    await stacked.click();
    ids.add((await state()).selected);
  }
  assert.equal(ids.size, 3);
  assert.equal(await read('.perfTotal b'), '0.00%');
  assert.deepEqual(errors, []);
  check('重合的策略原位轮换，保留各自参数，不发出网络请求');
  await p.close();
}

(async () => {
  const browser = await chromium.launch({ executablePath, headless: true, chromiumSandbox: true });
  try {
    await run(browser);
    console.log('PASS', n, 'workbench suites');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e, errors);
  process.exitCode = 1;
});
