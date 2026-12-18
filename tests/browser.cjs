const { chromium } = require('playwright-core');
const path = require('node:path'),
  fs = require('node:fs'),
  url = require('node:url'),
  assert = require('node:assert/strict');
const project = path.resolve(__dirname, '..'),
  file = url.pathToFileURL(require('./fixtures.cjs').page).href;
const E = require(path.resolve(project, 'src/engine.js')),
  I = require(path.resolve(project, 'src/indicators.js')),
  db = require('./fixtures.cjs').market;
const saveDir = process.env.QL_SCREENSHOTS,
  errors = [],
  network = [];
let passed = 0,
  browser,
  page;
const checkpoint = (name) => console.log(`OK ${++passed}  ${name}`);
const shot = async (name, fullPage = false) => {
  await page.waitForTimeout(180);
  if (saveDir) await page.screenshot({ path: path.join(saveDir, 'verify-' + name + '.png'), fullPage });
};
const loc = (s) => page.locator(s),
  click = async (s) => loc(s).click(),
  fill = async (s, v) => loc(s).fill(v);
const action = (a) => loc(`[data-do="${a}"]:visible`).first().click(),
  text = (sel) => loc(sel).innerText();
const tab = (s) => click(`[data-tab="${s}"]`),
  view = (s) => click(`[data-view="${s}"]`);
const pick = (s, x) => loc(s).selectOption(x);
const visible = async (s) => assert.ok(await loc(s).isVisible(), s);
const download = async (s) => {
  const [event] = await Promise.all([page.waitForEvent('download'), click(s)]);
  assert.equal(await event.failure(), null);
  const data = fs.readFileSync(await event.path());
  assert.ok(data.length > 60);
  return { data, name: event.suggestedFilename() };
};
const openPage = async (width, height) => {
  page = await browser.newPage({
    viewport: { width, height },
    locale: 'zh-CN',
    acceptDownloads: true,
    offline: true,
  });
  page.on('pageerror', (err) => errors.push(String(err.stack || err)));
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text());
  });
  page.on('request', (req) => {
    if (/^https?:/.test(req.url())) network.push(req.url());
  });
  page.setDefaultTimeout(4200);
  await page.goto(file);
  await visible('#strats .strat:first-child');
};
async function layout(width, height) {
  await page.setViewportSize({ width, height });
  await page.waitForTimeout(80);
  const dims = await page.evaluate(() => ({
    page: document.body.scrollWidth,
    screen: innerWidth,
    editor: document.querySelector('#editor[open]')?.scrollWidth,
    eWidth: document.querySelector('#editor[open]')?.clientWidth,
    chart: document.querySelector('#chartCard').scrollWidth,
    cWidth: document.querySelector('#chartCard').clientWidth,
    nav: document.querySelector('.resultNav').scrollWidth,
    navWidth: document.querySelector('.resultNav').clientWidth,
  }));
  if (
    dims.page > dims.screen + 1 ||
    dims.editor > dims.eWidth + 1 ||
    dims.chart > dims.cWidth + 2 ||
    dims.nav > dims.navWidth + 1
  )
    throw new Error(JSON.stringify(dims));
}

