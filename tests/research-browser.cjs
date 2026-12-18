'use strict';
const { chromium } = require('playwright-core');
const path = require('node:path'),
  fs = require('node:fs'),
  url = require('node:url'),
  assert = require('node:assert/strict');
const file = url.pathToFileURL(require('./fixtures.cjs').page).href;
const I = require('../src/indicators'),
  R = require('../src/rules'),
  A = require('../src/research'),
  E = require('../src/engine');
const db = require('./fixtures.cjs').market,
  dir = process.env.QL_SCREENSHOTS;
const errors = [],
  net = [],
  workers = [];
let p,
  b,
  passed = 0;
const ok = (msg) => console.log('OK', ++passed, msg);
const loc = (s) => p.locator(s).first(),
  click = (s) => loc(s).click(),
  fill = (s, v) => loc(s).fill(String(v));
const text = (s) => loc(s).innerText(),
  value = (s) => loc(s).inputValue();
const pick = (s, v) => loc(s).selectOption(String(v));
const shot = async (n) => {
  if (!dir) return;
  await p.waitForTimeout(90);
  await p.screenshot({ path: path.join(dir, 'lab-check-' + n + '.png') });
};
const status = (state) => p.waitForSelector(`#research[data-status=${state}]`, { timeout: 25000 });
const change = async () => p.waitForTimeout(300);
const mode = async (s) => click(`[data-lmode=${s}]`);
const run = async () => {
  await click('#labStart');
  await status('complete');
  assert.equal(await loc('#labError').isVisible(), false);
  return text('#labSummary');
};
const download = async () => {
  const [d] = await Promise.all([p.waitForEvent('download'), click('#lrCSV')]);
  const data = fs.readFileSync(await d.path(), 'utf8');
  assert.equal(data.charCodeAt(0), 65279);
  assert.match(d.suggestedFilename(), /^Fathom_.*\.csv$/);
  return data.slice(data.indexOf('\r\n', data.indexOf('实际工作线程')) + 2);
};
const open = () => click('[data-do=research]:visible');
async function main() {
  const exe =
    process.env.QL_BROWSER ||
    (process.env.QL_EDGE
      ? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
      : 'C:/Program Files/Google/Chrome/Application/chrome.exe');
  b = await chromium.launch({ headless: true, executablePath: exe, chromiumSandbox: true });
  p = await b.newPage({
    viewport: { width: 1440, height: 940 },
    locale: 'zh-CN',
    deviceScaleFactor: 1,
    offline: true,
    acceptDownloads: true,
  });
  p.setDefaultTimeout(5800);
  p.on('worker', (w) => workers.push(w.url()));
  p.on('pageerror', (e) => errors.push(e.stack || String(e)));
  p.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) errors.push(m.text());
  });
  p.on('request', (r) => {
    if (/^https?:/.test(r.url())) net.push(r.url());
  });
  await p.goto(file);
  await open();
  await shot('start');
  assert.equal(await value('#lrFrom0'), '20');
  assert.match(await text('#labSummary'), /29 组/);
  await click('#lrPreset');
  assert.equal(await value('#lrTo1'), '60');
  assert.match(await text('#labSummary'), /96 组/);
  await pick('#labThreads', 1);
  const perf = await run(),
    firstCSV = await download();
  assert.equal(workers.length, 1);
  assert.match(firstCSV, /训练名次/);
  const first = await text('#labResults tr[data-result]');
  const id = Number(await loc('[data-result]').getAttribute('data-result'));
  const firstResult = await text('#labResults');
  const cpu = await p.evaluate(() => QLPool.maximum);
  const wide = Math.min(cpu, 8);
  await pick('#labThreads', wide);
  assert.equal(await run(), perf);
  assert.equal(await text('#labResults'), firstResult);
  assert.equal(await download(), firstCSV);
  assert.equal(workers.length, wide);
  assert(workers.every((s) => s.startsWith('blob:')));
  const code = await value('#lrCode');
  const space = A.makeGrid(code, {
    周期: { type: 'range', start: 20, end: 240, step: 20 },
    阈值: { type: 'range', start: 25, end: 60, step: 5 },
  });
  const m = I.loadMarket(db, 'QQQ');
  const cfg = await p.evaluate(() => JSON.parse(localStorage.getItem('hengce.workspace.1')).settings);
  const w = E.range(m, cfg),
    windows = A.partitions(w, { holdout: 30 })[0];
  const plan = R.compile(A.formula(space, id))[0];
  const fmt = (x) => (x > 0 ? '+' : '') + (100 * x).toFixed(2) + '%';
  for (const [i, j] of [windows.train, windows.test]) {
    const full = E.simulate(m, { ...cfg, start: m.dates[i], end: m.dates[j] }, plan);
    assert(first.includes(fmt(full.stats.total)), first);
  }
  await shot('grid');
  ok('Web Worker 1 / ' + wide + ' 线程统计及 CSV、普通引擎训练与样本外逐段一致');
  await click('[data-rank=sharpe]');
  assert.equal(await value('#lrRank'), 'sharpe');
  await pick('#lrRank', 'maxDD');
  assert.match(await text('#labSummary'), /最大回撤/);
  await pick('#lrRank', 'total');
  await click('[data-lview=heat]');
  assert.equal(await p.locator('.lrTile').count(), 96);
  await shot('heat');
  await click('.lrTile:not([disabled])');
  await click('#lrDetail');
  const formula = await text('#modalBody .formula');
  assert.equal(R.compile(formula).length, 1);
  await click('[data-do=closeModal]');
  await click('#lrSimulate');
  assert.equal(await value('#lrReturnSource'), 'research:trial');
  await run();
  assert((await download()).includes(formula));
  assert.match(await text('#labResults'), /研究 · /);
  await mode('grid');
  await click('#lrRemember');
  await fill('#lrStep0', '0');
  await change();
  assert(await loc('#labStart').isDisabled());
  assert.match(await text('#labError'), /步长/);
  await click('#lrRecall');
  assert.equal(await value('#lrStep0'), '20');
  assert.equal(await loc('#labStart').isDisabled(), false);
  ok('切换排名指标、热图详情、非法步长、保存设置和回读');
  await mode('combo');
  await run();
  assert.match(await text('#labSummary'), /36 组/);
  await shot('combo');
  await fill('#lrCustombuy', 'ADX(14)>25');
  await change();
  assert.match(await text('#labSummary'), /60 组/);
  await run();
  await click('#lrDetail');
  R.compile(await text('#modalBody .formula'));
  await click('[data-do=closeModal]');
  assert.match(await download(), /买入组/);
  await mode('walk');
  await pick('#lrSearch', 'combo');
  await change();
  await pick('#lrExpand', 'grow');
  await change();
  await shot('walkset');
  await run();
  assert.equal(await p.locator('[data-fold]').count(), 4);
  await shot('walk');
  await click('[data-fold="1"]');
  await click('#lrDetail');
  assert.match(await text('#modalTitle'), /第 2 轮/);
  await click('[data-do=closeModal]');
  assert.match(await download(), /训练开始/);
  ok('自定义条件与库组合搜索、扩展窗口、逐轮复核和导出');
  await mode('mc');
  await fill('#lrSeed', '7531');
  await fill('#lrPaths', 13579);
  await pick('#labThreads', 1);
  await run();
  const MC = await download();
  await pick('#labThreads', wide);
  await run();
  await shot('mc');
  assert.equal(await download(), MC);
  assert.match(MC, /13579,/);
  await click('[data-lview=hist]');
  await shot('hist');
  await click('[data-lview=ddHist]');
  await click('[data-paths="100000"]');
  await run();
  assert.match(await text('#labStatus'), /100,000/);
  ok('蒙特卡洛不同线程 13,579 条路径逐值一致，10 万条模拟及分位图、双直方图可用');
  await further(wide, m, cfg, fmt);
}
async function further(wide, m, cfg, fmt) {
  await mode('grid');
  await pick('#lrSource', 'p.3');
  await change();
  await fill('#lrTo0', '210');
  await fill('#lrStep0', '3');
  await change();
  const n = 64 * 5 * 5 * 5;
  assert.match(await text('#labSummary'), /8,000 组/);
  await pick('#labThreads', 1);
  await click('#labStart');
  await status('running');
  await p.waitForFunction(() => Number(document.getElementById('research').dataset.done) > 10);
  await click('#labPause');
  await status('paused');
  const paused = Number(await loc('#research').getAttribute('data-done'));
  assert(paused > 0 && paused < n);
  assert(await loc('#lrCode').isDisabled());
  await shot('paused');
  await click('#labHide');
  assert.match(await text('#labBackground'), /已暂停/);
  await click('#labBackground');
  await p.waitForTimeout(150);
  assert.equal(Number(await loc('#research').getAttribute('data-done')), paused);
  await click('#labCheckpoint');
  await p.waitForFunction(() => document.querySelector('#labCheckpoint').textContent === '已保存');
  await click('#labPause');
  await status('complete');
  const seq = await download();
  assert.match(seq, /全部编号/);
  await p.reload();
  await open();
  await click('#lrLoadPoint');
  await click('#lrReadPoint');
  await status('paused');
  assert.equal(Number(await loc('#research').getAttribute('data-done')), paused);
  await pick('#labThreads', wide);
  assert.equal(await loc('#research').getAttribute('data-threads'), String(wide));
  await click('#labPause');
  await status('complete');
  assert.equal(await download(), seq);
  await click('#lrLoadPoint');
  await click('#lrForgetPoint');
  await click('#lrForgetYes');
  await p.waitForSelector('#lrLoadPoint', { state: 'hidden' });
  ok('8,000 组参数暂停、后台收起、保存快照、重载换线程继续和全量 CSV 一致');
  await click('#lrSync');
  await click('#lrPreset');
  await pick('#labThreads', wide);
  await pick('#lrHoldout', '0');
  await change();
  await run();
  const chosen = Number(await loc('[data-result]').getAttribute('data-result'));
  await click('#lrDetail');
  const actual = await text('#modalBody .formula');
  await click('[data-do=closeModal]');
  const expect = E.simulate(m, cfg, R.compile(actual)[0]).stats;
  assert((await text('#labChoice')).includes(fmt(expect.total)));
  await click('#lrApply');
  await p.waitForSelector('#research', { state: 'hidden' });
  assert.equal(await p.locator('#table tbody tr').count(), 5);
  assert((await text('#strats .strat.focus')).includes(fmt(expect.total)));
  assert(Number.isInteger(chosen));
  await open();
  await click('#labHide');
  await click('#strategyMenu');
  await click('#create');
  await fill('#ruleCode', '买入:CLOSE>MA200 且 RSI(14)<65\n卖出:CLOSE<MA200 或 PNL<=-10%');
  await click('[data-do=researchDraft]');
  await click('#lrExtract');
  assert.match(await value('#lrCode'), /P1 = 200/);
  await pick('#lrType0', 'range');
  await change();
  await fill('#lrFrom0', 150);
  await fill('#lrStep0', 25);
  await change();
  await run();
  await click('#lrApply');
  await p.waitForSelector('#research', { state: 'hidden' });
  assert.match(await value('#ruleCode'), /P1 = (150|175|200)/);
  await click('#saveRule');
  assert.equal(await p.locator('#table tbody tr').count(), 6);
  ok('全期复算金额一致、加入对比、提取数字与编辑器草稿回填');
  await click('[data-symbol=BTC]');
  await click('[data-period=hour]');
  await click('#configButton');
  await click('[data-years="0"]');
  await p.keyboard.press('Escape');
  await open();
  assert.match(await text('#labContext'), /BTC · 1 小时/);
  await pick('#lrSource', 'p.3');
  await change();
  await fill('#lrFrom0', 10);
  await fill('#lrTo0', 300);
  await fill('#lrStep0', 1);
  for (const [i, a, z, step] of [
    [1, 10, 40, 1],
    [2, 60, 90, 1],
    [3, '1%', '20%', '1%'],
  ]) {
    await fill('#lrFrom' + i, a);
    await fill('#lrTo' + i, z);
    await fill('#lrStep' + i, step);
  }
  await change();
  assert.match(await text('#labSummary'), /5,593,020 组/);
  await click('#labStart');
  await status('running');
  await p.waitForFunction(() => Number(document.querySelector('#research').dataset.done) > 12);
  await click('#labStop');
  await status('stopped');
  assert.equal(await loc('#lrCode').isDisabled(), false);
  await click('#lrPreset');
  await run();
  assert.match(await text('#labStatus'), /96 组/);
  const wideResult = await download();
  if (await p.evaluate(() => QLPool.maximum >= 24)) {
    await pick('#labThreads', 24);
    await run();
    assert.equal(await loc('#research').getAttribute('data-threads'), '24');
    assert.equal(await download(), wideResult);
  }
  ok('BTC 小时线 559 万组任务启动后停止、释放计算池、重新运行');
  for (const [width, height] of [
    [1600, 980],
    [1280, 720],
    [1000, 650],
    [840, 585],
    [390, 844],
  ]) {
    await p.setViewportSize({ width, height });
    await p.waitForTimeout(70);
    const issues = await p.evaluate(() =>
      ['#research', '.labHeader', '.labPanel', '.labFooter', '#labTools', '#labSummary', '#labChoice'].filter(
        (x) => {
          const el = document.querySelector(x);
          return el.scrollWidth > el.clientWidth + 2;
        },
      ),
    );
    assert.deepEqual(issues, [], width + ' layout issues ' + issues);
  }
  ok('5 种尺寸下主控件无横向溢出');
  assert.deepEqual(net, []);
  assert.deepEqual(errors, []);
  ok('无脚本异常、外部请求或 CSP 警告');
  console.log('PASS', passed, 'research browser suites');
}
main()
  .catch(async (e) => {
    console.error(e);
    console.error(errors.slice(0, 3));
    if (p) {
      console.error((await text('body')).slice(-1050));
      await shot('fail');
    }
    process.exitCode = 1;
  })
  .finally(async () => {
    if (b) await b.close();
  });
