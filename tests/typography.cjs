'use strict';
const { chromium } = require('playwright-core');
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const file = require('./fixtures.cjs').page;
const executablePath =
  process.env.QL_BROWSER ||
  (process.env.QL_EDGE
    ? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
    : 'C:/Program Files/Google/Chrome/Application/chrome.exe');
let n = 0;
const check = (label) => console.log('OK', ++n, label);
async function run(browser) {
  const p = await browser.newPage({ viewport: { width: 1440, height: 940 }, offline: true, locale: 'zh-CN' });
  const errors = [];
  p.setDefaultTimeout(6000);
  p.on('pageerror', (err) => errors.push(err.message));
  p.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url());
  });
  p.on('console', (m) => {
    if (m.type() === 'error' || /Failed to decode|OTS parsing/i.test(m.text()))
      errors.push(m.text().slice(0, 170));
  });
  // Record the actual canvas type used, including any draw before the fonts are ready.
  await p.addInitScript(() => {
    const original = CanvasRenderingContext2D.prototype.fillText;
    const events = (window.typeProbes = []);
    CanvasRenderingContext2D.prototype.fillText = function (text, ...rest) {
      if (events.length < 2000)
        events.push([
          String(text),
          this.font,
          [...document.fonts].filter((f) => f.status === 'loaded').length,
        ]);
      return original.call(this, text, ...rest);
    };
  });
  const frame = () =>
    p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const click = (selector) => p.locator(selector).first().click();
  await p.goto(pathToFileURL(file).href);
  await p.waitForFunction(() => window.hengceReady);
  await frame();
  const canvas = await p.evaluate(() => window.typeProbes);
  assert(canvas.length > 10 && canvas.some(([label]) => label === '成交量'));
  assert(
    canvas.every(
      ([, font, ready]) => ready === 2 && font.includes('Fathom Figures') && font.includes('Fathom Han'),
    ),
    JSON.stringify(canvas.slice(0, 2)),
  );
  check('首帧坐标、成交量与价格标签在两套内置字体就绪后绘制');
  // CSS families alone can silently fall back. Ask the rendering engine
  // which glyphs were actually supplied to several different controls.
  const client = await p.context().newCDPSession(p);
  await client.send('DOM.enable');
  await client.send('CSS.enable');
  const actual = async (selector, want) => {
    const { root } = await client.send('DOM.getDocument');
    const { nodeId } = await client.send('DOM.querySelector', { nodeId: root.nodeId, selector });
    assert(nodeId, selector);
    const { fonts } = await client.send('CSS.getPlatformFontsForNode', { nodeId });
    const custom = fonts.filter((f) => f.isCustomFont && f.glyphCount > 0).map((f) => f.familyName);
    for (const family of want)
      assert(custom.includes('Fathom ' + family), selector + ' ' + JSON.stringify(fonts));
  };
  for (const selector of [
    '.tickerQuote strong',
    '.perfTotal b',
    '.perfDD b',
    '.priceValue b',
    '.benchRow b',
    '#table tbody tr td:nth-child(2)',
  ])
    await actual(selector, ['Figures']);
  for (const selector of ['.perfDD span', '.btn.run', '.railTitle h2']) await actual(selector, ['Han']);
  await actual('.strat.focus .stratLine b', ['Figures', 'Han']);
  check('浏览器实际使用内置中西文字形，覆盖报价、收益、回撤、混排名称和明细表');
  const measurements = await p.evaluate(() => {
    function measure(selector, values) {
      const source = getComputedStyle(document.querySelector(selector)),
        test = document.createElement('span');
      test.style.cssText = 'position:fixed;top:0;left:0;width:max-content;white-space:pre;visibility:hidden';
      for (const name of [
        'fontSize',
        'fontFamily',
        'fontWeight',
        'fontKerning',
        'letterSpacing',
        'fontFeatureSettings',
        'fontVariantNumeric',
      ])
        test.style[name] = source[name];
      document.body.append(test);
      const widths = values.map((v) => {
        test.textContent = v;
        return test.getBoundingClientRect().width;
      });
      test.remove();
      return widths;
    }
    const cells = [
      '.tickerQuote strong',
      '.tickerQuote em',
      '.perfTotal b',
      '.perfDD b',
      '.stratLine > span',
      '.benchRow b',
      '.priceValue b',
      '#table tbody tr td:nth-child(2)',
    ];
    const digits = cells.map((s) =>
      measure(
        s,
        Array.from('0123456789', (d) => d.repeat(2) + ',' + d.repeat(3) + '.' + d.repeat(2)),
      ),
    );
    const signs = [
      '.perfDD b',
      '.perfTotal b',
      '.benchRow b',
      '.tickerQuote em',
      '.changeDay',
      '.stratLine > span',
    ].map((s) => measure(s, ['+12.34%', '-12.34%', '−12.34%']));
    return {
      digits,
      signs,
      normal: measure('.candleDate', ['-', '−']),
      code: measure('#ruleCode', ['-', '−']),
    };
  });
  for (const widths of [...measurements.digits, ...measurements.signs])
    assert(Math.max(...widths) - Math.min(...widths) < 0.03, JSON.stringify(widths));
  assert(measurements.normal[0] < measurements.normal[1]);
  assert.match(await p.locator('.perfDD b').innerText(), /^-[\d,.]+%$/);
  assert.doesNotMatch(
    await p.locator('#ruleCode').evaluate((e) => getComputedStyle(e).fontFeatureSettings),
    /ss20/,
  );
  check('十个数字等宽，涨跌符号等宽，日期、公式和原始负号文本保持不变');
  await click('#theme');
  await frame();
  await actual('.perfAnnual span', ['Han']);
  await actual('.perfAnnual b', ['Figures']);
  await click('#strategyMenu');
  await click('#composeStrategy');
  await p.locator('#composer[open]').waitFor();
  await actual('#composer[open] h2', ['Han']);
  await actual('#composer .vTotal strong', ['Figures']);
  await p.keyboard.press('Escape');
  await p.locator('#composer[open]').waitFor({ state: 'hidden' });
  await click('#openResearch');
  await p.locator('#research[open]').waitFor();
  await actual('#research h2', ['Han']);
  await click('#labHide');
  await click('#theme');
  await frame();
  check('浅色主题、策略编辑器与寻优面板字体一致');
  await click('.topbar [data-do=help]');
  await click('#modal .typeNotices > summary');
  const notices = await p.locator('#modal .typeNotices pre').allTextContents();
  assert.equal(notices.length, 2);
  for (const [i, key] of ['IBM-Plex-Sans', 'Noto-Sans-SC'].entries()) {
    const expected = fs
      .readFileSync(path.join(__dirname, '../fonts', key + '-OFL.txt'), 'utf8')
      .replaceAll('\r', '');
    assert.equal(notices[i], expected);
  }
  await click('#modal [data-do=closeModal]');
  await frame();
  check('单文件内含两份可读的字体许可，内容与项目原文相同');
  // Simulate extra digits during a volatile session without changing market data.
  await p.evaluate(() => {
    document.querySelectorAll('.ticker').forEach((el, i) => {
      el.querySelector('strong').textContent = ['1,101.72', '1,432.09', '120,123.45', '104.25'][i];
      el.querySelector('em').textContent = ['+11.38%', '+17.29%', '-19.42%', '+122.05%'][i];
    });
  });
  const sizes = [
    771, 810, 825, 826, 840, 920, 921, 955, 956, 980, 981, 1024, 1051, 1070, 1071, 1130, 1131, 1199, 1200,
    1201, 1221, 1250, 1280, 1351, 1366, 1440, 1441, 1493, 1600, 1920,
  ];
  for (const width of sizes) {
    await p.setViewportSize({ width, height: width <= 920 ? 585 : 768 });
    await frame();
    const issues = await p.evaluate(() => {
      const keys = [
        '.ticker',
        '.tickerQuote',
        '.perfFocus em',
        '.perfFocus b',
        '.benchRow',
        '.topbar',
        '.summaryBar',
        '#quoteTape',
        '#sourceStatus',
        '.chartTitle',
      ];
      const bad = keys.flatMap((key) =>
        [...document.querySelectorAll(key)]
          .filter((e) => e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 1)
          .map(() => key),
      );
      const rect = (s) => document.querySelector(s).getBoundingClientRect();
      if (rect('#sourceStatus').right > rect('nav').left + 1) bad.push('nav');
      if (rect('#quoteTape').right > rect('#sourceStatus').left + 1) bad.push('status');
      if (document.body.scrollWidth > innerWidth + 1) bad.push('body');
      return bad;
    });
    assert.deepEqual(issues, [], width + 'px ' + issues.join(','));
  }
  assert.deepEqual(errors, []);
  check('30 种桌面宽度与超长报价，数字和默认策略名无裁切，菜单无重叠，无外部请求');
  await p.close();
}
(async () => {
  const b = await chromium.launch({ executablePath, headless: true, chromiumSandbox: true });
  try {
    await run(b);
    console.log('PASS', n, 'typography suites');
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
