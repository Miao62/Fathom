'use strict';
// Check the rendered, bundled app. A token change alone cannot certify the cascade.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const file = pathToFileURL(require('./fixtures.cjs').page).href;
const executablePath =
  process.env.QL_BROWSER ||
  (process.env.QL_EDGE
    ? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
    : 'C:/Program Files/Google/Chrome/Application/chrome.exe');
const sizes = [
  [1440, 940],
  [1440, 900],
  [1366, 810],
  [1366, 768],
  [1280, 720],
  [1100, 700],
  [840, 585],
  [390, 844],
];
const themes = {
  dark: {
    bg: '#0e1319',
    paper: '#131a22',
    field: '#0c1117',
    ink: '#efeee8',
    secondary: '#a2adb9',
    quiet: '#748190',
    green: '#52ba9c',
    red: '#d9635d',
    gold: '#e2bd86',
    forest: '#66cab0',
    'surface-1': 'rgba(255,255,255,.028)',
    'surface-2': 'rgba(255,255,255,.05)',
    'surface-3': 'rgba(255,255,255,.085)',
    line: 'rgba(255,255,255,.07)',
    border: 'rgba(255,255,255,.11)',
    edge: 'rgba(255,255,255,.18)',
    grid: 'rgba(255,255,255,.045)',
    ambient: 'rgba(24,54,56,.34)',
  },
  light: {
    bg: '#f4f2ec',
    paper: '#faf9f5',
    field: '#ffffff',
    ink: '#242b2e',
    secondary: '#5c676b',
    green: '#0e6f60',
    red: '#c44943',
    line: 'rgba(36,43,46,.08)',
    border: 'rgba(36,43,46,.13)',
  },
};
let count = 0;
const check = (name) => console.log('OK', ++count, name);

async function settle(p) {
  await p.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const transitions = document.getAnimations().filter((a) => a instanceof CSSTransition);
    await Promise.allSettled(transitions.map((t) => t.finished));
  });
}