async function main() {
  const exe =
    process.env.QL_BROWSER ||
    (process.env.QL_EDGE
      ? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
      : 'C:/Program Files/Google/Chrome/Application/chrome.exe');
  browser = await chromium.launch({ executablePath: exe, headless: true, chromiumSandbox: true });
  await openPage(1440, 925);
  if (db.cutoff !== '2026-12-17') {
    await click('#configButton');
    await fill('#start', '2021-12-17');
    await fill('#end', '2026-12-17');
    await click('button.run');
  }
  assert.equal(await loc('#table tbody tr').count(), 4);
  assert.ok((await text('#table')).includes(db.demo ? '21,939.12' : '17,927.07'));
  if (db.demo) {
    assert.match(await page.title(), /模拟数据/);
    assert.match(await text('#sourceStatus'), /模拟数据/);
    assert.equal(await text('.tapeLabel'), '模拟行情');
  }
  await shot('start', true);
  checkpoint('首次离线渲染与期末值');

  assert.equal(await loc('#plot').getAttribute('data-kind'), 'price');
  assert.equal(await loc('#plot').getAttribute('data-stride'), '1');
  assert.equal(await loc('#plot').getAttribute('data-count'), '60');
  assert.equal(await loc('#overlay').inputValue(), 'none');
  assert.equal(await loc('#subchart').inputValue(), 'VOL');
  assert.ok((await text('#strats')).includes(db.demo ? '+119.39%' : '+79.27%'));

  const visibleOHLC = async () => {
    // The standby legend shows only the close. Focus the final candle to
    // read all four fields unless a date jump already set the crosshair.
    const moving = await loc('#tip').isVisible();
    if (!moving) {
      assert.equal(await loc('.priceLine:first-child b').count(), 1);
      await loc('#plot').focus();
      await page.keyboard.press('ArrowRight');
    }
    const values = (await loc('.priceLine:first-child b').allInnerTexts()).map((v) =>
      Number(v.replaceAll(',', '')),
    );
    if (!moving) await page.keyboard.press('Escape');
    return values;
  };
  const expectedCandle = (raw) =>
    [raw[0][1], Math.max(...raw.map((d) => d[2])), Math.min(...raw.map((d) => d[3])), raw.at(-1)[4]].map(
      (v) => Number(v.toFixed(2)),
    );
  const initial = db.assets.QQQ.filter((r) => r[0] <= '2026-12-17');
  assert.deepEqual(await visibleOHLC(), expectedCandle(initial.slice(-1)));
  const resultTable = await text('#table');
  const candleImage = async () =>
    page.evaluate(() => document.querySelector('#plot').toDataURL().slice(-6000));
  const firstImage = await candleImage();
  await click('#indicatorButton');
  await action('colors');
  assert.equal((await text('#colorToggle')).replace(/\s+/g, ''), '红涨绿跌');
  assert.notEqual(await candleImage(), firstImage);
  await action('colors');
  await page.keyboard.press('Escape');
  await action('marks');
  assert.equal(await loc('#markToggle').getAttribute('aria-pressed'), 'false');
  assert.ok(!(await text('#chartHeading')).includes('● 买入'));
  await action('marks');
  await click('[data-period=week]');
  assert.deepEqual(await visibleOHLC(), expectedCandle(initial.filter((r) => r[0] >= '2026-12-14')));
  await click('[data-period=month]');
  assert.deepEqual(await visibleOHLC(), expectedCandle(initial.filter((r) => r[0] >= '2026-12-01')));
  assert.equal(await text('#table'), resultTable);
  await click('[data-period=day]');
  await click('#indicatorButton');
  await click('[data-bars="30"]');
  await page.waitForFunction(() => document.querySelector('#plot').dataset.count === '30');
  await action('fit');
  await page.waitForFunction(() => Number(document.querySelector('#plot').dataset.stride) > 1);
  assert.match(await loc('#visibleRange').getAttribute('title'), /合成显示/);
  assert.match(await text('#periodButtons .active'), /日K（×\d+ 合成）/);
  await shot('all');
  await action('latest');
  await page.waitForFunction(() => document.querySelector('#plot').dataset.count === '60');
  await action('jump');
  await fill('#jumpDate', '2023-03-18');
  await action('goDay');
  await visible('#tip');
  assert.ok((await text('#tip')).includes('2023-03-20'));
  assert.deepEqual(await visibleOHLC(), expectedCandle(initial.filter((r) => r[0] === '2023-03-20')));
  const range = await text('#visibleRange');
  await view('return');
  await view('draw');
  await view('price');
  assert.equal(await text('#visibleRange'), range);
  await loc('#plot').focus();
  await page.keyboard.press('ArrowLeft');
  await visible('#tip');
  await page.keyboard.press('Escape');
  assert.ok(!(await loc('#tip').isVisible()));
  await action('latest');
  await page.waitForFunction(() =>
    document.querySelector('#visibleRange').textContent.includes('2026-12-17'),
  );
  await layout(1366, 720);
  await shot('laptop');
  await layout(1440, 925);
  checkpoint('首屏实体日 K、周月价格、涨跌配色、买卖点、跳转休市日与保留图表位置');
  {
    assert.equal(await loc('#quoteTape .ticker').count(), 4);
    assert.ok(!(await loc('#refreshMarket').isVisible()));
    const priorRange = await loc('#start').inputValue();
    const oldTable = await text('#table');
    const F = require('../src/feed.js'),
      seed = require('./fixtures.cjs').hours;
    const before = F.sec();
    await click('[data-period=hour]');
    assert.equal(await loc('#frequency').inputValue(), 'hour');
    assert.equal(await loc('#periods button.active').innerText(), '90 天');
    assert.match(await text('#visibleRange'), /小时/);
    assert.match(await text('#hourNote'), /纽约/);
    const heading = await text('#chartHeading');
    const { active, bars } = seed.QQQ;
    const forming = heading.includes('未收盘');
    const stamp = forming ? active?.[0] : bars.at(-1)[0];
    if (forming) assert(active && active[1] > before && stamp > bars.at(-1)[0]);
    else assert(!active || active[1] <= F.sec());
    assert(heading.includes(F.clock(stamp, 'QQQ') + ' ET'), heading);
    if (db.demo) assert.match(heading, /15:30 ET/);
    assert((await loc('#hourNote').getAttribute('title')).includes(F.clock(bars.at(-1)[0], 'QQQ')));
    assert.equal((await text('#hourNote')).includes('末根未收盘'), forming);
    const hh = I.loadMarket(F.hourView(db, seed, 'QQQ'), 'QQQ');
    const config = {
      start: await loc('#start').inputValue(),
      end: await loc('#end').inputValue(),
      capital: 10000,
      fee: 0.03,
      slip: 0.02,
      dividends: true,
    };
    const check = E.simulate(hh, config);
    const finalVal = await loc('#table tbody tr:first-child td:nth-child(2)').innerText();
    assert.equal(Number(finalVal.replaceAll(',', '')), Number(check.stats.end.toFixed(2)));
    await shot('hours', true);
    await action('jump');
    assert.equal(await loc('#jumpDate').getAttribute('type'), 'datetime-local');
    const moment = hh.dates.at(-30);
    await fill('#jumpDate', moment.replace(' ', 'T'));
    await action('goDay');
    assert.ok((await text('#tip')).includes(moment));
    await click('#configButton');
    await click('[data-years="0"]');
    await page.keyboard.press('Escape');
    await visible('#hourNote .gapFlag:first-of-type');
    await action('gaps');
    assert.ok((await text('#modalBody')).includes('根缺失'));
    await action('closeModal');
    await click('#configButton');
    await click('[data-years="90"]');
    await page.keyboard.press('Escape');
    await action('split');
    assert.equal(await loc('#splitGrid tbody tr').count(), 4);
    await action('midpoint');
    assert.ok((await text('#splitMessage')).includes(':30'));
    await action('closeModal');
    await tab('trades');
    await loc('#table [data-locate]').first().click();
    assert.equal(await loc('#frequency').inputValue(), 'hour');
    await tab('daily');
    const hCsv = await download('#results [data-do=csv]');
    assert.equal(hCsv.data.toString().trim().split('\n').length, check.window.n + 1);
    assert.ok(hCsv.data.toString().includes('开盘时间 ET'));
    await tab('compare');
    await click('[data-quote=BTC]');
    assert.match(await text('#hourNote'), /UTC/);
    await action('export');
    const snap = await download('[data-do=saveConfig]');
    const cfgH = JSON.parse(snap.data.toString());
    assert.equal(cfgH.settings.frequency, 'hour');
    assert.equal(cfgH.settings.symbol, 'BTC');
    await page.reload();
    await visible('[data-period=hour].active');
    await click('[data-quote=VOO]');
    assert.match(await text('#chartHeading'), /VOO/);
    await click('#configButton');
    await pick('#frequency', 'day');
    await page.keyboard.press('Escape');
    assert.equal(await loc('#frequency').inputValue(), 'day');
    await action('export');
    await loc('#file').setInputFiles({ name: 'hour.json', mimeType: 'application/json', buffer: snap.data });
    await action('confirmImport');
    assert.equal(await loc('#frequency').inputValue(), 'hour');
    assert.match(await text('#chartHeading'), /BTC/);
    await click('[data-symbol=QQQ]');
    await click('[data-period=day]');
    assert.equal(await loc('#start').inputValue(), priorRange);
    assert.equal(await text('#table'), oldTable);
    await action('data');
    assert.ok((await text('#modalBody')).includes('最新报价与小时线'));
    await action('closeModal');
    checkpoint('小时回测、逐时 VIX、跨市场切换、历史定位、分段、导入导出和恢复日线');
  }
  await action('split');
  assert.equal(await loc('#splitGrid tbody tr').count(), 4);
  await action('midpoint');
  await shot('split');
  await fill('#splitDate', '2024-01-01');
  await action('splitRun');
  assert.ok((await text('#splitMessage')).includes('2024-01-02'));
  const splitCSV = await download('#splitCSV');
  assert.equal(splitCSV.data.toString().trim().split('\n').length, 5);
  await action('closeModal');
  checkpoint('分段复验、非交易日对齐与导出');
  await click('#strategyMenu');
  await click('#create');
  await click('[data-cat=趋势]');
  await click('button[aria-label="调整 MA 参数"]');
  await pick('#arg0', 'VIX');
  await fill('#arg1', '20');
  await shot('custom');
  await action('addIndicator');
  assert.ok((await loc('#ruleCode').inputValue()).includes('MA(VIX, 20)'));
  await action('resetCode');
  await page.evaluate(() => {
    const transfer = new DataTransfer();
    transfer.setData('text/plain', 'VIX 大于 30 时买入，VIX 小于 18 时卖出');
    document
      .querySelector('#ruleCode')
      .dispatchEvent(
        new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true }),
      );
  });
  await page.waitForTimeout(300);
  assert.equal(await loc('#ruleCode').inputValue(), 'VIX 大于 30 时买入，VIX 小于 18 时卖出');
  assert.ok((await text('#check')).includes('语法通过'));
  await page.evaluate(() => {
    const transfer = new DataTransfer();
    transfer.items.add(
      new File(['买入: MA(20)>MA(50)\n卖出: MA(20)<MA(50)'], 'demo.txt', { type: 'text/plain' }),
    );
    document
      .querySelector('#ruleCode')
      .dispatchEvent(new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true }));
  });
  await action('acceptText');
  assert.ok((await loc('#ruleCode').inputValue()).includes('MA(20)>MA(50)'));
  await page.keyboard.press('Escape');
  await action('discard');
  checkpoint('参数面板、整段粘贴、中文后缀与拖入 TXT 文件');
  await click('#strategyMenu');
  await click('#create');
  await fill('#ruleName', '自选双条件');
  await click('#lhs');
  await fill('#search', 'vix');
  await loc('#choices [data-item]').first().click();
  assert.equal(await loc('#lhs').inputValue(), 'VIX');
  await fill('#rhs', '30');
  await click('[data-addto=buy]');
  await pick('#operator', '<');
  await fill('#rhs', '18');
  await click('[data-addto=sell]');
  assert.equal(await loc('#ruleCode').inputValue(), '买入: VIX > 30\n卖出: VIX < 18');
  await click('#saveRule');
  assert.equal(await loc('#table tbody tr').count(), 5);
  assert.ok((await text('#table tbody tr:last-child')).includes(db.demo ? '10,380.23' : '12,890.15'));
  checkpoint('无需手写，指标库和条件组合生成有效公式');
  await click('#strategyMenu');
  await click('#create');
  await fill('#ruleName', '均线 + 波动率');
  await fill(
    '#ruleCode',
    'N = [100, 150, 200]\n买入：收盘价 > MA(N) 且 VIX < 25\n卖出：收盘价 < MA(N) 或 PNL <= -8%',
  );
  await click('[data-cat=趋势]');
  await page.waitForTimeout(300);
  assert.ok((await text('#check')).includes('3 组'));
  await shot('rule');
  await click('#saveRule');
  assert.equal(await loc('#table tbody tr').count(), 8);
  await tab('matrix');
  assert.equal(await loc('.matrixCell').count(), 3);
  await tab('compare');
  await click('th button[data-sort=total]');
  const values = await loc('#table tbody tr td:nth-child(3)').allTextContents();
  const vals = values.map((v) => parseFloat(v));
  assert.deepEqual(
    vals,
    vals.slice().sort((a, b) => b - a),
  );
  checkpoint('中文公式、动态仓位、批量计算与排序');
  await action('templates');
  await click('.pickRow[data-item="3"]');
  await click('#saveRule');
  await tab('matrix');
  assert.equal(await loc('.matrixCell').count(), 6);
  await pick('#metricSelect', 'maxDD');
  await shot('surface', true);
  await pick('#metricSelect', 'total');
  await shot('matrix', true);
  await click('.matrixCell >> nth=3');
  await visible('#modal');
  assert.ok((await text('#modalBody')).includes('入场线 = 30'));
  await click('[data-copy]');
  await visible('#editor');
  assert.ok((await loc('#ruleCode').inputValue()).includes('离场线 = 18'));
  await fill('#ruleName', '副本');
  await click('#saveRule');
  await click('.strat.focus [data-edit]');
  await fill('#ruleName', '再次复制');
  await click('#copyRule');
  await click('.strat.focus [data-edit]');
  await action('deleteGroup');
  await action('confirmDelete');
  assert.equal(await loc('#table tbody tr').count(), 15);
  checkpoint('多维参数矩阵、检查单元格、复制、另存和删除');
  await click('#strategyMenu');
  await click('#create');
  await fill('#ruleCode', '买入: CLOSE > REF(CLOSE, -1)\n卖出: FALSE');
  await click('#saveRule');
  await visible('#editor');
  assert.ok((await text('#check')).includes('未来'));
  await fill('#ruleCode', '买入: window.alert(1)\n卖出: FALSE');
  await click('#saveRule');
  await visible('#editor');
  await fill('#ruleCode', 'N=[10,20]\n买入: CLOSE>MA(200)\n卖出: FALSE');
  await click('#saveRule');
  assert.ok((await text('#check')).includes('没有用于'));
  await fill('#ruleCode', '买入: 收盘价>MA(N)\n卖出: 收盘价<MA(N)');
  await action('batch');
  await action('applyBatch');
  await page.waitForTimeout(280);
  assert.ok((await text('#check')).includes('3 组'));
  await page.keyboard.press('Escape');
  await action('discard');
  checkpoint('前视、语法、未引用参数与放弃修改');
  await click('[data-symbol=BTC]');
  await click('#configButton');
  await click('[data-years="1"]');
  await page.keyboard.press('Escape');
  await click('#configButton');
  await action('cost');
  await fill('#fee', '0.05');
  await fill('#slip', '0.08');
  await action('applyCost');
  await click('#configButton');
  await fill('#capital', '8888');
  await page.keyboard.press('Escape');
  await action('undo');
  assert.equal(await loc('#capital').inputValue(), '10000');
  await click('#configButton');
  await fill('#start', '2023-01-01');
  await fill('#end', '2024-12-31');
  await fill('#capital', '20000');
  await click('button.run');
  assert.ok((await text('#runContext')).includes('BTC'));
  const config = {
    start: '2023-01-01',
    end: '2024-12-31',
    capital: 20000,
    fee: 0.05,
    slip: 0.08,
    dividends: true,
  };
  const btc = I.loadMarket(db, 'BTC'),
    expected = E.simulate(btc, config);
  const benchmark = await text('#table tbody tr:first-child td:nth-child(2)');
  assert.equal(Number(benchmark.replaceAll(',', '')), Number(expected.stats.end.toFixed(2)));
  checkpoint('BTC、日期、成本、初始资金与引擎结果一致');

  await view('return');
  await click('#toggleAll');
  assert.equal(await loc('.legend').count(), 1);
  await click('#toggleAll');
  assert.equal(await loc('.legend').count(), 15);
  await view('draw');
  await loc('#plot').focus();
  await page.keyboard.press('=');
  await page.waitForTimeout(100);
  assert.ok(!(await text('#visibleRange')).includes('731 日'));
  await action('fit');
  await view('return');
  await click('[data-unit=amount]');
  assert.ok((await text('#chartHeading')).includes('$'));
  await click('[data-focus="g1.0"].stratMain');
  await tab('trades');
  await loc('#table tbody tr:first-child [data-trace]').click();
  await visible('#modal .trace');
  await shot('trace');
  await click('[data-reveal]');
  await click('#table tbody tr:first-child [data-locate]');
  checkpoint('复核成交原因和信号日数值，定位对应 K 线');
  assert.equal(await loc('[data-view=price].active').count(), 1);
  await click('#indicatorButton');
  await pick('#subchart', 'VIX');
  await pick('#overlay', 'ma');
  await page.keyboard.press('Escape');
  await click('[data-period=week]');
  await click('[data-period=month]');
  await click('[data-period=day]');
  await action('expand');
  await page.keyboard.press('Escape');
  await loc('#plot').hover();
  await visible('#tip');
  await shot('btc');
  checkpoint('单独显示、区间缩放、交易定位、日周月 K 与悬浮提示');
  await tab('daily');
  await click('[data-page="1"]');
  const csv = await download('#results [data-do=csv]');
  assert.equal(csv.data.toString().trim().split('\n').length, 732);
  assert.ok(csv.data.toString().includes('VIX 日期'));
  await tab('years');
  assert.equal(await loc('#table tbody tr').count(), 2);
  await tab('months');
  assert.equal(await loc('#table tbody tr').count(), 2);
  await action('export');
  const configFile = await download('[data-do=saveConfig]');
  const obj = JSON.parse(configFile.data.toString());
  assert.equal(obj.settings.symbol, 'BTC');
  await page.reload();
  assert.equal(await loc('#strats .strat').count(), 15);
  await action('export');
  await action('resetAsk');
  await action('reset');
  assert.equal(await loc('#strats .strat').count(), 4);
  await action('export');
  await loc('#file').setInputFiles({
    name: 'valid.json',
    mimeType: 'application/json',
    buffer: configFile.data,
  });
  await action('confirmImport');
  assert.equal(await loc('#strats .strat').count(), 15);
  await action('export');
  const series = await download('[data-do=equityCSV]');
  assert.equal(series.data.toString().trim().split('\n').length, 732);
  checkpoint('校验年度、月份、整表 CSV、离线保存和重新导入');
  await action('export');
  await loc('#file').setInputFiles({
    name: 'bad.json',
    mimeType: 'application/json',
    buffer: Buffer.from('[]'),
  });
  await page.locator('#modalTitle').filter({ hasText: '无法导入' }).waitFor();
  await action('closeModal');
  assert.equal(await loc('#strats .strat').count(), 15);
  await click('#configButton');
  await fill('#end', '2020-12-31');
  await click('button.run');
  await visible('#dirty');
  await action('undo');
  assert.equal(await loc('#end').inputValue(), '2024-12-31');
  await click('[data-symbol=VOO]');
  await click('#configButton');
  await click('[data-years="0"]');
  await page.keyboard.press('Escape');
  assert.equal(await loc('#start').inputValue(), '2010-09-09');
  await click('#configButton');
  await action('cost');
  await loc('#dividends').uncheck();
  await action('applyCost');
  assert.ok((await text('#runContext')).includes('仅价格收益'));
  await view('price');
  await tab('matrix');
  for (const w of [1920, 1440, 1280, 1140, 1024, 992, 830, 785, 768, 600, 430, 390, 360, 320])
    await layout(w, 840);
  await layout(390, 844);
  await shot('mobile', true);
  await click('#strategyMenu');
  await click('#create');
  for (const w of [1366, 1024, 930, 780, 750, 600, 390, 360, 320]) await layout(w, 740);
  await page.keyboard.press('Escape');
  await layout(1366, 768);
  checkpoint('坏文件、越界日期、VOO 全部行情、分红开关与多尺寸布局');
  assert.deepEqual(errors, []);
  assert.deepEqual(network, []);
  checkpoint('无浏览器错误与外部请求');
}
main()
  .catch(async (e) => {
    console.error(e, errors);
    if (page) await shot('fail', true);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (browser) await browser.close();
  });
