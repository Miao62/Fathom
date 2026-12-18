'use strict';
const { chromium } = require('playwright-core');
const path = require('node:path'),
  url = require('node:url'),
  assert = require('node:assert/strict');
const db = require('./fixtures.cjs').market,
  hours = require('./fixtures.cjs').hours;
const F = require('../src/feed'),
  I = require('../src/indicators'),
  E = require('../src/engine'),
  R = require('../src/rules');
const file = url.pathToFileURL(require('./fixtures.cjs').page).href;
const errors = [],
  requests = [];
let p,
  b,
  number = 0;
const first = (s) => p.locator(s).first();
const click = (s) => first(s).click(),
  fill = (s, v) => first(s).fill(String(v)),
  pick = (s, v) => first(s).selectOption(v);
const text = (s) => first(s).textContent(),
  value = (s) => first(s).inputValue();
const known = () => p.evaluate(() => JSON.parse(localStorage.getItem('hengce.workspace.1')));
const ready = () => p.waitForFunction(() => window.hengceReady === true);
const check = (msg) => console.log('OK', ++number, msg);
const generated = () => text('#composeCode');
const settle = () =>
  p.waitForFunction(
    () =>
      !document.querySelector('#composeStats').hasAttribute('aria-busy') &&
      !!document.querySelector('[data-metric="total"]'),
  );
const price = (n) => '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const percent = (n) =>
  (n > 0 ? '+' : '') +
  (n * 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) +
  '%';