async function workspace(p, theme) {
  await settle(p);
  const issues = await p.evaluate(
    ({ theme, tokens }) => {
      const issues = [];
      const expect = (ok, message) => {
        if (!ok) issues.push(message);
      };
      const q = (s) => document.querySelector(s),
        all = (s) => [...document.querySelectorAll(s)];
      const css = (s) => getComputedStyle(q(s)),
        root = css('html');
      const normal = (v) => v.toLowerCase().replace(/\s+/g, '').replace(/,0\./g, ',.');
      expect(q('html').dataset.theme === theme, theme);
      for (const [key, value] of Object.entries(tokens)) {
        const actual = root.getPropertyValue('--' + key);
        expect(normal(actual) === normal(value), key + ' = ' + actual);
      }
      expect(q('.brand strong').textContent === 'Fathom' && q('.brand svg circle'), 'Fathom');
      const top = getComputedStyle(document.body, '::before');
      expect(
        top.height === '160px' &&
          top.pointerEvents === 'none' &&
          top.backgroundImage.includes('linear-gradient'),
        'ambient',
      );
      const main = all('.btn.primary').filter((el) => el.offsetWidth);
      const run = css('.btn.run');
      expect(main.length === 1 && main[0].matches('.btn.run'), 'single action');
      expect(run.backgroundImage.startsWith('linear-gradient') && run.boxShadow.includes('inset'), 'action');
      if (theme === 'dark') {
        expect(
          run.backgroundImage.includes('rgb(39, 110, 94)') && run.backgroundImage.includes('rgb(29, 87, 74)'),
          'gradient',
        );
        expect(css('#composeStrategy').backgroundColor === 'rgba(82, 186, 156, 0.1)', 'secondary action');
        expect(css('.ticker.active').backgroundColor === 'rgba(82, 186, 156, 0.075)', 'ticker tint');
      }
      expect(css('#composeStrategy').backgroundImage === 'none', 'no secondary fill');
      const tickers = all('#quoteTape .ticker');
      expect(tickers.length === 4, 'quotes');
      const offsets = tickers.map(
        (el) =>
          el.querySelector('.tickerQuote').getBoundingClientRect().left - el.getBoundingClientRect().left,
      );
      expect(Math.max(...offsets) - Math.min(...offsets) < 2, 'quote alignment ' + offsets);
      for (const el of tickers) {
        expect(
          getComputedStyle(el).borderLeftWidth === '0px' &&
            el.clientHeight === 32 &&
            getComputedStyle(el, '::before').content === 'none',
          'hairline',
        );
        expect(
          !el.querySelector('svg') && /最新报价/.test(el.title) && /ET|UTC/.test(el.title),
          'quote metadata',
        );
        expect(el.scrollWidth <= el.clientWidth + 1, 'quote clipping');
      }
      const traces = all('.miniTrace path[stroke]');
      expect(
        traces.length === all('#strats .strat').length &&
          traces.length >= 4 &&
          all('.miniTrace > *').length === traces.length &&
          !all('.miniTrace .water').length &&
          traces.every((el) => getComputedStyle(el).strokeWidth === '1.25px' &&
            getComputedStyle(el).fill === 'none' && el.getTotalLength() > 0),
        'single unfilled equity trace',
      );
      for (const s of ['#periods', '#periodButtons']) {
        expect(
          parseFloat(css(s).borderRadius) > 20 && css(s + ' button.active').boxShadow.includes('inset'),
          s,
        );
      }
      for (const s of ['.perfMoney b', '.perfTotal b', '.perfDD b', '.tickerQuote strong']) {
        const t = css(s);
        expect(
          t.fontWeight === '500' &&
            t.fontVariantNumeric.includes('tabular-nums') &&
            Math.abs(parseFloat(t.letterSpacing) / parseFloat(t.fontSize) + 0.02) < 0.001,
          s,
        );
      }
      expect(css('.perfTotal b').fontSize === '28px' && css('.perfDD b').fontSize === '18px', 'metric sizes');
      expect(all('.benchTrack i').length === 2 && all('.riskPoint').length === 4, 'comparisons');
      expect(
        css('#strategyMenu').backgroundColor === css('#composeStrategy').backgroundColor,
        'secondary action tint',
      );
      const label = parseFloat(css('.perfMoney span').fontSize);
      expect(label >= 11 && label <= 12, 'caption size');
      for (const s of [
        '.btn.run',
        '#strategyMenu',
        '#composeStrategy',
        '.ticker',
        '#periods button',
        '#periodButtons button',
      ]) {
        const t = css(s);
        expect(
          t.transitionTimingFunction === 'cubic-bezier(0.22, 1, 0.36, 1)' && t.transitionDuration === '0.18s',
          s + ' easing',
        );
      }
      return issues;
    },
    { theme, tokens: themes[theme] },
  );
  assert.deepEqual(issues, [], theme + ' ' + issues.join(', '));
  check(theme + ' · 品牌、配色、主操作层级、分段按钮、数字排版、行情对齐与微曲线');
}

async function panel(p, kind) {
  const lab = kind === 'lab',
    id = lab ? '#research' : '#composer';
  await p.waitForSelector(lab ? '.lrPrefs' : '.vReport');
  await settle(p);
  for (const [width, height] of sizes) {
    await p.setViewportSize({ width, height });
    await settle(p);
    const issues = await p.evaluate(
      ({ kind, id, lab }) => {
        const issues = [];
        const q = (s) => document.querySelector(s),
          rect = (s) => q(s).getBoundingClientRect();
        const action = lab ? '#labStart' : '#composeRun',
          foot = lab ? '.labFooter' : '#composer .dialogFoot';
        const button = rect(action),
          footer = rect(foot);
        if (!q(id).open || rect(id).top < -0.5 || rect(id).bottom > innerHeight + 1) issues.push('dialog');
        if (
          footer.bottom > innerHeight ||
          button.bottom > footer.bottom - 7 ||
          button.top < footer.top + 7 ||
          button.left < 0 ||
          button.right > innerWidth ||
          !button.width
        )
          issues.push('action spacing');
        if (getComputedStyle(q(action)).backgroundImage !== getComputedStyle(q('.btn.run')).backgroundImage)
          issues.push('action gradient');
        if (!lab) {
          if (getComputedStyle(q('.composeBlock')).borderWidth !== '0px') issues.push('nested border');
          if (!getComputedStyle(q('.vJoin .active')).boxShadow.includes('inset')) issues.push('join');
        }
        const panes = lab ? ['.labPanel', '#labResults'] : ['#composeFields', '#composePreview'];
        for (const s of [id, foot, ...panes]) {
          const el = q(s);
          if (el.scrollWidth > el.clientWidth + 1) issues.push([s, 'width', el.scrollWidth, el.clientWidth]);
        }
        // Standard desktop presets must fit before any scrolling. In smaller
        // windows the last field must scroll fully clear of the fixed footer.
        const fit = innerWidth >= 1100 || (!lab && kind === 'ma' && innerWidth >= 800);
        if (fit) {
          for (const s of panes) {
            const el = q(s);
            if (el.scrollHeight > el.clientHeight + 1)
              issues.push([s, 'height', el.scrollHeight, el.clientHeight]);
          }
        }
        const containers = innerWidth < 800 ? [lab ? '.labLayout' : '.composeBody'] : panes;
        for (const s of containers) q(s).scrollTop = q(s).scrollHeight;
        const ends = lab
          ? ['.lrPrefs', '.lrLearn']
          : ['.vReport', '.vCost', kind === 'group' ? '#sweepSettings' : '.sweepTools'];
        for (const s of ends) {
          const r = rect(s);
          if (!r.height || r.bottom > footer.top - 7) issues.push([s, r.bottom, footer.top]);
        }
        for (const s of containers) q(s).scrollTop = 0;
        return issues;
      },
      { kind, id, lab },
    );
    assert.deepEqual(issues, [], `${kind} ${width}×${height} ${JSON.stringify(issues)}`);
  }
  await p.setViewportSize({ width: 1440, height: 940 });
  check(`${kind} · ${sizes.length} 种窗口的摘要、底栏、参数与滚动区域`);
}

async function main() {
  const browser = await chromium.launch({ headless: true, chromiumSandbox: true, executablePath });
  try {
    const p = await browser.newPage({
      viewport: { width: 1440, height: 940 },
      locale: 'zh-CN',
      offline: true,
      reducedMotion: 'no-preference',
    });
    p.setDefaultTimeout(8000);
    const errors = [];
    p.on('pageerror', (err) => errors.push(err.message));
    p.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    const click = (s) => p.locator(s).first().click();
    await p.goto(file);
    await p.waitForFunction(() => window.hengceReady);
    for (const theme of ['dark', 'light']) {
      if (theme === 'light') await click('#theme');
      await p.mouse.move(0, 0);
      await workspace(p, theme);
      await p.locator('#openResearch').focus();
      await p.keyboard.press('Enter');
      const selected = p.locator('.labModes button[aria-pressed="true"]');
      await selected.waitFor({ state: 'visible' });
      assert(
        await selected.evaluate((el) => {
          const ring = getComputedStyle(el, '::before');
          const height = parseFloat(ring.height);
          return (
            el.matches(':focus-visible') &&
            height >= 24 &&
            height <= el.clientHeight - 6 &&
            ring.boxShadow.includes('inset') &&
            ring.pointerEvents === 'none'
          );
        }),
        '键盘打开寻优时，焦点轮廓完整位于标签内部',
      );
      await click('#lrPreset');
      await panel(p, 'lab');
      await p.keyboard.press('Escape');
      await click('#strategyMenu');
      await click('#composeStrategy');
      await panel(p, 'ma');
      await click('[data-example=trend]');
      await p.waitForSelector('.conditionRow + .conditionRow');
      await panel(p, 'trend');
      await click('[data-example=ma]');
      await click('#compareParams');
      await click('[data-sweep-add="100"]');
      await click('[data-sweep-add="150"]');
      await p.waitForSelector('[data-trial="2"]');
      await panel(p, 'group');
      await click('#composeCancel');
      await click('[data-do=discardConditions]');
    }
    await p.emulateMedia({ reducedMotion: 'reduce' });
    assert.equal(await p.locator('.btn.run').evaluate((el) => getComputedStyle(el).transitionDuration), '0s');
    assert.deepEqual(errors, []);
    check('减少动态效果偏好响应，无页面异常');
  } finally {
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