async function compare(code, submit = '#composeRun') {
  await settle();
  assert.equal(await generated(), code);
  const state = await known(),
    cfg = state.settings;
  const market = I.loadMarket(cfg.frequency === 'hour' ? F.hourView(db, hours, cfg.symbol) : db, cfg.symbol);
  const stats = E.simulate(market, cfg, R.compile(code)[0]).stats;
  assert.equal(await text('[data-metric=total]'), percent(stats.total));
  assert.equal(await text('[data-metric=end]'), price(stats.end));
  assert.equal(await text('[data-metric=dd]'), percent(stats.maxDD));
  assert.equal(await text('[data-metric=fills]'), stats.fills.toLocaleString('en-US'));
  if (!submit) return;
  if (submit === 'key') await p.keyboard.press('Control+Enter');
  else await click(submit);
  await first('#composer').waitFor({ state: 'hidden' });
  assert.equal(await text('.perfMoney b'), price(stats.end));
  assert.equal(await text('.perfTotal b'), percent(stats.total));
  assert.equal(await text('.perfDD b'), percent(stats.maxDD));
  const after = await known();
  const id = after.selected.slice(0, -2);
  assert.equal(after.groups.find((g) => g.id === id).code, code);
}
async function openCustom() {
  await click('#strategyMenu');
  await click('#composeStrategy');
  await click('[data-example=blank]');
  assert.equal(await generated(), '买入: TRUE\n卖出: FALSE');
}
async function shot(name) {
  if (process.env.QL_SCREENSHOTS) {
    await p.screenshot({ path: path.join(process.env.QL_SCREENSHOTS, 'ux-' + name + '.png') });
  }
}
async function discard() {
  await click('#composeCancel');
  await click('[data-do=discardConditions]');
}
async function trialVisible(index) {
  const measured = await first('[data-trial][aria-pressed="true"]').evaluate((el) => {
    const list = el.parentElement;
    const bounds = el.getBoundingClientRect();
    return [
      Number(el.dataset.trial),
      bounds.top >= list.firstElementChild.getBoundingClientRect().bottom - 1,
      bounds.bottom <= list.getBoundingClientRect().bottom + 1,
    ];
  });
  assert.deepEqual(measured, [index, true, true], '当前参数组应在试算列表内完整可见');
}
async function geometry(w, h) {
  await p.setViewportSize({ width: w, height: h });
  await p.waitForTimeout(60);
  const bad = await p.evaluate(() => {
    const issues = [];
    for (const selector of [
      'body',
      '#composer[open]',
      '#composeFields',
      '#composePreview',
      '#operandPicker[open]',
      '#operandTabs',
      '#operandResults',
      '.rowCore',
      '.vPart',
      '.blockActions',
      '#composeRows',
      '.composeBody',
      '#composePresets',
      '.dialogHeader',
      '#composer .dialogFoot',
      '.vTotal',
      '#performance',
      '#setup',
      '.chartTitle',
      '.topbar',
    ]) {
      for (const el of document.querySelectorAll(selector)) {
        if (el.clientWidth && el.scrollWidth > el.clientWidth + 2)
          issues.push([selector, el.scrollWidth, el.clientWidth]);
      }
    }
    const save = document.querySelector('#composeRun').getBoundingClientRect();
    if (save.bottom > innerHeight || save.top < 0) issues.push(['submit', save.bottom, innerHeight]);
    for (const parent of [
      '.rowCore',
      '.topbar',
      '#setup',
      '.vStatsGrid',
      '#performance',
      '.vPresetLine',
      '.dates',
      '.runControls',
      '.blockHeading',
    ]) {
      for (const group of document.querySelectorAll(parent)) {
        const boxes = [...group.children]
          .map((el) => el.getBoundingClientRect())
          .filter((r) => r.width && r.height);
        for (let i = 0; i < boxes.length; i++)
          for (let j = 0; j < i; j++) {
            const a = boxes[i],
              b = boxes[j];
            if (
              Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 &&
              Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2
            )
              issues.push(['overlap', parent, j, i]);
          }
      }
    }
    return issues;
  });
  assert.deepEqual(bad, [], w + ' × ' + h + ' ' + JSON.stringify(bad));
}
async function main() {
  const exe =
    process.env.QL_BROWSER ||
    (process.env.QL_EDGE
      ? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
      : 'C:/Program Files/Google/Chrome/Application/chrome.exe');
  b = await chromium.launch({ headless: true, chromiumSandbox: true, executablePath: exe });
  p = await b.newPage({
    viewport: { width: 1440, height: 940 },
    locale: 'zh-CN',
    offline: true,
    deviceScaleFactor: 1,
  });
  p.setDefaultTimeout(4800);
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  p.on('request', (r) => {
    if (/^https?:/.test(r.url())) requests.push(r.url());
  });
  await p.goto(file);
  await ready();
  assert.equal(await first('html').getAttribute('data-theme'), 'dark');
  const original = await known();
  assert.equal(await p.locator('#quoteTape [data-symbol]').count(), 3);
  assert.equal(await p.locator('#strats svg.miniTrace').count(), 4);
  const candlePixels = () =>
    p.evaluate(() => {
      const el = document.getElementById('plot'),
        data = el.getContext('2d').getImageData(0, 0, el.width, el.height).data;
      const pixels = [0, 0, 0, 0];
      for (let k = 0; k < data.length; k += 4) {
        const value = (data[k] << 16) | (data[k + 1] << 8) | data[k + 2];
        const i = [0x52ba9c, 0xd9635d, 0x0e6f60, 0xc44943].indexOf(value);
        if (i >= 0 && data[k + 3] === 255) pixels[i]++;
      }
      return pixels;
    });
  assert((await candlePixels()).slice(0, 2).every((x) => x > 30));
  await click('#theme');
  assert((await candlePixels()).slice(2).every((x) => x > 30));
  await p.reload();
  await ready();
  assert.equal(await first('html').getAttribute('data-theme'), 'light');
  assert.deepEqual(await known(), original);
  await click('#strategyMenu');
  await click('#composeStrategy');
  await settle();
  await shot('light');
  await click('#composeClose');
  await click('#theme');
  check('深色默认、浅色记忆、两套实体 K 线像素和原工作台兼容');
  await click('#chosenRule [data-do=copyConditions]');
  assert(await first('#composeSync').isChecked());
  await fill('[data-value="buy.0.right.1"]', 100);
  assert.equal(await value('[data-value="sell.0.right.1"]'), '100');
  await click('#composeUndo');
  assert.equal(await value('[data-value="sell.0.right.1"]'), '200');
  await click('#composeRedo');
  await compare('买入: CLOSE > MA(100)\n卖出: CLOSE < MA(100)');
  assert.deepEqual((await known()).groups.slice(0, 3), original.groups);
  assert.equal((await known()).groups.length, 4);
  check('旧参数组独立复制、同步周期、撤销与重做、预览精确匹配');
  await click('.strat.focus [data-edit]');
  await fill('[data-value="buy.0.right.1"]', '0');
  assert(await first('#composeRun').isDisabled());
  assert.match(await text('#composeAlert'), /买入条件 1.*整数/);
  await fill('[data-value="buy.0.right.1"]', '1) 或 TRUE');
  assert(await first('#composeRun').isDisabled());
  await p.keyboard.press('Control+Enter');
  assert(await first('#composer').isVisible());
  await fill('[data-value="buy.0.right.1"]', '125');
  await fill('#composeName', '独立副本');
  await compare('买入: CLOSE > MA(125)\n卖出: CLOSE < MA(100)', '#composeCopy');
  assert.equal((await known()).groups.length, 5);
  check('非法输入定位、禁止运行与手动调整单侧参数、另存对比');
  await openCustom();
  await click('[data-insert=buy]');
  await fill('#operandSearch', 'vix');
  await p.keyboard.press('Enter');
  await fill('[data-value="buy.0.right.0"]', '28.5');
  await click('[data-insert=buy]');
  await click('[data-kind=动量]');
  await click('[data-operand=RSI]');
  await fill('[data-value="buy.1.left.1"]', 12);
  await fill('[data-value="buy.1.right.0"]', 42);
  await click('[data-combine="buy.OR"]');
  await click('[data-combine="buy.AND"]');
  await click('[data-insert=sell]');
  await click('[data-operand=VIX]');
  await pick('[data-compare="sell.0"]', '<=');
  await fill('[data-value="sell.0.right.0"]', 19);
  await click('[data-protection=loss]');
  await fill('[data-value="sell.1.right.0"]', 7.5);
  await click('[data-protection=loss]');
  assert.equal(await p.locator('.composeBlock.sell .conditionRow').count(), 2);
  await click('[data-protection=profit]');
  await click('[data-protection=bars]');
  await fill('[data-value="sell.3.right.0"]', '0.5');
  assert.match(await text('#composeAlert'), /正整数/);
  await click('[data-drop="sell.3"]');
  await click('[data-combine="sell.AND"]');
  await settle();
  assert.match(await text('.vCaution'), /止损单独/);
  await click('[data-combine="sell.OR"]');
  await fill('#composeName', '恐慌回调 <测试&>');
  const custom = '买入: VIX > 28.5 且 RSI(12) < 42\n卖出: VIX <= 19 或 PNL <= -7.5% 或 PNL >= 20%';
  await compare(custom, 'key');
  assert.match(await text('.strat.focus'), /<测试&>/);
  await p.reload();
  await ready();
  assert.equal((await known()).groups.at(-1).code, custom);
  await click('.strat.focus [data-edit]');
  assert.equal(await value('[data-value="sell.1.right.0"]'), '7.5');
  assert.equal(await value('[data-risk="sell.1"]'), 'loss');
  await pick('[data-risk="sell.1"]', 'trail');
  await fill('[data-value="sell.1.right.0"]', '-1');
  assert(await first('#composeRun').isDisabled());
  await fill('[data-value="sell.1.right.0"]', '8.5');
  await compare(custom.replace('PNL <= -7.5%', 'TRAIL <= -8.5%'));
  check('空白创建、中文与英文检索、AND/OR、止损止盈与跟踪回撤、重开保存');
  const before = await known();
  await click('.strat.focus [data-edit]');
  await click('[data-regular="sell.1"]');
  assert.equal(await value('[data-value="sell.1.right.0"]'), '-8.5');
  await click('[data-example=macd]');
  await settle();
  await shot('macd');
  await click('[data-example=trend]');
  await settle();
  await shot('trend');
  await p.keyboard.press('Escape');
  assert(await first('#modal').isVisible());
  await click('#modalFoot [data-do=closeModal]');
  assert(await first('#composer').isVisible());
  await discard();
  assert.deepEqual(await known(), before);
  await click('.strat.focus [data-edit]');
  await click('#composeRemove');
  await click('[data-do=confirmDelete]');
  assert.equal((await known()).groups.length, before.groups.length - 1);
  check('展开负阈值、二次确认放弃、删除副本与重新选择');
  await click('[data-quote=BTC]');
  await click('[data-period=hour]');
  await openCustom();
  await click('[data-insert=buy]');
  await click('[data-operand=CLOSE]');
  await pick('[data-compare="buy.0"]', 'CROSSUP');
  await click('[data-pick-operand="buy.0.right"]');
  await fill('#operandSearch', '指数均线');
  await p.keyboard.press('ArrowDown');
  await p.keyboard.press('Enter');
  await click('[data-tune="buy.0"]');
  await pick('[data-when="buy.0"]', 'ANY');
  await fill('[data-value="buy.0.when.0"]', '4');
  await pick('[data-source="buy.0.right.0"]', 'HIGH');
  await click('[data-insert=sell]');
  await click('[data-kind=持仓]');
  await click('[data-operand=BARS]');
  await fill('[data-value="sell.0.right.0"]', '10');
  await click('[data-insert=sell]');
  await click('[data-operand=RET]');
  await fill('[data-value="sell.1.right.0"]', '3');
  await click('[data-combine="sell.OR"]');
  await compare('买入: ANY(CROSSUP(CLOSE, EMA(HIGH, 20)), 4)\n卖出: BARS >= 10 或 RET > 3%');
  await click('.perfTrades');
  assert(
    await first('[data-tab=trades]')
      .getAttribute('class')
      .then((x) => x.includes('active')),
  );
  check('小时级 BTC、自定义数据来源、满足窗口、交叉、百分数和交易快捷入口');
  await click('#strategyMenu');
  await click('#composeStrategy');
  await click('[data-example=vix]');
  await fill('[data-value="buy.0.right.0"]', '999999');
  await settle();
  assert.match(await text('#composeStats'), /没有成交/);
  await fill('[data-value="buy.0.right.0"]', '32');
  await click('#composeFormula');
  assert.equal(await value('#ruleCode'), '买入: VIX > 32\n卖出: VIX < 18');
  await click('#asConditions');
  await compare('买入: VIX > 32\n卖出: VIX < 18');
  await click('#strategyMenu');
  await click('#create');
  const multi = '周期 = [30,60]\n买入: CLOSE > MA(周期)\n卖出: CLOSE < MA(周期)';
  await fill('#ruleCode', multi);
  await click('#asConditions');
  assert.match(await text('#modalBody'), /自定义变量/);
  await click('#modalFoot [data-do=closeModal]');
  assert.equal(await value('#ruleCode'), multi);
  await click('#saveRule');
  await click('.strat.focus [data-edit]');
  assert.equal(await value('#ruleCode'), multi);
  await p.keyboard.press('Escape');
  await click('#chosenRule [data-do=copyConditions]');
  await compare('买入: CLOSE > MA(30)\n卖出: CLOSE < MA(30)', false);
  await click('#composeClose');
  check('零成交提示、公式与条件互转、多参数保留完整定义和单组独立副本');

  await click('[data-period=day]');
  await click('[data-quote=QQQ]');
  await click('#strategyMenu');
  await click('#composeStrategy');
  const sizes = [
    [1920, 1080],
    [1440, 940],
    [1366, 768],
    [1280, 720],
    [1151, 710],
    [1100, 695],
    [1040, 610],
    [1001, 605],
    [968, 730],
    [901, 670],
    [840, 585],
    [810, 550],
    [780, 580],
    [768, 820],
    [690, 844],
    [550, 812],
    [480, 812],
    [390, 844],
    [360, 740],
    [320, 710],
  ];
  for (const preset of ['trend', 'macd']) {
    await click('[data-example=' + preset + ']');
    await settle();
    for (const [w, h] of sizes) await geometry(w, h);
  }
  await click('[data-pick-operand="buy.0.left"]');
  await geometry(360, 740);
  await p.keyboard.press('Escape');
  await geometry(1440, 940);
  await discard();

  await click('#strategyMenu');
  await click('#composeStrategy');
  await click('#compareParams');
  await click('[data-sweep-add="100"]');
  await click('[data-sweep-add="150"]');
  await fill('#sweepEntry', '150.0');
  await click('#sweepAdd');
  assert.match(await text('#sweepError'), /重复/);
  await fill('#sweepEntry', '50，75');
  await p.keyboard.press('Enter');
  await settle();
  assert.equal(await p.locator('[data-trial]').count(), 5);
  assert.equal(
    await generated(),
    '对比周期 = [200, 100, 150, 50, 75]\n买入: CLOSE > MA(对比周期)\n卖出: CLOSE < MA(对比周期)',
  );
  const axesConfig = (await known()).settings;
  const demo = I.loadMarket(db, 'QQQ');
  const periods = [200, 100, 150, 50, 75];
  for (const [i, n] of periods.entries()) {
    const result = E.simulate(
      demo,
      axesConfig,
      R.compile(`买入: CLOSE > MA(${n})\n卖出: CLOSE < MA(${n})`)[0],
    ).stats;
    const row = `[data-trial="${i}"]`;
    assert((await text(row)).includes(percent(result.total)));
    await click(row);
    assert.equal(await text('[data-metric=total]'), percent(result.total));
    assert.equal(await text('[data-metric=end]'), price(result.end));
    assert.equal(await text('[data-metric=dd]'), percent(result.maxDD));
  }
  await click('[data-trial="1"]');
  await shot('compare');
  const shown = await text('[data-metric=end]');
  await click('#composeRun');
  assert.equal(await text('.perfMoney b'), shown);
  assert((await known()).selected.endsWith('.1'));
  await click('[data-tab=matrix]');
  assert.equal(await p.locator('.matrixCell').count(), 5);
  await p.reload();
  await ready();
  await click('.strat.focus [data-edit]');
  await settle();
  assert.equal(await text('[data-metric=end]'), shown);
  assert.equal(await first('[data-trial="1"]').getAttribute('aria-pressed'), 'true');
  await click('[data-sweep-drop="3"]');
  await settle();
  assert.equal(await p.locator('[data-trial]').count(), 4);
  await click('#composeUndo');
  await settle();
  assert.equal(await p.locator('[data-trial]').count(), 5);
  await click('#composeClose');
  check('五组点选参数逐一与独立回测核对、预览切换、矩阵、重开和撤销');
  await click('#strategyMenu');
  await click('#composeStrategy');
  await click('[data-example=trend]');
  await click('#compareParams');
  await pick('#sweepAxis', 'sell.1.right.0');
  await fill('#sweepEntry', '4,6,10,12,14,15,18,20,25,30,35');
  await click('#sweepAdd');
  await settle();
  assert.match(await generated(), /对比阈值 = \[-8%, -4%, -6%, -10%/);
  assert.equal(await p.locator('[data-trial]').count(), 12);
  assert(await first('#sweepEntry').isDisabled());
  await trialVisible(0);
  await click('[data-trial="11"]');
  await trialVisible(11);
  await p.keyboard.press('ArrowUp');
  await trialVisible(10);
  await p.keyboard.press('Home');
  await trialVisible(0);
  await p.keyboard.press('ArrowDown');
  await trialVisible(1);
  await p.keyboard.press('End');
  await trialVisible(11);
  await geometry(840, 585);
  await geometry(390, 844);
  await geometry(1440, 940);
  await click('#composeRun');
  assert.match(await text('#composeAlert'), /20/);
  await click('#sweepOff');
  await click('#compareParams');
  await pick('#sweepAxis', 'sell.1.right.0');
  await fill('#sweepEntry', '6,10');
  await click('#composeRun'); // Pending typed values are included when running directly.
  assert.match((await known()).groups.at(-1).code, /对比阈值 = \[-8%, -6%, -10%\]/);
  await click('.strat.focus [data-edit]');
  await settle();
  assert.equal(await p.locator('[data-trial]').count(), 3);
  await click('#composeFormula');
  assert.match(await value('#ruleCode'), /PNL <= 对比阈值/);
  await click('#asConditions');
  await settle();
  assert.equal(await value('#sweepAxis'), 'sell.1.right.0');
  await discard();
  check('止损幅度正负号、12 组上限、总数超限保护、直接提交输入和公式切换');
  await click('#strategyMenu');
  await click('#create');
  const mixed = '对比阈值 = [20%, 0%, -5%]\n买入: CLOSE > MA(200)\n卖出: PNL >= 对比阈值';
  await fill('#ruleCode', mixed);
  await click('#asConditions');
  assert.equal(await generated(), mixed);
  await settle();
  assert.equal(await p.locator('[data-trial]').count(), 3);
  assert.equal(await p.locator('[data-risk]').count(), 0);
  await discard();
  check('同时含正值、零和负值的持仓收益条件重开后保留原始含义');
  assert.deepEqual(errors, []);
  assert.deepEqual(requests, []);
  check('20 种尺寸下两套复杂策略、主面板和搜索面板无横向溢出或控件重叠');
  console.log('PASS', number, '组，未产生网络请求或脚本异常');
}
main()
  .catch(async (e) => {
    console.error(e, errors);
    if (p) await shot('fail');
    process.exitCode = 1;
  })
  .finally(async () => {
    if (b) await b.close();
  });
