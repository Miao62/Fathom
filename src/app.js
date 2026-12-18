(function () {
  'use strict';

  const $ = (id) => document.getElementById(id),
    $$ = (sel) => Array.from(document.querySelectorAll(sel));
  const html = (s) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
  const paths = {
    chevron: 'M6 9l6 6 6-6',
    sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4L19 5',
    moon: 'M20.6 14a9 9 0 1 1-10.7-10.7A7.6 7.6 0 0 0 20.6 14z',
    undo: 'M9 5L4 10l5 5M4 10h10a6 6 0 0 1 6 6v3',
    redo: 'M15 5l5 5-5 5M20 10H10a6 6 0 0 0-6 6v3',
    candles: 'M5 8V4m0 14v3M3 8h4v10H3zM12 6V2m0 11v5M10 6h4v7h-4zM19 11V5m0 14v3m-2-11h4v8h-4z',
    help: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 0 1 6 .3c0 2-3 2.5-3 4.2M12 17h.01',
    play: 'M6 4l14 8-14 8z',
    plus: 'M12 5v14M5 12h14',
    minus: 'M5 12h14',
    download: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
    upload: 'M12 16V4m-5 5 5-5 5 5M4 15v5h16v-5',
    sliders:
      'M4 6h6m4 0h6M4 12h11m4 0h1M4 18h2m4 0h10M14 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M19 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0M10 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
    grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
    right: 'M9 5l7 7-7 7',
    left: 'M15 5l-7 7 7 7',
    close: 'M6 6l12 12M6 18 18 6',
    expand: 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
    collapse: 'M9 4v5H4m16 0h-5V4m0 16v-5h5M4 15h5v5',
    reset: 'M3 4v6h6M3 10a9 9 0 1 1 1 7',
    code: 'M7 7l-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
    search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0m-2 5 6 6',
    edit: 'M14 5l5 5M4 20l4.5-1L21 6.5 17.5 3 5 15.5zM13 20h7',
    check: 'M5 12l4.5 4.5L19 7',
    lock: 'M6 10h12v10H6zM8 10V7a4 4 0 0 1 8 0v3m-4 4v2',
    trash: 'M4 6h16M9 6V3h6v3m3 0-1 15H7L6 6m4 4v7m4-7v7',
    layers: 'M3 7l9-4 9 4-9 4zM3 12l9 4 9-4M3 17l9 4 9-4',
    sort: 'M8 4v16m-4-4 4 4 4-4m4 4V4m-4 4 4-4 4 4',
    up: 'M12 20V4m-6 6 6-6 6 6',
    down: 'M12 4v16m-6-6 6 6 6-6',
    chart: 'M5 4v16h15M8 14l4-5 3 2 5-7',
    save: 'M5 3h11l4 4v14H4V3zM8 3v6h8V3M8 21v-7h8v7',
    copy: 'M9 8h11v13H9zM15 5V3H4v13h2',
    info: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v6M12 7h.01',
  };
  function svg(name) {
    return `<svg viewBox="0 0 24 24" fill="${name === 'play' ? 'currentColor' : 'none'}" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="${name === 'check' ? 2.7 : 1.75}" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
  }
  const icon = (name) => `<i data-i="${name}">${svg(name)}</i>`;
  $$('[data-i]').forEach((el) => (el.innerHTML = svg(el.dataset.i)));
  const fmt = (x, d = 2) =>
    Number.isFinite(x)
      ? x.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })
      : '—';
  const money = (x, d = 2) => (Number.isFinite(x) ? (x < 0 ? '−$' : '$') + fmt(Math.abs(x), d) : '—');
  const pct = (x, sign = true, d = 2) =>
    Number.isFinite(x) ? (x > 0 && sign ? '+' : '') + fmt(x * 100, d) + '%' : '—';
  const colorVal = (x) => (x > 0 ? 'pos' : x < 0 ? 'neg' : '');
  const signed = (x, s = pct(x)) => `<span class="${colorVal(x)}">${s}</span>`;
  const yesno = (x) => (x === 1 ? '<span class="badge">满足</span>' : x === 0 ? '否' : '—');
  const sideText = (x) => (x === 'buy' ? '买入' : x === 'sell' ? '卖出' : '—');
  const sideTag = (x) =>
    x ? `<span class="token ${x === 'buy' ? 'buy' : 'sell'}"><i class="dot" aria-hidden="true">${x === 'buy' ? 'B' : 'S'}</i>${sideText(x)}</span>` : '—';
  const hue = [
    '#516f8c',
    '#0e6f60',
    '#9e6939',
    '#79618b',
    '#9c526a',
    '#347885',
    '#687c3d',
    '#ab574a',
    '#4c6284',
    '#357f72',
    '#896933',
    '#8a577d',
    '#458457',
    '#b45a61',
    '#7b7436',
    '#537994',
    '#965478',
    '#6c6045',
    '#426d78',
    '#8b6450',
    '#5c648f',
  ];

  const desktop = location.origin === 'https://hengce.localhost' ? window.chrome?.webview : null;
  if (desktop) {
    document.documentElement.classList.add('desktop');
    desktop.addEventListener('message', (e) => {
      if (typeof e.data === 'string' && !e.data.startsWith('feed/')) toast(e.data);
    });
    window.hengceUnsaved = () =>
      dirty ||
      lab.running ||
      composer.changed() ||
      (editor.open && (initialText !== box.value || groupName !== $('ruleName').value));
  }
  let DB = JSON.parse($('market').textContent),
    Hours = JSON.parse($('intraday').textContent);
  if (DB.demo) {
    document.title = 'Fathom · 模拟数据 · 策略回测工作台';
    document.body.dataset.demo = 'true';
    const label = document.querySelector('.tapeLabel');
    label.textContent = '模拟行情';
    label.title = '离线示例使用合成价格、成交量、分红和简化的交易日历';
    label.parentElement.setAttribute('aria-label', label.textContent);
  }
  const { templates, catalog } = QLCatalog;
  const { simulate } = QLEngine;
  const plot = new QLPlot();
  const symbols = ['VOO', 'QQQ', 'BTC'];
  const STORAGE = 'hengce.workspace.1';
  let cfg,
    market,
    groups = [],
    all = [],
    selected = 'g1.0',
    hidden = new Set(),
    tableCSV = null;
  let mode = 'price',
    unit = 'pct',
    period = 'day',
    overlay = 'none',
    sub = 'VOL',
    tab = 'compare';
  const CHART_PREFS = 'hengce.candles.1';
  let redUp = false,
    marks = true;
  try {
    const prefs = JSON.parse(localStorage.getItem(CHART_PREFS));
    redUp = prefs?.redUp === true;
    marks = prefs?.marks !== false;
  } catch {}
  function updateChartPrefs() {
    try {
      localStorage.setItem(CHART_PREFS, JSON.stringify({ redUp, marks }));
    } catch {}
    renderPlot(false);
  }
  let matrixMetric = 'total',
    matrixGroup = '';
  let sortBy = '',
    order = -1,
    page = 0,
    quick = 5,
    chosen = 'QQQ',
    draftCost = null,
    dirty = false,
    toastTimer,
    savedOK = true;
  let seq = 0;
  const ocean = [
    '#91adca',
    '#52ba9c',
    '#caa478',
    '#a899bd',
    '#c28ba0',
    '#7caebf',
    '#a9b582',
    '#ce9077',
    '#8f9fc1',
    '#71b4b2',
    '#b5926e',
    '#b493b3',
    '#7db394',
    '#cd867e',
    '#b5ae7c',
    '#87a6c0',
    '#c08cae',
    '#b0ac98',
    '#94b3b9',
    '#b39283',
    '#9499c3',
  ];
  const palette = (id) => (QLView.dark() ? ocean : hue)[id % hue.length];
  const newID = () => `r${Date.now().toString(36)}${(++seq).toString(36)}`;

  const usingHours = () => cfg?.frequency === 'hour';
  const kind = () => (usingHours() ? '小时线' : '日线');
  const hoursAgo = [7, 30, 90, 365, 0],
    yearsAgo = [1, 3, 5, 10, 0];
  const ranges = new Map();
  const bounds = (symbol, freq = cfg?.frequency || 'day') =>
    freq === 'hour' ? QLFeed.bounds(Hours, symbol) : [DB.assets[symbol][0][0], DB.assets[symbol].at(-1)[0]];
  function ago(s, n, freq = cfg?.frequency || 'day') {
    const [lo, hi] = bounds(s, freq);
    if (!n) return lo;
    const d = new Date(hi),
      month = d.getUTCMonth();
    if (freq === 'hour') d.setUTCDate(d.getUTCDate() - n + 1);
    else {
      d.setUTCFullYear(d.getUTCFullYear() - n);
      if (d.getUTCMonth() !== month) d.setUTCDate(0);
    }
    return [lo, d.toISOString().slice(0, 10)].sort().at(-1);
  }
  function marketFor(s, frequency) {
    const hourly = frequency === 'hour';
    if (
      market?.symbol === s &&
      market.hourly === hourly &&
      market.dataBook === DB &&
      (!hourly || market.hourBook === Hours)
    )
      return market;
    const result = QLIndicators.loadMarket(hourly ? QLFeed.hourView(DB, Hours, s) : DB, s);
    result.dataBook = DB;
    result.hourBook = Hours;
    return result;
  }
  function switchPeriod(value) {
    const freq = value === 'hour' ? 'hour' : 'day';
    if (cfg.frequency === freq) {
      if (period !== value) {
        period = value;
        renderPlot(true);
      }
      return;
    }
    $('frequency').value = cfg.frequency;
    if (dirty && !rerun(false)) return;
    const before = period;
    const s = cfg.symbol;
    ranges.set(s + '/' + cfg.frequency, { start: cfg.start, end: cfg.end, quick });
    const restore = ranges.get(s + '/' + freq);
    const [lo, hi] = bounds(s, freq);
    let start, end;
    if (restore && restore.start >= lo && restore.end <= hi) {
      start = restore.quick === null ? restore.start : ago(s, restore.quick, freq);
      end = restore.quick === null ? restore.end : hi;
    } else if (quick === null && cfg.start >= lo && cfg.end <= hi && cfg.end > cfg.start) {
      start = cfg.start;
      end = cfg.end;
    } else {
      start = ago(s, freq === 'hour' ? 90 : 5, freq);
      end = hi;
    }
    try {
      period = value;
      run({ ...state(), settings: { ...cfg, frequency: freq, start, end } });
      toast(freq === 'hour' ? '已按小时回测，指标周期以小时 K 线根数计' : '已切回日线回测');
    } catch (e) {
      period = before;
      $('frequency').value = cfg.frequency;
      toast(e.message);
    }
  }
  const defaults = () => ({
    schema: 1,
    settings: {
      symbol: 'QQQ',
      frequency: 'day',
      start: ago('QQQ', 5, 'day'),
      end: bounds('QQQ', 'day')[1],
      capital: 10000,
      fee: 0.03,
      slip: 0.02,
      dividends: true,
    },
    groups: [
      { id: 'g1', name: 'MA200 趋势', code: templates[0].code },
      { id: 'g2', name: 'VIX 逆向', code: templates[1].code },
      { id: 'g3', name: '双均线交叉', code: templates[4].code },
    ],
    hidden: [],
    selected: 'g1.0',
  });
  const state = () => ({
    schema: 1,
    settings: cfg,
    groups,
    selected,
    hidden: [...hidden],
    asOf: usingHours() ? market.dates.at(-1) : DB.cutoff,
  });
  const active = () => all.filter((s) => !hidden.has(s.id));
  const current = () => all.find((s) => s.id === selected) || all[0];
  function toast(s) {
    clearTimeout(toastTimer);
    $('toast').textContent = s;
    $('toast').hidden = false;
    toastTimer = setTimeout(() => ($('toast').hidden = true), 3400);
  }
  function saveLocal() {
    try {
      localStorage.setItem(STORAGE, JSON.stringify({ ...state(), follow: quick }));
      savedOK = true;
    } catch {
      savedOK = false;
    }
  }
  function choiceList(items, chosen) {
    return items
      .map(
        ([key, label]) =>
          `<option value="${html(key)}"${key === chosen ? ' selected' : ''}>${html(label)}</option>`,
      )
      .join('');
  }
  const selector = (id, title, items, chosenVal) =>
    `<select id="${id}" aria-label="${html(title)}" title="${html(title)}">${choiceList(items, chosenVal)}</select>`;
  const selectStrategy = (id) =>
    selector(
      id,
      '查看哪条策略',
      all.map((s) => [s.id, s.short || s.name]),
      selected,
    );
  function shortName(name, params, suffix) {
    if (!params.length) return name + suffix;
    const values = params.map((x) => x.slice(x.indexOf('=') + 1)).join('/');
    const brief = name.replace(/多参数$/, '').trim() || name;
    return (brief.length > 8 ? brief.slice(0, 7) + '…' : brief) + ' · ' + values + suffix;
  }

  function run(snapshot, { persist = true, reset = true } = {}) {
    if (
      snapshot?.schema !== 1 ||
      !Array.isArray(snapshot.groups) ||
      !symbols.includes(snapshot.settings?.symbol)
    )
      throw new Error('方案格式不正确');
    if (snapshot.settings.frequency != null && !['day', 'hour'].includes(snapshot.settings.frequency))
      throw new Error('回测频率无效');
    const c = snapshot.settings,
      settings = {
        symbol: c.symbol,
        frequency: c.frequency || 'day',
        start: c.start,
        end: c.end,
        capital: c.capital,
        fee: c.fee,
        slip: c.slip,
        dividends: c.dividends,
      };
    const m = marketFor(c.symbol, settings.frequency);
    const valid = [],
      ids = new Set(),
      results = [
        {
          id: 'hold',
          name: '长期持有',
          color: palette(0),
          description: '基准 · 首根买入',
          out: simulate(m, settings),
        },
      ];
    for (const g of snapshot.groups) {
      if (
        !g ||
        typeof g.id !== 'string' ||
        !/^[a-zA-Z0-9_-]{1,64}$/.test(g.id) ||
        ids.has(g.id) ||
        typeof g.name !== 'string' ||
        !g.name.trim() ||
        g.name.length > 40 ||
        typeof g.code !== 'string'
      )
        throw new Error('策略名称、标识或规则无效');
      ids.add(g.id);
      valid.push({ id: g.id, name: g.name.trim(), code: g.code });
      const plans = QLRules.compile(g.code);
      if (results.length + plans.length > 21)
        throw new Error('工作台最多同时对比 20 条自定义结果，请移除部分规则后再试');
      for (const [j, p] of plans.entries()) {
        const label = p.params.join(' · '),
          description = p.code
            .split('\n')
            .find((x) => x.startsWith('买入:'))
            .slice(4);
        const name = g.name.trim() + (label ? ' · ' + label : '');
        const same = results.filter((x) => x.baseName === name).length;
        results.push({
          id: g.id + '.' + j,
          gid: g.id,
          name: name + (same ? ` (${same + 1})` : ''),
          baseName: name,
          short: shortName(g.name.trim(), p.params, same ? ' (' + (same + 1) + ')' : ''),
          description:
            label ||
            (p.code.split('\n').length > 2
              ? p.code
                  .split('\n')
                  .filter((l) => !l.startsWith('买入:') && !l.startsWith('卖出:'))
                  .map((l) => l.replace(/\s*=\s*/, '='))
                  .join(' · ')
              : description),
          ordinal: j,
          color: palette(results.length),
          out: simulate(m, settings, p),
        });
      }
    }
    cfg = settings;
    market = m;
    groups = valid;
    all = results;
    hidden = new Set(
      results
        .filter((s) => Array.isArray(snapshot.hidden) && snapshot.hidden.includes(s.id))
        .map((s) => s.id),
    );
    if (!active().length) hidden.clear();
    selected = active().find((s) => s.id === snapshot.selected)?.id || active()[0].id;
    if (usingHours()) period = 'hour';
    else if (period === 'hour') period = 'day';
    syncControls();
    if (persist) saveLocal();
    if (pendingBook) queueMicrotask(applyPending);
    page = 0;
    render(reset);
  }

  function configSummary(message = '') {
    const { start, end, capital, fee, slip } = readConfig();
    const size = Number.isFinite(capital) ? capital : 0;
    const abbrev =
      size >= 1000000 && size % 1000000 === 0
        ? '$' + size / 1000000 + 'M'
        : size >= 1000 && size % 1000 === 0
          ? '$' + size / 1000 + 'k'
          : money(capital, size % 1 ? 2 : 0);
    const frequency = usingHours() ? '小时' : '日线';
    const date = (stamp) =>
      stamp
        ? stamp.slice(0, usingHours() || start.slice(0, 7) === end.slice(0, 7) ? 10 : 7).replaceAll('-', '.')
        : '待选';
    const label = `回测设置 · ${chosen} · ${frequency} · ${start} 至 ${end} · 初始资金 ${money(capital)}\n手续费 ${fee}% · 滑点 ${slip}%`;
    const button = $('configButton');
    button.title = label;
    button.setAttribute('aria-label', label);
    button.classList.toggle('changed', dirty);
    button.classList.toggle('longCapital', abbrev.length > 10);
    $('configSummary').innerHTML =
      `<b>${frequency}</b><span class="configDates">${date(start)} – ${date(end)}</span><span class="configCapital">${abbrev}</span>`;
    const note = $('configNote');
    note.textContent =
      message ||
      `单边手续费 ${fee}% · 滑点 ${slip}%` +
        (chosen === 'BTC' ? ' · BTC 使用 UTC' : draftCost.dividends ? ' · 分红再投' : ' · 仅价格收益');
    note.classList.toggle('invalid', !!message);
  }

  // Native popovers handle light dismissal, focus return and Escape. Position
  // against the opener, even in the expanded chart or at high display zoom.
  const flyouts = $$('.flyout');
  function placeFlyout() {
    const panel = flyouts.find((p) => p.matches(':popover-open'));
    if (!panel) return;
    const anchor = document.querySelector(`[popovertarget="${panel.id}"]:not([popovertargetaction])`);
    const r = anchor.getBoundingClientRect();
    if (!r.width || r.bottom < 0 || r.top > innerHeight) return panel.hidePopover();
    const above = r.bottom + panel.offsetHeight + 16 > innerHeight && r.top > innerHeight - r.bottom;
    const x = r.right - panel.offsetWidth;
    const y = above ? r.top - panel.offsetHeight - 8 : r.bottom + 8;
    panel.style.left =
      Math.max(8, Math.min(x, document.documentElement.clientWidth - panel.offsetWidth - 8)) + 'px';
    panel.style.top = Math.max(8, Math.min(y, innerHeight - panel.offsetHeight - 8)) + 'px';
  }
  function dismissFlyout() {
    flyouts.find((p) => p.matches(':popover-open'))?.hidePopover();
  }
  const popSize = new ResizeObserver(placeFlyout);
  // Reposition if quote errors or form feedback change the panel height.
  for (const panel of flyouts) {
    popSize.observe(panel);
    panel.addEventListener('beforetoggle', (e) => {
      const open = e.newState === 'open';
      document
        .querySelector(`[popovertarget="${panel.id}"]:not([popovertargetaction])`)
        .setAttribute('aria-expanded', open);
      if (open) requestAnimationFrame(placeFlyout);
    });
  }
  window.addEventListener('resize', placeFlyout);
  window.addEventListener('scroll', placeFlyout, { passive: true });
  $('strategyMenu').addEventListener('keydown', (e) => {
    if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return;
    e.preventDefault();
    $('newStrategy').showPopover();
    $$('#newStrategy button')
      .at(e.key === 'ArrowDown' ? 0 : -1)
      ?.focus();
  });
  $('newStrategy').addEventListener('keydown', (e) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const choices = $$('#newStrategy button'),
      i = choices.indexOf(e.target);
    const next =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? choices.length - 1
          : (i + (e.key === 'ArrowDown' ? 1 : -1) + choices.length) % choices.length;
    choices[next].focus();
  });
  function syncControls() {
    dirty = false;
    chosen = cfg.symbol;
    const [lo, hi] = bounds(chosen);
    $('start').value = cfg.start;
    $('end').value = cfg.end;
    $('capital').value = cfg.capital;
    draftCost = { fee: cfg.fee, slip: cfg.slip, dividends: cfg.dividends };
    $('frequency').value = cfg.frequency;
    const intervals = usingHours() ? hoursAgo : yearsAgo;
    $('periods').innerHTML = intervals
      .map(
        (n) =>
          '<button type="button" data-years="' +
          n +
          '">' +
          (n ? (usingHours() ? (n === 365 ? '1 年' : n + ' 天') : n + ' 年') : '全部') +
          '</button>',
      )
      .join('');
    quick = intervals.find((n) => ago(chosen, n) === cfg.start && hi === cfg.end) ?? null;
    if (cfg.start === lo && cfg.end === hi) quick = 0;
    $('dirty').hidden = true;
    document.body.classList.toggle('hoursMode', usingHours());
    configSummary();
    showControls();
  }
  function showControls() {
    const [lo, hi] = bounds(chosen);
    for (const id of ['start', 'end']) {
      $(id).min = lo;
      $(id).max = hi;
    }
    $('quoteTape').dataset.selected = chosen;
    $$('[data-symbol]').forEach((el) => {
      const on = el.dataset.symbol === chosen;
      el.classList.toggle('active', on);
      el.setAttribute('aria-pressed', on);
    });
    $$('[data-years]').forEach((el) => el.classList.toggle('active', quick === +el.dataset.years));
  }
  function readConfig() {
    return {
      symbol: chosen,
      frequency: cfg.frequency,
      start: $('start').value,
      end: $('end').value,
      capital: $('capital').valueAsNumber,
      ...draftCost,
    };
  }
  function draft(message = '设置已更改，运行回测后更新图表和表格。', bad = false) {
    dirty = true;
    configSummary(bad ? message : '');
    $('dirty').hidden = false;
    $('dirty').className = bad ? 'bad' : '';
    $('dirty').innerHTML =
      icon('info') + html(message) + `<button class="link" data-do="undo">撤销设置</button>`;
  }
  function rerun(notify = true) {
    try {
      run({ ...state(), settings: readConfig() });
      if (notify) toast(`${cfg.symbol} 回测完成，已计算 ${all.length} 条结果`);
      return true;
    } catch (e) {
      draft(e.message, true);
      return false;
    }
  }
  function switchAsset(s) {
    chosen = s;
    const [lo, hi] = bounds(s);
    if (quick !== null) {
      $('start').value = ago(s, quick);
      $('end').value = hi;
    } else {
      if ($('start').value < lo || $('end').value > hi || $('start').value > hi || $('end').value < lo) {
        showControls();
        draft(`所选日期超出 ${s} 行情范围（${lo} 至 ${hi}），请调整区间或选择快捷年份。`, true);
        return;
      }
    }
    showControls();
    rerun(false);
  }
  function focus(id, scroll = false) {
    if (!all.some((s) => s.id === id)) return;
    selected = id;
    hidden.delete(id);
    page = 0;
    saveLocal();
    render(false);
    if (scroll) $('chartCard').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  function toggle(id) {
    if (hidden.has(id)) hidden.delete(id);
    else if (active().length > 1) hidden.add(id);
    else return toast('至少保留一条可见曲线');
    if (hidden.has(selected)) {
      selected = active()[0].id;
      page = 0;
    }
    saveLocal();
    render(false);
  }

  function showTheme() {
    const dark = QLView.dark();
    $('theme').innerHTML = icon(dark ? 'sun' : 'moon');
    desktop?.postMessage(dark ? 'theme:dark' : 'theme:light');
    $('theme').title = '切换到' + (dark ? '浅色' : '深色') + '模式';
    $('theme').setAttribute('aria-label', $('theme').title);
  }
  function switchTheme() {
    QLView.set(QLView.dark() ? 'light' : 'dark');
    showTheme();
    all.forEach((row, i) => (row.color = palette(i)));
    render(false);
  }
  showTheme();

  function currentRules() {
    const s = current(),
      panel = $('chosenRule');
    const plan = s.out.plan;
    if (!plan) {
      panel.innerHTML = `<div class="row"><b>基准策略</b><button class="link" data-do="baseline">查看说明</button></div><p>区间首根开盘买入，持有到期末。</p>`;
      return;
    }
    const model = QLVisualRules.fromPlan(plan);
    let buy, sell;
    if (model) {
      const sentence = (key) =>
        model[key].rows.map(composer.summaryText).join(model[key].join === 'AND' ? ' 且 ' : ' 或 ');
      buy = sentence('buy') || '空仓时买入';
      sell = sentence('sell') || '不主动卖出';
    } else {
      const lines = plan.code.split('\n');
      buy = lines.find((x) => x.startsWith('买入:'))?.slice(4);
      sell = lines.find((x) => x.startsWith('卖出:'))?.slice(4);
    }
    panel.innerHTML = `<div class="row"><b>所选规则</b><button class="link" data-do="copyConditions" title="单独复制这一组参数，保留原策略">${icon('copy')}${model ? '改条件对比' : '复制公式'}</button></div>
      <p title="${html(buy)}"><span class="pos">买入</span><span>${html(buy)}</span></p>
      <p title="${html(sell)}"><span class="neg">卖出</span><span>${html(sell)}</span></p>`;
  }
  function copyConditions() {
    if (dirty && !rerun(false)) return;
    const s = current();
    if (!s.out.plan) return;
    const model = QLVisualRules.fromPlan(s.out.plan);
    if (model) {
      composer.open(null, { name: '', code: QLVisualRules.encode(model) }, true);
      return;
    }
    openEditor();
    $('ruleName').value = (s.name + ' 副本').slice(0, 40);
    box.value = s.out.plan.code;
    updateCode(true);
    selectCode(box.value.length);
  }

  function performanceStrip() {
    currentRules();
    const s = current(),
      a = s.out.stats,
      base = all[0].out.stats.total;
    const delta = (a.total - base) * 100;
    const comparison = QLView.comparison(a.total, base);
    const bar = (name, number, geom, color) =>
      `<span class="benchRow"><span>${name}</span><i class="benchTrack"><i style="left:${geom.left}%;width:${geom.width}%;background:${color}"></i></i><b>${pct(number)}</b></span>`;
    const cell = (k, title, value, note = '') =>
      `<div class="perfItem ${k}" title="${html(note || title)}"><span>${title}</span><b>${value}</b></div>`;
    const dates = s.out.window.dates;
    const range = dates[0] + ' 至 ' + dates.at(-1);
    const label = `${s.name} · ${range} · 总收益率 ${pct(a.total)}，点击查看详情`;
    const gap = `总收益率 ${pct(a.total)}，长期持有 ${pct(base)}。差值 ${delta > 0 ? '+' : ''}${fmt(delta)} 个百分点`;
    $('performance').innerHTML =
      `<button class="perfFocus perfTotal" data-do="inspect" title="${html(label)}" aria-label="${html(label)}">
        <span><i class="swatch" style="--swatch:${s.color}"></i><em>${html(s.short || s.name)}</em>总收益${icon('right')}</span>
        <b class="${pct(a.total).length >= 10 ? 'longReturn' : ''}">${signed(a.total)}</b></button>` +
      `<div class="comparison" role="img" aria-label="${gap}" title="${gap}" style="--zero:${comparison.zero}%">` +
      bar('策略', a.total, comparison.selected, s.color) +
      bar('持有', base, comparison.baseline, all[0].color) +
      '</div>' +
      cell('perfDD', '最大回撤', pct(a.maxDD)) +
      cell('perfAnnual', '年化收益', pct(a.cagr), '区间不足一年时不显示年化收益') +
      cell('perfSharpe', '夏普比率', fmt(a.sharpe)) +
      `<div class="perfMinor">
        <button class="perfMoney" data-do="inspect" title="期末资金 ${money(a.end)}，查看全区间明细"><span>期末资金</span><b>${money(a.end, a.end >= 1e6 ? 0 : 2)}</b></button>
        <button class="perfTrades" data-do="openTrades" title="查看交易明细"><span>成交笔数</span><b>${fmt(a.fills, 0)} ${icon('right')}</b></button>
      </div>`;
  }

  function riskPlot() {
    const stats = all.map((s) => s.out.stats);
    const scale = QLView.riskScale(stats);
    const tick = (v) => {
      const mag = Math.abs(v) * 100;
      const digits = mag >= 10 || mag === 0 ? 0 : mag < 1 ? 2 : 1;
      return (v < 0 ? '−' : '') + (mag > 9999 ? QLCandles.compact(mag) : fmt(mag, digits)) + '%';
    };
    // Identical backtests share one point. Repeated selection cycles them
    // without moving any point off its true risk and return.
    const groups = new Map();
    for (const s of all) {
      const { x, y } = scale.point(s.out.stats);
      const key = x.toFixed(4) + '/' + y.toFixed(4);
      if (!groups.has(key)) groups.set(key, { x, y, rows: [] });
      groups.get(key).rows.push(s);
    }
    const dots = Array.from(groups.values(), ({ x, y, rows }) => {
      const active = rows.findIndex((s) => s.id === selected);
      const s = rows[Math.max(0, active)];
      const next = rows[(active + 1) % rows.length];
      const a = s.out.stats;
      const more = rows.length > 1 ? ` · ${rows.length} 组重合，点击切换` : '';
      const name = s.name + more;
      const label = `${name}，总收益 ${pct(a.total)}，最大回撤 ${pct(a.maxDD)}`;
      const style = `left:${x}%;top:${y}%;--swatch:${s.color}`;
      return `<button class="riskPoint${rows.length > 1 ? ' stacked' : ''}" style="${style}" data-risk-point="${next.id}" aria-pressed="${active >= 0}" aria-label="${html(label)}">
        <i></i><span hidden>${html(name)}</span><span hidden>收益 ${pct(a.total)}　回撤 ${pct(a.maxDD)}</span></button>`;
    });
    const { minX, minY, maxY, zero } = scale;
    const yTick = (v, y) => `<span class="riskY" style="top:${y}%">${tick(v)}</span>`;
    $('riskPlot').innerHTML = `<div class="riskGrid">
      <div class="riskZero" style="top:${zero}%"></div>
      ${yTick(maxY, 0)}${yTick(minY, 100)}${zero > 20 && zero < 80 ? yTick(0, zero) : ''}
      <span class="riskX left">${tick(minX)}</span><span class="riskX middle">最大回撤</span><span class="riskX right">0%</span>
      ${dots.join('')}</div><div id="riskReadout" hidden></div>`;
  }

  // Several markers may be closer than their 20px hit targets. Select
  // the nearest centre while keeping the true risk/return coordinates.
  function riskAt(e) {
    const target = e.target.closest('[data-risk-point]');
    if (!target || (!e.detail && e.type === 'click')) return target;
    let nearest = target,
      distance = Infinity;
    for (const point of $$('#riskPlot [data-risk-point]')) {
      const r = point.getBoundingClientRect();
      const d = (e.clientX - r.x - r.width / 2) ** 2 + (e.clientY - r.y - r.height / 2) ** 2;
      if (d < distance) {
        nearest = point;
        distance = d;
      }
    }
    return nearest;
  }
  function riskHint(button) {
    const box = $('riskReadout');
    if (!box) return;
    const old = $('riskPlot').querySelector('.reading');
    if (old === button) return;
    old?.classList.remove('reading');
    box.hidden = !button;
    if (!button) return;
    button.classList.add('reading');
    const grid = button.parentElement;
    grid.style.setProperty('--x', button.style.left);
    grid.style.setProperty('--y', button.style.top);
    box.replaceChildren(
      ...Array.from(button.querySelectorAll('span'), (el) => {
        const label = document.createElement('span');
        label.textContent = el.textContent;
        return label;
      }),
    );
    box.classList.toggle('above', parseFloat(button.style.top) > 50);
  }
  // A redraw fires pointerover even under a stationary cursor. Only actual
  // pointer movement should take over a keyboard readout.
  $('riskPlot').addEventListener('pointermove', (e) => riskHint(riskAt(e)));
  $('riskPlot').addEventListener('pointerleave', () => riskHint(null));
  $('riskPlot').addEventListener('focusin', (e) => riskHint(e.target.closest('[data-risk-point]')));
  $('riskPlot').addEventListener('focusout', () => riskHint(null));
  function render(reset) {
    performanceStrip();
    riskPlot();
    const { dates, n } = all[0].out.window;
    $('strategyCount').textContent = all.length;
    $('toggleAll').textContent = hidden.size ? '全部显示' : '只看选中';
    $('strats').innerHTML = all
      .map(
        (
          s,
        ) => `<div class="strat${s.id === selected ? ' focus' : ''}${hidden.has(s.id) ? ' off' : ''}" style="--swatch:${s.color}">
      <button class="check" data-toggle="${s.id}" role="checkbox" aria-checked="${!hidden.has(s.id)}" aria-label="显示 ${html(s.name)} 曲线" title="勾选控制曲线显示">${icon('check')}</button>
      <button class="stratMain" data-focus="${s.id}" aria-pressed="${s.id === selected}" title="${html(s.name + '\n' + s.description + '\n最大回撤 ' + pct(s.out.stats.maxDD))}"><span class="stratLine"><b>${html(s.short || s.name)}</b>${signed(s.out.stats.total)}</span>
        <span class="railStats">${QLView.spark(s.out.equity)}</span></button>
      ${s.gid ? `<button class="icon" data-edit="${s.gid}" data-variant="${s.ordinal}" title="编辑策略与参数组" aria-label="编辑 ${html(s.name)}">${icon('edit')}</button>` : `<button class="icon lock" data-do="baseline" title="基准策略说明" aria-label="基准策略说明">${icon('lock')}</button>`}
    </div>`,
      )
      .join('');
    $('runContext').textContent =
      `${cfg.symbol}  ·  ${dates[0]} — ${dates.at(-1)}  ·  ${n.toLocaleString('en-US')} 根${kind()}  ·  单边手续费 ${cfg.fee}%  ·  滑点 ${cfg.slip}%  ·  ${cfg.symbol === 'BTC' ? 'UTC' : cfg.dividends ? '分红再投' : '仅价格收益'}  ·  ${savedOK ? '本机自动保存' : '请手动导出方案'}`;
    renderPlot(reset);
    renderTable();
  }

  function renderPlot(reset = true) {
    const price = mode === 'price';
    $$('[data-view]').forEach((b) => {
      b.classList.toggle('active', b.dataset.view === mode);
      b.setAttribute('aria-pressed', b.dataset.view === mode);
    });
    const s = current(),
      vis = active(),
      heading = $('chartHeading');

    const opt = $('chartOptions');
    const hourly = usingHours(),
      win = s.out.window;
    const open = hourly ? Hours[cfg.symbol].active : null;
    const currentBar =
      hourly &&
      open &&
      open[1] > QLFeed.sec() &&
      win.last === market.length - 1 &&
      (QLFeed.day(open[0]) <= cfg.end || quick !== null)
        ? open
        : null;

    const note = $('hourNote');
    note.hidden = !hourly;
    if (hourly) {
      const noVix = !Number.isFinite(market.fields.VIX[win.first]);
      const zone = cfg.symbol === 'BTC' ? 'UTC' : '纽约时间 ET';
      note.title =
        `小时回测 · ${zone} · 最后已收盘 K 线起于 ${win.dates.at(-1)}` +
        (currentBar && price ? ' · 末根未收盘，不计入回测' : '');
      note.innerHTML =
        `<span>${zone}</span>` +
        (currentBar && price ? '<span class="formingHint">末根未收盘</span>' : '') +
        (win.gaps.length ? `<button class="gapFlag" data-do="gaps">缺 ${win.gaps.length} 根</button>` : '') +
        (noVix ? '<button class="gapFlag" data-do="gaps">部分时段无 VIX</button>' : '');
    }

    $('candleTools').hidden = $('lastBars').hidden = $('jumpDay').hidden = !price;
    $('chartCard').classList.toggle('isPrice', price);
    if (price) {
      opt.innerHTML = '';
      $$('[data-period]').forEach((b) => {
        const active = b.dataset.period === period;
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', String(active));
        if (!active && b.classList.contains('aggregated')) {
          b.classList.remove('aggregated');
          b.textContent = { hour: '1H', day: '日', week: '周', month: '月' }[b.dataset.period];
        }
      });
      $('markToggle').setAttribute('aria-pressed', String(marks));
      $('markToggle').title =
        `${s.name} · 蓝框 B 买入，琥珀框 S 卖出。${s.gid ? (hourly ? '小时信号，下一根开盘成交。' : '日线信号，次日开盘成交。') : '首根开盘买入。'}`;
      const colors = QLCandles.colors(redUp);
      $('colorToggle').innerHTML =
        `<span style="color:${colors.up}">${redUp ? '红' : '绿'}涨</span><span style="color:${colors.down}">${redUp ? '绿' : '红'}跌</span>`;
      $('colorToggle').setAttribute(
        'aria-label',
        redUp ? '红涨绿跌，点按切换为绿涨红跌' : '绿涨红跌，点按切换为红涨绿跌',
      );

      if (!$('overlay')) {
        $('indicatorFields').innerHTML =
          '<label class="flyRow">主图' +
          selector(
            'overlay',
            '叠加指标',
            [
              ['rule', '随策略'],
              ['ma', 'MA20 / 200'],
              ['ema', 'EMA12 / 26'],
              ['boll', '布林带'],
              ['none', '纯 K 线'],
            ],
            overlay,
          ) +
          '</label><label class="flyRow">副图' +
          selector(
            'subchart',
            '副图',
            [
              ['auto', '自动副图'],
              ['VOL', '成交量'],
              ['VIX', 'VIX'],
              ['RSI', 'RSI(14)'],
              ['none', '无副图'],
            ],
            sub,
          ) +
          '</label>';
      }
      $('overlay').title = hourly ? '叠加小时指标' : '叠加日线指标，周月模式取各组末日的值';
      $('overlay').value = overlay;
      $('subchart').value = sub;
      $('indicatorButton').classList.toggle('hasOverlay', overlay !== 'none' || sub !== 'VOL');
      $('indicatorButton').title =
        `指标与图表设置 · ${$('overlay').selectedOptions[0].text} / ${$('subchart').selectedOptions[0].text}`;
    } else {
      opt.innerHTML =
        `<b class="smallText">${cfg.symbol}</b>` +
        (mode === 'return'
          ? `<div class="seg" aria-label="纵轴单位"><button data-unit="pct" class="${unit === 'pct' ? 'active' : ''}">收益率</button><button data-unit="amount" class="${unit === 'amount' ? 'active' : ''}">资金</button></div>`
          : '<span class="muted smallText">· 逐根回撤</span>');
    }
    heading.className = 'chartHeading' + (vis.length > 5 ? ' compact' : '');
    if (!price)
      heading.innerHTML = vis
        .map((row) => {
          const a = row.out.stats,
            chosen = selected === row.id;
          const value = mode === 'draw' ? pct(a.maxDD) : unit === 'amount' ? money(a.end, 0) : pct(a.total);
          return `<button class="legend${chosen ? ' active' : ''}" style="--swatch:${row.color}" data-focus="${row.id}" aria-pressed="${chosen}" title="${html(row.name)} · ${mode === 'draw' ? '全区间最大回撤' : '全区间期末表现'}"><span><i class="swatch"></i><em>${html(row.short || row.name)}</em></span><b>${value}</b></button>`;
        })
        .join('');
    const ruleText = s.out.plan?.code || '';
    const aux =
      sub === 'auto'
        ? /VIX|恐慌指数|波动率指数/i.test(ruleText)
          ? 'VIX'
          : /RSI|相对强弱/i.test(ruleText)
            ? 'RSI'
            : 'VOL'
        : sub;
    plot.update(
      {
        market,
        focus: s,
        series: vis,
        mode,
        unit,
        period,
        overlay,
        sub: aux,
        currentBar,
        redUp,
        marks,
        onPrice: (r, lines, hovering, stride) => {
          const colors = QLCandles.colors(redUp);
          const col = hovering ? QLCandles.tone(r, colors) : 'var(--ink)';
          const when = r.start === r.date ? r.date : `${r.start} — ${r.date}`;
          const move = Number.isFinite(r.prev) ? r.c / r.prev - 1 : NaN;
          const count = r.count || 1;
          const stamp =
            `${when}${hourly ? ' ' + QLFeed.zone(cfg.symbol) + (r.start === r.date ? ' 起' : '') : ''}` +
            (hovering && stride > 1 ? ` · ${count} 根${count > 1 ? '合成' : ''}` : '');
          const changeLabel = hovering && count > 1 ? '较组前收' : '较前收';
          const change = Number.isFinite(move)
            ? `<span class="changeDay" style="color:${move > 0 ? colors.up : move < 0 ? colors.down : colors.flat}">${pct(move)} <small>${changeLabel}</small></span>`
            : '';
          const pairs = hovering
            ? [
                ['开', r.o],
                ['高', r.h],
                ['低', r.l],
              ]
            : [];
          const unitLabel = { hour: '小时', day: '日', week: '周', month: '月' }[period];
          pairs.push([r.forming ? '未收盘' : hovering ? '收盘' : unitLabel + '收盘', r.c]);
          const value = pairs
            .map(
              ([label, val], i) =>
                `<span class="priceValue">${label}<b ${i === pairs.length - 1 ? `style="color:${col}"` : ''}>${fmt(val)}</b></span>`,
            )
            .join('');
          const ohlc = `<div class="priceLine"><strong>${cfg.symbol}</strong>${value}${change}<span class="candleDate">${stamp}</span></div>`;
          let detail = '';
          if (hovering) {
            const auxLine = ['VIX', 'RSI'].includes(aux)
              ? `<span>${aux === 'RSI' ? 'RSI(14)' : aux} <b>${fmt(r.aux)}</b></span>`
              : '';
            detail =
              `<div class="priceLine quoteDetails"><span>成交量 <b>${QLCandles.compact(r.v)}</b></span>${auxLine}` +
              lines
                .map(
                  (l, i) =>
                    `<span style="color:${l.color}">${html(l.name.replace('(CLOSE, ', '('))} ${fmt(r.lines[i])}</span>`,
                )
                .join('') +
              (r.forming ? '<span>未计入回测</span>' : '') +
              '</div>';
          }
          const markup = ohlc + detail;
          if (heading.dataset.prev !== markup || !heading.querySelector('.priceLine')) {
            heading.innerHTML = markup;
            heading.dataset.prev = markup;
          }
        },
      },
      reset,
    );
  }
  const columns = [
    ['name', '策略'],
    ['end', '期末资金 ($)'],
    ['total', '总收益率'],
    ['cagr', '年化收益'],
    ['maxDD', '最大回撤'],
    ['sharpe', '夏普比率'],
    ['exposure', '持仓占比'],
    ['fills', '成交笔数'],
    ['winRate', '平仓胜率'],
  ];
  const columnInfo = {
    name: '点击策略名称选中它',
    end: '末日收盘按市值计，不强制平仓',
    total: '期末资金 / 初始资金 − 1',
    cagr: '按实际日历天数复合年化，不足一年不展示',
    maxDD: '每根 K 线收盘资金相对历史峰值的最深跌幅，包含初始本金',
    sharpe: '每根 K 线收益均值 / 收益样本标准差 × 年化因子，假设无风险利率为 0',
    exposure: '收盘持仓的 K 线占比',
    fills: '买入和卖出分别计一笔',
    winRate: '扣费后盈利的已平仓轮次占比，未平仓不计入',
  };
  function nameCell(s) {
    return `<button class="rowName" data-focus="${s.id}" style="--swatch:${s.color}" title="${html(s.name)}"><i class="dot"></i><em>${html(s.name)}</em>${!s.gid ? '<span class="chip">基准</span>' : ''}${hidden.has(s.id) ? '<span class="chip">已隐藏</span>' : ''}</button>`;
  }
  const table = (head, body, cls = '') =>
    `<table class="${cls}"><thead><tr>${head.map((s) => `<th>${s}</th>`).join('')}</tr></thead><tbody>${body.join('')}</tbody></table>`;
  const row = (values, attr = '') => `<tr ${attr}>${values.map((s) => `<td>${s}</td>`).join('')}</tr>`;
  function displayCell(s, key) {
    const v = s.out.stats[key];
    switch (key) {
      case 'name':
        return nameCell(s);
      case 'end':
        return `<span class="bold">${fmt(v)}</span>`;
      case 'total':
        return `<span class="bold ${colorVal(v)}">${pct(v)}</span>`;
      case 'cagr':
        return pct(v);
      case 'maxDD':
        return signed(v);
      case 'sharpe':
        return fmt(v);
      case 'exposure':
      case 'winRate':
        return pct(v, false, 1);
      case 'fills':
        return `<button class="link" data-log="${s.id}" title="查看交易明细">${v}</button>`;
    }
  }
  function renderTable() {
    $$('[data-tab]').forEach((el) => {
      el.classList.toggle('active', el.dataset.tab === tab);
      el.setAttribute('aria-pressed', el.dataset.tab === tab);
    });
    const s = current(),
      out = s.out,
      st = out.stats,
      w = out.window;
    $('resultSelect').innerHTML = ['compare', 'years'].includes(tab) ? '' : selectStrategy('resultStrategy');
    const target = $('table'),
      info = $('detail'),
      foot = $('tableFoot');
    info.innerHTML = '';
    foot.innerHTML = '';
    target.classList.remove('muted');
    if (tab === 'matrix') {
      renderMatrix(target, info, foot);
      return;
    }
    if (tab === 'compare') {
      $('resultSelect').innerHTML =
        '<button data-do="split" class="subtle">' + icon('layers') + '分段复验</button>';
      const ranking = all.slice();
      if (sortBy)
        ranking.sort((a, b) => {
          if (sortBy === 'name') return order * a.name.localeCompare(b.name, 'zh-CN');
          const x = a.out.stats[sortBy],
            y = b.out.stats[sortBy];
          return x == null ? (y == null ? 0 : 1) : y == null ? -1 : order * (x - y);
        });
      const heading = columns.map(
        ([key, label]) =>
          `<button data-sort="${key}" class="${sortBy === key ? 'sorted' : ''}" title="${columnInfo[key]}">${label}${icon(sortBy === key ? (order === 1 ? 'up' : 'down') : 'sort')}</button>`,
      );
      target.innerHTML = table(
        heading,
        ranking.map((item) =>
          row(
            columns.map(([key]) => displayCell(item, key)),
            `class="clickable ${item.id === selected ? 'selected' : ''}" data-selectrow="${item.id}"`,
          ),
        ),
      );
      const extra = [
        ['profit', '净收益($)'],
        ['volatility', '年化波动率'],
        ['rounds', '平仓轮次'],
        ['fees', '手续费($)'],
        ['slip', '滑点成本($)'],
        ['dividends', '分红($)'],
      ];
      tableCSV = [
        [...columns, ...extra].map((x) => x[1]),
        ...ranking.map((item) => [
          item.name,
          ...[...columns.slice(1), ...extra].map(([k]) => item.out.stats[k]),
        ]),
      ];
      const notice = all.some((x) => x.gid && !x.out.stats.fills)
        ? '<span class="chip warn">有策略未成交，可查看信号核对</span>'
        : '';
      foot.innerHTML = `<span>勾选控制曲线显示，点击成交笔数可查交易。${w.days < 365 ? '不足一年不展示年化收益。' : ''}</span>${notice}<span class="push"></span><button class="link" data-do="metrics">指标口径 ${icon('right')}</button>`;
    } else if (tab === 'years') {
      const years = Object.keys(out.periods).reverse();
      const head = ['年度', ...all.map((a) => html(a.name))];
      target.innerHTML = table(
        head,
        years.map((year) => {
          const p = out.periods[year];
          const partial = p.first.slice(5) > '01-07' || p.end.slice(5) < '12-24';
          return row([
            `<span title="${p.first} — ${p.end}">${year}</span> ${partial ? '<span class="chip">部分</span>' : ''}`,
            ...all.map((a) => signed(a.out.periods[year].return)),
          ]);
        }),
      );
      tableCSV = [
        ['年度', '实际首日', '实际末日', ...all.map((a) => a.name)],
        ...years.map((y) => [
          y,
          out.periods[y].first,
          out.periods[y].end,
          ...all.map((a) => a.out.periods[y].return),
        ]),
      ];
      foot.textContent =
        '按上年末资金计算各年收益，首年以初始资金为基准。首尾年份可能只覆盖所选区间的一部分。';
    } else if (tab === 'months') {
      const months = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));
      const years = Object.keys(out.periods).reverse();
      const head = ['年份', ...months.map((m) => m + ' 月'), '年内累计'];
      const values = (y) => months.map((m) => out.monthly[y + '-' + m]?.return);
      tableCSV = [head, ...years.map((y) => [y, ...values(y), out.periods[y].return])];
      target.innerHTML = table(
        head,
        years.map(
          (y) =>
            `<tr><td>${y}</td>${values(y)
              .map((v) =>
                !Number.isFinite(v)
                  ? '<td>—</td>'
                  : `<td style="background:color-mix(in srgb, var(--${v >= 0 ? 'green' : 'red'}) ${Math.min(24, 3 + Math.abs(v) * 142)}%, transparent)" class="${colorVal(v)}">${pct(v, false, 1)}</td>`,
              )
              .join('')}<td class="bold">${signed(out.periods[y].return)}</td></tr>`,
        ),
        'months',
      );
      foot.textContent = '每格为所选区间内该月的复合收益。空仓的完整月份为 0%，没有数据的月份以横线表示。';
    } else renderLog(s, target, info, foot);
  }

  function renderMatrix(target, info, foot) {
    const variants = groups.filter((g) => all.some((x) => x.gid === g.id && x.out.plan.params.length));
    const metrics = [
      ['total', '总收益率'],
      ['cagr', '年化收益'],
      ['maxDD', '最大回撤'],
      ['sharpe', '夏普比率'],
      ['end', '期末资金'],
      ['exposure', '持仓占比'],
      ['fills', '成交笔数'],
      ['winRate', '平仓胜率'],
    ];
    if (!variants.length) {
      $('resultSelect').innerHTML = '';
      target.innerHTML = `<div class="matrixEmpty"><div><b>同一条规则，一次对比多组参数</b><p>点「选择参数」试算不同数值，或用公式模板比较多个参数的组合。</p></div>
        <button class="btn sm accent" data-do="composeMulti">选择参数</button><button class="btn sm" data-preset="2">试试 3 组均线</button><button class="btn sm" data-preset="3">试试 6 组 VIX</button></div>`;
      tableCSV = [['尚未添加参数组']];
      foot.textContent = '可比较一个参数或多个参数的组合。模板会先在编辑器打开，确认后才加入回测。';
      return;
    }
    if (!variants.some((g) => g.id === matrixGroup)) matrixGroup = variants[0].id;
    const rows = all.filter((x) => x.gid === matrixGroup);
    const nameOf = (s) => s.out.plan.params.map((t) => t.split('=')[0]),
      vals = (s) => s.out.plan.params.map((t) => t.split('=')[1]);
    const names = nameOf(rows[0]),
      double = names.length >= 2;
    const colValues = [...new Set(rows.map((s) => vals(s).at(-1)))];
    const rowValues = [...new Set(rows.map((s) => vals(s).slice(0, -1).join(' / ')))];
    const value = (s) => s.out.stats[matrixMetric],
      fmtValue = (v) =>
        matrixMetric === 'end'
          ? money(v)
          : matrixMetric === 'sharpe'
            ? fmt(v)
            : matrixMetric === 'fills'
              ? fmt(v, 0)
              : pct(v, !['exposure', 'winRate'].includes(matrixMetric));
    const values = rows.map(value).filter(Number.isFinite),
      hi = Math.max(...values),
      lo = Math.min(...values);
    const colTitle = names.at(-1),
      metric = metrics.find((m) => m[0] === matrixMetric)[1];
    $('resultSelect').innerHTML =
      selector(
        'groupSelect',
        '多参数规则',
        variants.map((g, j) => [g.id, j + 1 + '. ' + g.name]),
        matrixGroup,
      ) +
      ' ' +
      selector('metricSelect', '比较指标', metrics, matrixMetric);
    info.innerHTML =
      `<div class="details"><strong>${rows.length} 组参数</strong><span>指标<b>${metric}</b></span><span>同期长期持有<b>${fmtValue(value(all[0]))}</b></span>` +
      (values.length
        ? `<span>范围<b>${fmtValue(lo)} 至 ${fmtValue(hi)}</b></span>`
        : '<span>本区间该指标不可用</span>') +
      `<button class="link" data-edit="${matrixGroup}">${icon('edit')} 修改参数</button></div>`;
    const first = double ? names.slice(0, -1).join(' / ') + ' ↓' : metric;
    const heads = [html(first), ...colValues.map((v) => html(colTitle + ' = ' + v))];
    const body = rowValues.map((rv) => {
      const cells = colValues.map((cv) => {
        const s = rows.find((x) => vals(x).at(-1) === cv && vals(x).slice(0, -1).join(' / ') === rv);
        if (!s) return '—';
        const v = value(s),
          level = Number.isFinite(v) ? (hi === lo ? 0.45 : (v - lo) / (hi - lo)) : 0;
        const fill = !Number.isFinite(v)
          ? 'var(--subtleSurface)'
          : `color-mix(in srgb, var(--green) ${5 + 22 * level}%, transparent)`;
        return `<button class="matrixCell${s.id === selected ? ' picked' : ''}" style="background:${fill}" data-matrix-cell="${s.id}" title="${html(s.name)}"><i class="dot" style="--swatch:${s.color}"></i>${fmtValue(v)}</button>`;
      });
      return row([html(double ? rv : metric), ...cells]);
    });
    target.innerHTML = table(heads, body, 'matrix');
    foot.innerHTML =
      '<span>颜色越深，所选指标的数值越大。点击单元格可核对完整规则。结果为区间内历史模拟，建议换一段日期复验。</span>';
    tableCSV = [
      ['规则', ...names, ...metrics.map((x) => x[1])],
      ...rows.map((s) => [
        groups.find((g) => g.id === matrixGroup).name,
        ...vals(s),
        ...metrics.map(([key]) => s.out.stats[key]),
      ]),
    ];
  }
  function renderLog(s, target, info, foot) {
    const out = s.out,
      { stats: st, window: w } = out;
    const isTrade = tab === 'trades',
      N = isTrade ? out.trades.length : w.n;
    const limit = 15,
      count = Math.ceil(N / limit);
    page = Math.min(Math.max(0, page), Math.max(0, count - 1));
    const dates = w.dates,
      F = market.fields,
      allTrades = new Map(out.trades.map((t) => [t.idx, t]));
    const go = (j, label) =>
      `<button class="link" data-locate="${j}" title="在 K 线上定位">${label}</button>`;
    let header, body, details, note;
    const indices = Array.from(
      { length: Math.min(limit, N - page * limit) },
      (_, i) => N - 1 - page * limit - i,
    );
    if (isTrade) {
      details = [
        ['净收益', money(st.profit)],
        ['已平仓', st.rounds + ' 轮'],
        ['手续费', money(st.fees)],
        ['滑点成本', money(st.slip)],
        ['分红', money(st.dividends)],
        ['期末', st.held ? '持仓' : '空仓'],
      ];
      header = [
        usingHours() ? '成交时间 ' + QLFeed.zone(cfg.symbol) : '成交日期',
        usingHours() ? '信号 K 线' : '信号日',
        '方向',
        '开盘价',
        '成交价',
        '成交数量',
        '手续费 ($)',
        '成交金额 ($)',
        '平仓盈亏 ($)',
        '本轮收益',
      ];
      body = indices.map((i) => {
        const t = out.trades[i];
        return row([
          go(t.idx, t.date),
          t.signalDate
            ? `<button class="link" data-trace="${t.idx - 1}" title="核对信号条件">${t.signalDate}</button>`
            : '区间首根',
          sideTag(t.side),
          fmt(t.open),
          fmt(t.price, 4),
          fmt(t.qty, 6),
          fmt(t.fee),
          fmt(t.gross),
          signed(t.profit, fmt(t.profit)),
          signed(t.rate),
        ]);
      });
      tableCSV = [
        ['策略', ...header, '滑点成本 ($)', '信号 K 线 VIX', '持仓根数'],
        ...out.trades.map((t) => [
          s.name,
          t.date,
          t.signalDate,
          sideText(t.side),
          t.open,
          t.price,
          t.qty,
          t.fee,
          t.gross,
          t.profit,
          t.rate,
          t.slip,
          t.vix,
          t.heldBars,
        ]),
      ];
      note = '点成交时间定位 K 线，点信号时间核对触发条件。分红再投不计作策略成交。';
    } else {
      details = [
        ['可判定买入', s.gid ? `${st.validBuy} / ${w.n}` : '基准'],
        ['同时触发', st.conflicts + ' 次'],
        ['末根待执行', sideText(st.next)],
      ];
      if (s.gid && st.validBuy === 0) details.push(['提示', '检查指标周期和缺值']);
      const indicators = out.tracked.slice(0, 4);
      header = [
        '日期',
        '收盘价',
        'VIX',
        ...indicators.map((t) => html(t.name.replace('(CLOSE, ', '('))),
        '买入条件',
        '卖出条件',
        '本根成交',
        '收盘持仓',
        '收盘资金 ($)',
      ];
      body = indices.map((j) => {
        const i = w.first + j,
          held = out.position[j],
          u = allTrades.get(j);
        return row([
          go(j, dates[j]),
          fmt(F.CLOSE[i]),
          `<span title="VIX 日期 ${market.vixDays[i]}">${fmt(F.VIX[i])}${F.VIX_NEW[i] ? '' : ' *'}</span>`,
          ...indicators.map((t) => fmt(t.values[i], 4)),
          s.gid
            ? `<button class="link audit" data-trace="${j}" title="查看信号详情">${yesno(out.buySignal[j])} ${icon('search')}</button>`
            : '—',
          yesno(out.sellSignal[j]),
          sideTag(u?.side),
          held ? '持有' : '空仓',
          fmt(out.equity[j]),
        ]);
      });
      tableCSV = [
        [
          '策略',
          usingHours() ? '开盘时间 ' + QLFeed.zone(cfg.symbol) : '日期',
          '开盘价',
          '最高价',
          '最低价',
          '收盘价',
          '成交量',
          '分红/份',
          'VIX',
          'VIX 日期',
          ...out.tracked.map((t) => t.name),
          '买入条件',
          '卖出条件',
          '成交',
          '持仓',
          '收盘资金 ($)',
          usingHours() ? '每根收益率' : '日收益率',
          '回撤',
        ],
        ...dates.map((date, j) => {
          const i = w.first + j;
          return [
            s.name,
            ...market.bars[i],
            F.VIX[i],
            market.vixDays[i],
            ...out.tracked.map((t) => t.values[i]),
            out.buySignal[j],
            out.sellSignal[j],
            sideText(allTrades.get(j)?.side),
            out.position[j],
            out.equity[j],
            out.returns[j],
            out.drawdown[j],
          ];
        }),
      ];
      note = '收盘条件在下一根开盘执行。* 表示沿用前值，横线表示无值或不适用。';
    }
    info.innerHTML = `<div class="details">${details.map(([k, v]) => `<span>${k}<b>${html(v)}</b></span>`).join('')}<button class="link" data-do="inspect">查看规则</button></div>`;
    target.innerHTML = N
      ? table(header, body)
      : '<div class="empty">区间内没有成交。可到「信号核对」查看指标历史和触发条件。</div>';
    foot.innerHTML =
      `<span>${note}</span><span class="push"></span>` +
      (count > 1
        ? `<span>共 ${N} 条</span><button class="icon" data-page="-1" aria-label="上一页" ${page ? '' : 'disabled'}>${icon('left')}</button>` +
          selector(
            'goPage',
            '跳转页码',
            Array.from({ length: count }, (_, j) => [String(j), `${j + 1} / ${count}`]),
            String(page),
          ) +
          `<button class="icon" data-page="1" aria-label="下一页" ${page === count - 1 ? 'disabled' : ''}>${icon('right')}</button>`
        : '');
  }
  const dialog = $('modal'),
    editor = $('editor'),
    box = $('ruleCode');
  let editing = null,
    initialText = '',
    groupName = '',
    targetField = box,
    category = '全部',
    picker = 'indicators',
    pendingCheck = 0;
  const blank = '买入: \n卖出: ';
  function modal(title, body, footer = '') {
    $('modalTitle').textContent = title;
    $('modalBody').innerHTML = body;
    $('modalFoot').innerHTML = footer;
    if (!dialog.open) dialog.showModal();
    $('modalBody').scrollTop = 0;
  }
  const cancel = '<button class="btn" data-do="closeModal">取消</button>';
  const modalOK = (act, label) => `<button class="btn primary" data-do="${act}">${label}</button>`;
  function openEditor(id = null, templatesFirst = false) {
    if (dirty && !rerun(false)) return;
    const g = groups.find((x) => x.id === id);
    editing = g?.id || null;
    $('editorTitle').textContent = g ? '编辑规则' : '新建规则';
    $('editorContext').textContent = cfg.symbol + ' · ' + kind();
    $('ruleName').value = groupName = g?.name || '';
    box.value = initialText = g?.code || blank;
    $('deleteGroup').hidden = !editing;
    $('copyRule').hidden = !editing;
    $('search').value = '';
    $('lhs').value = 'CLOSE';
    $('rhs').value = 'MA(200)';
    $('operator').value = '>';
    $('join').value = '且';
    category = '全部';
    $('catalogCount').textContent = catalog.length;
    $('ops').innerHTML = [
      '>',
      '<',
      '>=',
      '<=',
      '==',
      '且',
      '或',
      '( )',
      '上穿',
      '下穿',
      '+',
      '−',
      '×',
      '/',
      '%',
    ]
      .map((op) => `<button data-op="${html(op)}" type="button">${html(op)}</button>`)
      .join('');
    changePicker(templatesFirst ? 'templates' : 'indicators');
    editor.showModal();
    document.querySelector('.codeArea').scrollTop = 0;
    document.querySelector('.editorBody').scrollTop = 0;
    selectCode(g ? box.value.length : 4);
    updateCode(true);
  }
  function selectCode(pos, end = pos) {
    targetField = box;
    box.focus({ preventScroll: true });
    box.setSelectionRange(pos, end);
  }
  function updateCode(now = false) {
    $('lineNumbers').textContent = box.value
      .split('\n')
      .map((s, i) => i + 1)
      .join('\n');
    $('lineNumbers').scrollTop = box.scrollTop;
    clearTimeout(pendingCheck);
    if (now) checkCode();
    else pendingCheck = setTimeout(checkCode, 200);
  }
  function checkCode() {
    const label = $('check'),
      save = $('saveRule');
    save.disabled = false;
    save.textContent = editing ? '保存并回测' : '加入并回测';
    if (box.value.trim() === blank.trim() || !box.value.trim()) {
      label.className = '';
      label.innerHTML = '写下买入和卖出条件，或从「规则模板」开始。';
      return false;
    }
    try {
      const rules = QLRules.compile(box.value);
      const others = all.filter((x) => x.gid && x.gid !== editing).length;
      if (others + rules.length > 20) throw new Error(`将超过 20 条自定义结果，当前还能放 ${20 - others} 条`);
      label.className = 'good';
      const message =
        rules.length > 1
          ? `将生成 ${rules.length} 组参数，各自独立回测`
          : '将生成 1 条策略 · 收盘判断，下一根开盘执行';
      label.innerHTML = `<div class="row">${icon('check')}语法通过，${message}</div>`;
      if (rules.length > 1)
        save.textContent = (editing ? '保存并回测' : '加入并回测') + ' ' + rules.length + ' 组';
      return true;
    } catch (e) {
      label.className = 'bad';
      label.innerHTML = `<div class="row">${icon('info')}${html(e.message)}</div>`;
      return false;
    }
  }

  function changePicker(which) {
    picker = which;
    $('search').value = '';
    category = '全部';
    $('search').placeholder = picker === 'indicators' ? '搜索指标，如 均线、RSI' : '搜索规则模板';
    $$('[data-pick]').forEach((el) => el.classList.toggle('active', el.dataset.pick === picker));
    renderChoices();
  }
  function explain(item) {
    if (!item) return ($('explain').textContent = '没有找到结果，可试试其他关键词。');
    if (picker === 'templates')
      $('explain').innerHTML =
        `<strong>${html(item.name)}</strong><p>${html(item.desc)}。点击将规则填入编辑区。</p>`;
    else $('explain').innerHTML = `<code>${html(item.code)}</code><p>${html(item.info)}</p>`;
  }
  function renderChoices() {
    const term = $('search').value.trim().toLowerCase();
    const isLib = picker === 'indicators';
    $('cats').hidden = !isLib;
    $('cats').innerHTML = isLib
      ? ['全部', ...new Set(catalog.map((x) => x.category))]
          .map((c) => `<button class="${category === c ? 'active' : ''}" data-cat="${c}">${c}</button>`)
          .join('')
      : '';
    const source = isLib ? catalog : templates;
    const items = source.filter((x) => {
      const alias = isLib
        ? [...QLCatalog.aliases.entries()]
            .filter(([, v]) => v === x.id)
            .map(([k]) => k)
            .join(' ')
        : '';
      return (
        (!isLib || category === '全部' || category === x.category) &&
        [x.code, x.title, x.id, x.name, x.desc, alias].join(' ').toLowerCase().includes(term)
      );
    });
    $('choices').innerHTML =
      items
        .map((x) =>
          isLib
            ? indicatorRow(x, source.indexOf(x))
            : `<button class="pickRow template" data-item="${source.indexOf(x)}"><span>${html(x.name)}<small>${html(x.desc)}</small></span>${icon('right')}</button>`,
        )
        .join('') || '<div class="empty">没有匹配的项目</div>';
    $('choices').scrollTop = 0;
    explain(items[0]);
  }

  function indicatorRow(x, j) {
    const custom = x.code.includes('(') && !x.code.includes('()');
    return (
      `<div class="pickWrap"><button class="pickRow" data-item="${j}" title="${html(x.code + ' · ' + x.info)}"><code>${html(x.id)}</code><span>${html(x.title)}</span>${icon('plus')}</button>` +
      (custom
        ? `<button class="icon tune" data-configure="${j}" title="调整 ${x.id} 参数" aria-label="调整 ${x.id} 参数">${icon('sliders')}</button>`
        : '') +
      '</div>'
    );
  }
  let formulaBuilder = null;
  function customize(j) {
    const item = catalog[j],
      id = item.id;
    const inner = item.code.slice(item.code.indexOf('(') + 1, -1),
      args = [];
    let part = '',
      depth = 0;
    for (const char of inner) {
      if (char === ',' && !depth) {
        args.push(part.trim());
        part = '';
        continue;
      }
      if (char === '(') depth++;
      if (char === ')') depth--;
      part += char;
    }
    args.push(part.trim());
    let names = ['周期（根）'],
      source = null,
      firstValue = '';
    if (['MA', 'WMA', 'EMA', 'RSI', 'STD', 'ROC', 'MOM', 'HHV', 'LLV'].includes(id)) {
      firstValue = id === 'HHV' ? 'HIGH' : id === 'LLV' ? 'LOW' : 'CLOSE';
      if (args.length === 1) args.unshift('CLOSE');
      names = ['数据序列', '周期（根）'];
      source = ['CLOSE', 'OPEN', 'HIGH', 'LOW', 'VIX', 'VOL', 'RET'].map((s) => [
        s,
        s + ' · ' + QLCatalog.fields.get(s).title,
      ]);
    } else if (['BOLL_UP', 'BOLL_LOW'].includes(id)) names = ['周期（根）', '标准差倍数'];
    else if (['DEA', 'DIF', 'HIST'].includes(id)) names = ['快线周期', '慢线周期', '平滑周期'];
    else if (['REF', 'SUM'].includes(id)) names = ['表达式', id === 'REF' ? '回看根数' : '周期（根）'];
    else if (['ANY', 'ALL', 'COUNT'].includes(id)) names = ['条件', '周期（根）'];
    else if (['CROSSUP', 'CROSSDOWN', 'MAX', 'MIN'].includes(id)) names = ['左侧表达式', '右侧表达式'];
    else if (id === 'ABS') names = ['表达式'];
    const ui = args
      .map(
        (v, k) =>
          `<label class="field">${names[k]}${
            k === 0 && source
              ? selector('arg0', '选择指标的数据来源', source, v)
              : `<input id="arg${k}" value="${html(v)}" maxlength="400" autocomplete="off">`
          }</label>`,
      )
      .join('');
    modal(
      `设置 ${id} · ${item.title}`,
      `<p>${html(item.info)}</p><div class="row" id="arguments">${ui}</div><div id="argPreview" class="formula"></div><p id="argError" class="msgError"></p>`,
      cancel + modalOK('addIndicator', '插入指标'),
    );
    formulaBuilder = () => {
      const params = args.map((_, k) => $('arg' + k).value.trim());
      if (source && params[0] === firstValue) params.shift();
      const str = `${id}(${params.join(', ')})`;
      $('argPreview').textContent = str;
      try {
        QLRules.parseExpr(str);
        $('argError').textContent = '';
        return str;
      } catch (e) {
        $('argError').textContent = e.message;
        return null;
      }
    };
    $('arguments').addEventListener('input', formulaBuilder);
    formulaBuilder();
    const input = $('arguments').querySelector('input');
    if (input) {
      input.focus();
      input.select();
    }
  }
  const isBlank = () => box.value.trim() === blank.trim() || !box.value.trim();
  let pendingRuleText = '';
  function loadText(txt) {
    if (txt.length > 4800) {
      modal('规则太长', '<p>一条规则最多 4800 个字符。请先检查这是不是纯文本规则。</p>');
      return;
    }
    box.value = txt;
    selectCode(txt.length);
    box.scrollTop = 0;
    updateCode(true);
  }
  box.addEventListener('paste', (event) => {
    const value = event.clipboardData?.getData('text/plain') || '';
    if (isBlank() && /(?:买入|BUY\b|开仓|入场)/i.test(value) && /(?:卖出|SELL\b|平仓|离场)/i.test(value)) {
      event.preventDefault();
      loadText(value);
    }
  });
  const codeBox = document.querySelector('.codeBox');
  codeBox.addEventListener('dragover', (event) => {
    if (event.dataTransfer?.types.includes('Files')) {
      event.preventDefault();
      codeBox.classList.add('drag');
    }
  });
  codeBox.addEventListener('dragleave', () => codeBox.classList.remove('drag'));
  codeBox.addEventListener('drop', async (event) => {
    codeBox.classList.remove('drag');
    if (!event.dataTransfer?.files.length) return;
    event.preventDefault();
    const f = event.dataTransfer.files[0];
    if (!/\.txt$/i.test(f.name) || f.size > 30000)
      return modal(
        '请选择纯文本规则',
        '<p>只支持 UTF-8 编码的 .txt 规则文件，每条最多 4800 个字符。JSON 方案请到「保存与导出」中导入。</p>',
      );
    try {
      const value = (await f.text())
        .replace(/^\uFEFF/, '')
        .replace(/\r\n?/g, '\n')
        .trim();
      if (!editor.open) return;
      if (!value || value.length > 4800 || value.includes('\ufffd'))
        return modal('请检查规则文件', '<p>请确保文件是 UTF-8 文本，长度在 1 至 4800 个字符之间。</p>');
      if (isBlank()) loadText(value);
      else {
        pendingRuleText = value;
        modal(
          '用文件内容替换编辑区？',
          `<pre class="formula">${html(value)}</pre>`,
          cancel + modalOK('acceptText', '替换编辑区'),
        );
      }
    } catch {
      modal('读取失败', '<p>可直接把文本粘贴到规则编辑区。</p>');
    }
  });
  function insert(value, forceBox = false, offset = 0) {
    const field = forceBox ? box : targetField;
    if (field !== box) {
      field.value = value;
      field.focus();
      field.select();
      return;
    }
    const from = box.selectionStart,
      to = box.selectionEnd;
    box.setRangeText(value, from, to, 'end');
    selectCode(from + value.length + offset);
    updateCode();
  }
  function useTemplate(index) {
    const item = templates[index];
    if (!item) return;
    box.value = item.code;
    if (!$('ruleName').value.trim() || templates.some((x) => x.name === $('ruleName').value.trim()))
      $('ruleName').value = item.name;
    selectCode(box.value.length);
    box.scrollTop = 0;
    updateCode(true);
  }
  function pickTemplate(index) {
    if (box.value.trim() && box.value.trim() !== blank.trim() && box.value !== templates[index].code) {
      modal(
        '替换编辑区的规则？',
        `<p>将用「${html(templates[index].name)}」填入编辑区。已保存的策略在重新回测前保持原样。</p>`,
        cancel + `<button class="btn primary" data-confirm-template="${index}">填入模板</button>`,
      );
    } else useTemplate(index);
  }
  function appendCondition(key) {
    const lhs = $('lhs').value.trim(),
      rhs = $('rhs').value.trim(),
      op = $('operator').value,
      join = $('join').value;
    if (!lhs || !rhs) {
      const field = !lhs ? $('lhs') : $('rhs');
      field.focus();
      return;
    }
    if (/[\n;；#]/.test(lhs + rhs)) {
      return modal('检查条件', '<p>一行只填一个数值、指标或表达式。</p>');
    }
    const value = ['上穿', '下穿'].includes(op) ? `${op}(${lhs}, ${rhs})` : `${lhs} ${op} ${rhs}`;
    const start = key === 'buy' ? '买入' : '卖出';
    const re =
      key === 'buy'
        ? /^\s*(?:BUY|买入|买|入场|开仓|买入条件)\s*(?:[:：]=?|=)\s*(.*)$/i
        : /^\s*(?:SELL|卖出|卖|离场|平仓|卖出条件)\s*(?:[:：]=?|=)\s*(.*)$/i;
    const lines = box.value.split('\n');
    const i = lines.findIndex((x) => re.test(x));
    let which = i;
    if (i < 0) {
      which = lines.length;
      lines.push(start + ': ' + value);
    } else {
      const old = re.exec(lines[i])[1].trim();
      if (
        /[#;；]|\/\//.test(old) ||
        /^\s*(且|或|AND\b|OR\b|&&|\|\|)/i.test(lines[i + 1] || '') ||
        (old.match(/\(/g) || []).length !== (old.match(/\)/g) || []).length
      ) {
        modal(
          '保留原有多行公式',
          `<p>这条规则写了多行、注释或分号。请把下面的条件插入你希望连接的位置。</p><pre class="formula">${html(join + ' ' + value)}</pre>`,
        );
        return;
      }
      lines[i] = start + ': ' + (old ? `(${old}) ${join} ` : '') + value;
    }
    box.value = lines.join('\n');
    selectCode(lines.slice(0, which + 1).join('\n').length);
    updateCode(true);
  }
  function closeEditor() {
    if (box.value !== initialText || $('ruleName').value !== groupName) {
      modal(
        '放弃这次编辑？',
        '<p>尚未加入回测的修改将丢失。</p>',
        cancel + '<button class="btn danger" data-do="discard">放弃修改</button>',
      );
    } else editor.close();
  }

  function saveStrategy(original, draft, asCopy = false) {
    const id = original && !asCopy ? original : newID();
    const next = { id, name: draft.name, code: draft.code };
    const list = original && !asCopy ? groups.map((g) => (g.id === id ? next : g)) : [...groups, next];
    const count = QLRules.compile(next.code).length;
    run(
      {
        ...state(),
        groups: list,
        selected: id + '.' + (draft.trial || 0),
        hidden: [...hidden].filter((x) => !x.startsWith(id + '.')),
      },
      { reset: false },
    );
    tab = 'compare';
    sortBy = '';
    render(false);
    const selectedRow = document.querySelector('.strat.focus');
    const rail = $('strats');
    if (selectedRow) {
      const container = rail.getBoundingClientRect();
      const selectedBounds = selectedRow.getBoundingClientRect();
      const set = Array.from(rail.querySelectorAll(`[data-edit="${id}"]`)).map((b) =>
        b.closest('.strat').getBoundingClientRect(),
      );
      const first = set[0],
        last = set.at(-1);
      const row =
        set.length > 0 &&
        last.bottom - first.top < container.height - 6 &&
        last.right - first.left < container.width - 6
          ? { top: first.top, bottom: last.bottom, left: first.left, right: last.right }
          : selectedBounds;
      if (row.left < container.left) rail.scrollLeft -= container.left - row.left + 4;
      if (row.bottom > container.bottom) rail.scrollTop += row.bottom - container.bottom + 4;
      if (row.top < container.top) rail.scrollTop -= container.top - row.top + 4;
      if (row.right > container.right) rail.scrollLeft += row.right - container.right + 4;
    }
    toast(`${next.name} 已回测 · ${count} 组结果`);
  }
  function submitRule(asCopy = false) {
    if (!checkCode()) {
      $('check').scrollIntoView({ block: 'nearest' });
      return;
    }
    const name = $('ruleName').value.trim() || `自定义规则 ${groups.length + 1}`;
    try {
      saveStrategy(editing, { name, code: box.value }, asCopy);
      editor.close();
    } catch (e) {
      $('check').textContent = e.message;
      $('check').className = 'bad';
    }
  }
  const composer = QLComposer.create({
    html,
    icon,
    pct,
    fmt,
    signed,
    money,
    choiceList,
    context: () => ({ market, cfg, all }),
    commit: saveStrategy,
    closed: applyPending,
    formula: (id, draft) => {
      openEditor(id);
      $('ruleName').value = draft.name;
      box.value = draft.code;
      updateCode(true);
      selectCode(box.value.length);
    },
    remove: (id) => {
      editing = id;
      actions.deleteGroup();
    },
    discard: () =>
      modal(
        '放弃这次编辑？',
        '<p>尚未加入回测的修改将丢失。</p>',
        cancel + '<button class="btn danger" data-do="discardConditions">放弃修改</button>',
      ),
  });
  function openConditions(id = null, variant = 0) {
    if (dirty && !rerun(false)) return;
    const g = groups.find((group) => group.id === id);
    if (!composer.open(g, null, false, variant)) openEditor(id);
  }
  function asConditions() {
    const code = box.value,
      name = $('ruleName').value;
    const empty = code.trim() === blank.trim() || !code.trim();
    if (!empty && !QLVisualRules.decode(code) && !QLVisualRules.readGroup(code)) {
      modal(
        '这条规则需要公式编辑器',
        '<p>条件面板可以编辑简单比较、交叉和同组的「且」或「或」条件。自定义变量、参数列表、注释和复杂嵌套会保留在公式里。</p><p>可以继续使用下方的「拼一个条件」添加规则。</p>',
        modalOK('closeModal', '继续写公式'),
      );
      return;
    }
    editor.close();
    composer.open(
      groups.find((g) => g.id === editing),
      empty && !editing && !name
        ? null
        : { name, code: empty ? QLVisualRules.encode(QLVisualRules.preset('ma')) : code },
    );
  }
  function batchDialog() {
    const m = box.value.match(
      /^\s*([A-Za-z_\u3400-\u9fff][\w\u3400-\u9fff]*)\s*=\s*(\[[^\]]+\]|[-+]?\d+\.?\d*%?)\s*$/m,
    );
    const chosen = m?.[1] ?? 'N';
    modal(
      '设置多组参数',
      `<p>把会变化的数字换成参数名。一行列表生成多条策略，两行列表会取所有组合，每次最多 12 组。</p>
      <div class="row"><label class="field">参数名<input id="paramName" value="${html(chosen)}" maxlength="24"></label>
      <label class="field" style="flex:2">候选值，用逗号分隔<input id="paramVals" value="${html(m?.[2]?.startsWith('[') ? m[2].slice(1, -1) : '100, 150, 200')}"></label></div>
      <div class="formula">N = [100, 150, 200]\n买入: CLOSE &gt; MA(N)\n卖出: CLOSE &lt; MA(N)</div>
      <div class="smallText">已有同名参数会替换它的取值。新增参数后，记得在公式中引用参数名。</div><div class="msgError" id="paramError"></div>`,
      cancel + modalOK('applyBatch', '写入规则'),
    );
  }
  function applyBatch() {
    const name = $('paramName').value.trim();
    const values = $('paramVals')
      .value.normalize('NFKC')
      .split(/[,、\s]+/)
      .filter(Boolean);
    if (
      !/^[a-zA-Z_\u3400-\u9fff][\w\u3400-\u9fff]*$/.test(name) ||
      QLCatalog.aliases.has(name.toUpperCase()) ||
      /^(买入|卖出|BUY|SELL|TRUE|FALSE|OR|AND)$/i.test(name)
    )
      return ($('paramError').textContent = '参数名须以字母、中文或下划线开头，且不能和指标同名。');
    if (
      !values.length ||
      values.length > 12 ||
      values.some((v) => !/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)%?$/.test(v))
    )
      return ($('paramError').textContent = '请输入 1 至 12 个合法数字或百分数。');
    const param = `${name} = [${values.join(', ')}]`;
    const existing = new RegExp('^\\s*' + name + '\\s*[=＝].*$', 'im');
    box.value = existing.test(box.value) ? box.value.replace(existing, param) : param + '\n' + box.value;
    dialog.close();
    selectCode(box.value.indexOf(param) + param.length);
    updateCode(true);
  }

  let validationCSV = null,
    splitPoint = '';
  function testPeriods() {
    const dates = [...new Set(all[0].out.window.dates.map((d) => d.slice(0, 10)))],
      n = dates.length;
    if (n < 4) return modal('分段复验', '<p>分段按日期切分，至少需要四个交易日。</p>');
    if (!splitPoint || splitPoint < dates[2] || splitPoint > dates[n - 2])
      splitPoint = dates[Math.max(2, Math.min(n - 2, Math.floor(n * 0.7)))];
    modal(
      '分段复验 · ' + cfg.symbol,
      `<div id="splitPanel">
      <div class="row"><label class="field">后段起始日<input type="date" id="splitDate" min="${dates[2]}" max="${dates[n - 2]}" value="${splitPoint}"></label>
      <button class="btn sm" data-do="midpoint">按日期对半</button><button class="btn sm accent" data-do="splitRun">重新复验</button></div>
      <div id="splitMessage"></div>
      <div class="smallText muted">前后两段各以 ${money(cfg.capital)} 空仓开始，沿用同样的交易设置和参数。指标可用更早的历史预热，不带入前段仓位。默认按 70% / 30% 切分。</div>
      <div class="tableWrap" id="splitGrid"></div>
      <p class="smallText">两段时长可能不同，总收益请分别与同段的长期持有比较。若看过后段结果再调参，后段也参与了选参，不能当成未见过的数据。</p></div>`,
      `<button class="btn" data-do="splitCSV" id="splitCSV">${icon('download')}导出复验 CSV</button>` +
        modalOK('closeModal', '关闭'),
    );
    $('splitDate').addEventListener('input', () => {
      $('splitMessage').textContent = '日期已修改，点击重新复验以更新。';
      $('splitGrid').innerHTML = '';
      $('splitCSV').disabled = true;
    });
    verifySplit();
  }
  function verifySplit() {
    const cut = $('splitDate').value,
      dates = all[0].out.window.dates;
    try {
      const reports = all.map((s) => ({ s, ...QLEngine.split(market, cfg, s.out.plan, cut) }));
      const { leftEnd, rightStart } = reports[0];
      splitPoint = cut;
      $('splitMessage').innerHTML =
        `<div class="info">前段　${dates[0]} — ${leftEnd}　　后段　${rightStart} — ${dates.at(-1)}</div>`;
      const head = ['策略', '前段收益', '前段回撤', '前段成交', '后段收益', '后段回撤', '后段成交'];
      const lines = reports.map(({ s, left, right }) =>
        row(
          [
            `<span title="${html(s.name)}" class="rowName"><i class="dot" style="--swatch:${s.color}"></i><em>${html(s.short || s.name)}</em></span>`,
            signed(left.total),
            pct(left.maxDD),
            left.fills,
            signed(right.total),
            pct(right.maxDD),
            right.fills,
          ],
          s.id === selected ? 'class="selected"' : '',
        ),
      );
      $('splitGrid').innerHTML = table(head, lines);
      validationCSV = [
        ['标的', '前段开始', '前段结束', '后段开始', '后段结束', ...head],
        ...reports.map(({ s, left, right }) => [
          cfg.symbol,
          dates[0],
          leftEnd,
          rightStart,
          dates.at(-1),
          s.name,
          left.total,
          left.maxDD,
          left.fills,
          right.total,
          right.maxDD,
          right.fills,
        ]),
      ];
      $('splitCSV').disabled = false;
    } catch (e) {
      $('splitMessage').textContent = e.message;
      $('splitGrid').innerHTML = '';
      $('splitCSV').disabled = true;
      validationCSV = null;
    }
  }

  function costDialog() {
    const { fee, slip, dividends } = draftCost;
    modal(
      '交易设置',
      `<div class="row"><label class="field">单边手续费 (%)<input type="number" id="fee" step=".01" min="0" max="10" value="${fee}"></label>
      <label class="field">单边滑点 (%)<input type="number" id="slip" step=".01" min="0" max="10" value="${slip}"></label></div>
      <label><input id="dividends" type="checkbox" ${dividends ? 'checked' : ''} ${chosen === 'BTC' ? 'disabled' : ''}>ETF 分红按除息日首根 K 线收盘价再投入${chosen === 'BTC' ? '（BTC 不适用）' : ''}</label>
      <div class="info">所有策略独立使用相同初始资金。只做多，空仓或满仓，允许碎股。收盘判断、下一根 K 线开盘成交。滑点按买高卖低处理。输入 0.03 表示万分之三，填 0 可关闭成本。空仓不计息。</div>
      <div class="msgError" id="costError"></div>`,
      cancel + modalOK('applyCost', '应用并回测'),
    );
  }
  function help() {
    modal(
      '如何写一条规则',
      `<p>点「对比策略」旁的「＋ → 从规则新建」，从均线、VIX 或 RSI 等示例开始。点指标名称更换指标，直接改数字，右侧会按当前标的和区间试算。</p>
      <p>「全部满足」要求每一条都成立，「任一满足」只需要一条。点条件右侧的设置可选择数据来源或连续满足的根数。点「加入并回测」保留结果。选中已有策略后，点「改条件对比」复制当前单组，原始策略不变。</p>
      <p>点击「对比多个参数值」，选择一个周期或阈值，加上要试的数字。点试算表的一行查看该组曲线，运行后全部加入对比。每条规则最多 12 组。</p>
      <p>需要自己定义变量、做参数组合或写复杂逻辑时，点「＋ → 写公式」。可以从下面的双条件策略开始。</p>
      <pre class="formula">N = [100, 150, 200]\n趋势 = MA(N)\n买入: 收盘价 &gt; 趋势 且 VIX &lt; 25\n卖出: 收盘价 &lt; 趋势 或 PNL &lt;= -8%</pre>
      <p>这会一次生成三组参数。列表之外的条件完全相同。若只跑一组，写 <code>N = 200</code>。工作台每条规则直接展开最多 12 组，共 20 条自定义结果。大批量搜索可点「寻优与仿真」。</p>
      <details><summary>设置回测与比较结果</summary>
        <p>点击「运行回测」左侧的设置摘要，选择回测频率、起止日期和本金。「交易设置」可以调整手续费、滑点和分红。切换频率或快捷区间会立即重算，手动修改日期和资金后点「应用并回测」。</p>
        <p>上方总收益和两条对比条使用完整回测区间，在同一零线上向右表示盈利，向左表示亏损。悬停看精确差值，点总收益看本策略明细。在「对比策略」内移动鼠标或按 Tab 可显示铅笔。</p>
        <p>策略名称下的曲线显示资金走势。点图表上方的「回撤」可对比各策略的回撤。散点图横轴为最大回撤，越靠右越接近零，纵轴为总收益。点击散点切换策略。出现重合时连续点击可逐一查看。</p>
      </details>
      <details open><summary>表达式和指标</summary>
        <p>要调整周期或计算对象，可点指标右侧的设置按钮。支持直接粘贴完整规则、拖入 UTF-8 的 .txt 文件，也支持 <code>VIX 大于 30 时买入，VIX 小于 18 时卖出</code> 这样的简写。</p>
        <p>英文不区分大小写，支持全角括号和冒号。变量先定义后使用，每行一条定义。<code>#</code> 后面可写注释。条件可写 <code>买入:</code> / <code>卖出:</code> 或 BUY / SELL。</p>
        <p>支持 + − × /、&gt;、&lt;、&gt;=、&lt;=、==、!=、且 (AND)、或 (OR)、NOT 和括号。且优先于或。区间请写 <code>VIX &gt; 20 且 VIX &lt; 30</code>。没有卖出条件时写 <code>卖出: FALSE</code>。</p>
        <p><code>CLOSE &gt; MA200</code> 每根 K 线判断，<code>上穿(CLOSE, MA(200))</code> 只在穿越时为真。<code>MA(VIX, 20)</code> 对标的 K 线对齐后的 VIX 求均值。<code>REF(HHV(HIGH,20),1)</code> 表示不含当前的前 20 根最高价。</p>
      </details>
      <details><summary>止盈、止损和持仓天数</summary>
        <pre class="formula">买入: RSI(14) &lt; 30 且 VIX &gt; 25\n卖出: PNL &gt;= 15% 或 TRAIL &lt;= -8% 或 BARS &gt;= 20</pre>
        <p>PNL 是收盘持仓收益，TRAIL 是持仓相对峰值的回撤，BARS 是从买入时算起的 K 线根数。收益类用 5% 或 0.05 表示 5%，RSI 和 VIX 使用原始点数。</p>
        <p>止损只在收盘判断，下一根开盘才成交，遇到跳空可能明显偏离阈值。持仓变量不能放进历史窗口函数。</p>
      </details>
      <details><summary>联网行情与小时回测</summary><p>点顶栏的行情状态可查看各品种的报价时间，桌面版还可选择「更新行情」或调整自动更新间隔。最新报价来自行情源，可能有延迟。同步失败时会继续使用本机已保存的数据。</p>
      <p>点「1H」会按小时重新运行所有策略。MA(20) 表示 20 根小时线。时间为每根开盘时点，ETF 用纽约时间，BTC 用 UTC。可以用 <code>HOUR == 9 且 MINUTE == 30</code> 找到美股 09:30 开始的小时线。信号在一根 K 线收盘后判断，下一根可用 K 线开盘成交。未收盘的实时快照仅展示，不参与指标和收益计算。历史缺口可在图表下方查看。</p></details>
      <details><summary>查看实体 K 线</summary><p>一根蜡烛的实心部分是开盘与收盘之间的价格区间，影线延伸到最高价和最低价。默认绿涨红跌，在「指标」里可切换配色、主副图和显示根数。涨跌按收盘与本根开盘比较，旁边的「较前收」按前一根的收盘价比较。</p>
      <p>用鼠标滚轮缩放，按住拖动平移，双击查看全区间。点击「日期定位」跳到历史某天。「最新」回到当前回测区间末尾。点图后用左右键移到相邻 K 线。</p>
      <p>周 K 以周一为起点，月 K 按自然月，只合并回测区间内的交易日。缩小时，周期按钮会标明合成倍数。「日K（×7 合成）」表示每组最多合并 7 根日线。静止时左上角显示可视范围末端的单个周期报价，悬停后显示该组的实际日期、根数、开高低收与成交量。末组可能不足 7 根。日、周、月视图按日线回测，叠加指标取各组最后一日的值。</p><p>蓝框 B 在成交 K 线下方，表示买入。琥珀框 S 在上方，表示卖出。切换涨跌配色不会改变买卖标记。成交密集时，部分方框会收成小点，放大或悬停即可查看。合成 K 线内的同向成交共用一个标记。悬停标记时，十字线对准该方向最近一笔成交的日期和价格，提示框显示逐笔成交和收盘持仓状态。点「买卖点」可隐藏或显示标记。完整记录见「交易明细」。</p></details>
      <details><summary>复查一次成交</summary><p>在「交易明细」点击成交日期可定位 K 线。切到「信号核对」，对照信号时的指标和下一根成交。勾选只影响曲线显示。绩效对比和年度收益保留所有结果。</p>
        <p>曲线的缩放只改变显示范围，全区间统计保持不变。要改变回测周期，打开「运行回测」左侧的设置摘要，修改回测区间并运行。</p></details>
      <details><summary>对比多组参数和复验</summary><p>点击「参数对比」可查看同一规则的参数组合，切换收益、回撤或成交笔数。点单元格可复制该组公式。回到「绩效对比」可选择「分段复验」，两段各自从初始资金和空仓开始。若按后段结果继续选参数，后段就不再是未见过的样本。</p></details>
      <details><summary>寻优与仿真</summary><p>顶部可打开多核研究面板。用参数寻优搜索范围或数值列表，用组合搜索交叉测试不同买卖条件。滚动验证只根据每轮训练段选参，再查看后面的独立样本。蒙特卡洛按区块重抽所选策略的历史净收益。也可从规则编辑器点「参数寻优」直接测试草稿。</p></details>
      <details><summary>本地保存与换电脑</summary><p>${desktop ? '桌面版在本机当前 Windows 用户下自动保存已运行方案。若要沿用网页版的规则，在原网页用「保存与导出」保存 JSON，再来桌面版导入。' : '浏览器会尽可能在本机记忆已运行的方案。移动 HTML 文件、使用隐私模式或清理浏览器数据时记忆可能失效。'}用「保存与导出」保存 JSON 方案，可在其他电脑导入。</p></details>
      ${desktop ? '<details><summary>桌面快捷键与版本</summary><p>Ctrl + N 打开条件面板，Ctrl + Enter 运行回测，Ctrl + S 另存已运行的方案，Ctrl + O 导入，F11 放大或还原图表，F1 查看帮助。</p><p>Fathom 1.6.2 · Windows x64　<button class="link" data-do="licenses">WebView2 许可和声明</button></p></details>' : ''}
      ${$('fontNotices').innerHTML}
      <div class="smallText muted">这是受限的规则语言，仅可调用面板列出的指标、数学运算和逻辑。不会执行输入的 JavaScript 或 Python。历史模拟不能保证未来表现。</div>`,
    );
  }

  function missingInfo() {
    const gaps = current().out.window.gaps,
      slot = cfg.symbol;
    const examples = gaps
      .slice(0, 80)
      .map((t) => `<div>${html(t)} ${QLFeed.zone(slot)}</div>`)
      .join('');
    modal(
      '小时行情覆盖情况',
      `<div class="info">${slot} 在当前区间有 ${gaps.length} 根缺失的小时 K 线。指标周期按有效 K 线计数，信号在下一根可用 K 线开盘时执行。缺口可能影响成交和回测结果。</div>
      <p>小时 VIX 从 ${QLFeed.clock(Hours.VIX.bars[0][1], slot)} ${QLFeed.zone(slot)} 起可用。每根收盘只引用当时已经结束的最近一根 VIX。更早没有可用记录的区间，VIX 条件无法触发。</p>
      ${examples ? `<details open><summary>缺失时段的起点${gaps.length > 80 ? '，只列前 80 根' : ''}</summary><div class="gapList">${examples}</div></details>` : ''}`,
      modalOK('closeModal', '关闭'),
    );
  }
  function updateInfo() {
    const status = live.summary();
    const latest = status.at
      ? new Date(status.at * 1000).toLocaleString('zh-CN')
      : DB.demo ? '仅供演示，全部行情由本地脚本生成' : '尚未联网更新，显示内置快照';
    const failure = live
      .errors()
      .map((x) => `<div>${html(x)}</div>`)
      .join('');
    const tableRows = QLFeed.all.map((s) => {
      const item = Hours[s],
        bars = item.bars,
        timezone = QLFeed.zone(s);
      return row([
        s,
        fmt(item.quote.price),
        QLFeed.clock(item.quote.t, s) + ' ' + timezone,
        QLFeed.clock(bars[0][0], s),
        QLFeed.clock(bars.at(-1)[1], s),
        fmt(bars.length, 0),
      ]);
    });
    return (
      `<h3>最新报价与小时线</h3><p>最近同步　${latest}</p>` +
      (failure ? `<div class="notice">${failure}</div>` : '') +
      `<div class="tableWrap">${table(['代码', '报价', '行情时间', '首根开盘', '末根收盘', '根数'], tableRows, 'miniTable')}</div>` +
      (DB.demo ? '<p>这些模拟数值只用于练习规则和测试界面，不代表真实行情。ETF 小时线按纽约时间标注，BTC 使用 UTC。</p>' : `
      <p>${desktop ? '启动时联网检查行情，点顶栏行情状态可选择每 5 分钟、15 分钟或关闭。点「更新行情」或按 Ctrl + R 手动刷新。更新失败时保留已保存的历史。' : '此 HTML 使用内置快照。请启动桌面版联网更新。'} 报价和小时线来自 Yahoo Finance，可能有延迟。时间栏展示数据源的报价时间，顶栏的更新时间按本机时钟显示。</p>
      <p>美股只取常规交易时段，按纽约时间 ET 标注。收市前最后一根可能短于 60 分钟。BTC 按 UTC 全天交易。数据源的 BTC 小时量可能为零。小时线以开盘时间标记，正在形成的末根仅供看盘。行情源的最近报价与最后一笔小时线收盘价可能不同。</p>
      <p>小时 VIX 按收盘时点对齐，遇休市沿用最近已知值，不使用尚未收盘的 VIX。未提供的小时线不自行补齐。日线 VIX 使用 Cboe 收盘值，ETF 的已完成日线等同日 VIX 可用后纳入。</p>`)
    );
  }
  function dataInfo(metrics = false) {
    const sources =
      updateInfo() +
      `<h3>已收盘的日线</h3><div class="tableWrap"><table class="miniTable"><thead><tr><th>数据</th><th>首日</th><th>末日</th><th>记录</th></tr></thead><tbody>` +
      [...symbols, 'VIX']
        .map((k) => {
          const bars = k === 'VIX' ? DB.vix : DB.assets[k];
          const url =
            k === 'VIX'
              ? 'https://www.cboe.com/tradable_products/vix/vix_historical_data/'
              : `https://finance.yahoo.com/quote/${k === 'BTC' ? 'BTC-USD' : k}/history/`;
          return row([
            DB.demo ? k : `<a href="${url}" rel="noopener noreferrer" target="_blank">${k}</a>`,
            bars[0][0],
            bars.at(-1)[0],
            fmt(bars.length, 0),
          ]);
        })
        .join('') +
      `</tbody></table></div>` +
      (DB.demo ? '<p>标的名称沿用工作台配置。价格、分红和日历为合成示例，不代表历史表现。</p>' : `
      <p>VOO、QQQ 和 BTC-USD 的日线来自 Yahoo Finance，VIX 收盘值来自 Cboe。点击标的名可打开来源网页。桌面版会优先使用本机缓存，断网时可继续回测。</p>
      <p>ETF 按美国交易日期，价格和分配额已按拆股口径处理。价格指标使用未计分红的收盘价。BTC 使用 UTC 自然日。VIX 在没有新报价的日期沿用上次收盘值，<code>VIX_NEW</code> 可要求当日有更新。</p>`);
    const methods = `<h3>回测约定</h3>
      <p>按区间内实际交易日运行。长期持有在首根开盘买入。自定义规则从空仓开始，用区间前一根收盘信号决定首根是否进场。历史指标使用区间之前的行情预热，没有足够数据时对应比较无值。区间末根信号不成交，持仓按收盘市值计。</p>
      <p>空仓只考虑买入，持仓只考虑卖出。两边同时满足时优先卖出，空仓保持不动。不加仓、不加杠杆、不做空；空仓资金不计息。收盘判断后在下一根开盘执行，相邻开收盘可能非常接近，成交价是模拟假设。</p>
      <p>允许碎股。买价 = 开盘价 × (1 + 滑点)，卖价 = 开盘价 × (1 − 滑点)。每次按成交额扣手续费。未计税、市场冲击、最低费用及流动性约束。</p>
      <p>开启分红再投时，除息日前收盘持有者获得现金分配，当天开盘卖出也能收到。继续持有则收盘无成本再投。小时回测在除息日首根有效小时线处理一次。以除息日代替实际支付日，存在近似。关闭时完全忽略现金分配。</p>
      <h3>绩效指标</h3><div class="info"><b>总收益率</b>　期末资金 ÷ 初始资金 − 1。<br>
      <b>年化收益</b>　(期末资金 ÷ 本金) 的 (365.2425 ÷ 首尾含当日的日历天数) 次方 − 1。少于 365 天留空。<br>
      <b>最大回撤</b>　收盘资金相对历史最高值的最大跌幅，峰值从本金算起。未统计单根 K 线内部的回撤。<br>
      <b>夏普比率</b>　每根简单收益均值 ÷ 样本标准差 × √年 K 线数，无风险利率取 0。日线 ETF 取 252，BTC 取 365。小时线 ETF 近似取 252 × 7，BTC 取 365 × 24。少于 30 根或波动为零时不展示夏普。<br>
      <b>持仓占比</b>　收盘持有的 K 线根数占比。<br>
      <b>平仓胜率</b>　盈利的已结束交易轮次 ÷ 已平仓轮次。持仓未卖出时不计该轮。</div>`;
    modal(
      metrics ? '计算口径' : '数据与回测说明',
      (metrics ? methods + sources : sources + methods) +
        `<div class="notice">历史结果仅用于研究。反复在同一段行情挑参数容易过拟合，建议留出另一段日期复验。此工具不接入真实账户。</div>`,
    );
  }

  function explainDay(j) {
    const s = current(),
      out = s.out;
    if (!out.plan) return inspect(s);
    const q = QLEngine.explain(market, out, j),
      day = q.i,
      state = q.state;
    const pretty = (n) =>
      Number.isFinite(n)
        ? Number(n.toPrecision(8)).toLocaleString('en-US', { maximumFractionDigits: 8 })
        : '缺值';
    const fill = out.trades.find((t) => t.idx === j + 1);
    const detail = fill
      ? `${fill.date} 开盘${sideText(fill.side)}，含滑点成交价 ${money(fill.price, 4)}`
      : q.action
        ? '最后一根产生' + sideText(q.action) + '信号，区间内没有下一根可成交的 K 线。'
        : !state.HELD && q.buy === 1 && q.sell === 1
          ? '买卖同时满足，空仓不入场。'
          : state.HELD
            ? '卖出条件未满足，继续持有。'
            : '未触发买入，保持空仓。';
    const items = q.checks.map((check) => {
      const values = check.values?.map(pretty);
      let rendered = '—';
      if (check.previous)
        rendered = `前值 ${check.previous.map(pretty).join(' / ')}<br>本根 ${values.join(' / ')}`;
      else if (values) rendered = values.join(' ' + html(check.op) + ' ');
      return row([
        sideText(check.side),
        `<code>${html(check.expression)}</code>`,
        rendered,
        yesno(check.met),
      ]);
    });
    modal(
      '信号复核 · ' + q.date,
      `<p><b>${html(s.name)}</b>　${cfg.symbol} 收盘 ${money(market.fields.CLOSE[day])}　VIX ${fmt(market.fields.VIX[day])}
        ${market.fields.VIX_NEW[day] ? '' : '（取自 ' + market.vixDays[day] + '）'}</p>
      <div class="info">${j < 0 ? '使用区间前一根 K 线，初始空仓。' : state.HELD ? `已持仓 ${state.BARS} 根 · 本轮收益 ${pct(state.PNL)} · 持仓回撤 ${pct(state.TRAIL)}` : '收盘空仓'}<br>
        买入 ${yesno(q.buy)}　卖出 ${yesno(q.sell)}<br><strong>${detail}</strong></div>
      <div class="tableWrap">${table(['方向', '展开后的条件', '本根数值', '满足'], items, 'miniTable trace')}</div>
      <pre class="formula">${html(out.plan.code)}</pre>
      <div class="smallText muted">条件在该根 K 线收盘时判断。数值 0.05 表示收益率 5%，缺值显示为横线。空仓时不计算持仓收益。买卖条件同时成立时，卖出优先。</div>`,
      modalOK('closeModal', '关闭') +
        (j >= 0 ? `<button class="btn" data-reveal="${j}">在 K 线上定位</button>` : ''),
    );
  }

  function inspect(which = current()) {
    const st = which.out.stats,
      period = which.out.window;
    const code = which.out.plan?.code;
    modal(
      which.name,
      code
        ? `<pre class="formula">${html(code)}</pre>`
        : '<p>长期持有是固定对照组，区间首根 K 线开盘用全部本金买入，此后不主动卖出，交易成本和分红设置与其他策略一致。可以取消勾选隐藏它的曲线。</p>',
      code
        ? `<button class="btn" data-copy="${which.id}">${icon('copy')}复制这一组</button><button class="btn primary" data-edit-from-modal="${which.gid}">编辑规则</button>`
        : modalOK('closeModal', '知道了'),
    );
    $('modalBody').insertAdjacentHTML(
      'beforeend',
      `<div class="info">期末资金　${money(st.end)}　 ${signed(st.total)}<br>
      净收益　${money(st.profit)}　　持仓占比　${pct(st.exposure, false, 1)}<br>
      年化收益　${pct(st.cagr)}　　夏普比率　${fmt(st.sharpe)}　　成交笔数　${fmt(st.fills, 0)}<br>
      ${which.gid ? '总收益与长期持有之差　' + fmt((st.total - all[0].out.stats.total) * 100) + ' 个百分点<br>' : ''}
      最大回撤　${pct(st.maxDD)} ${st.ddEnd >= 0 ? '（' + (st.ddBegin >= 0 ? period.dates[st.ddBegin] : '初始资金') + ' 至 ' + period.dates[st.ddEnd] + '）' : ''}<br>
      手续费　${money(st.fees)}　　滑点　${money(st.slip)}<br>
      已平仓　${st.rounds} 轮　　盈利　${st.wins} 轮<br>
      期末状态　${st.held ? '持仓 ' + fmt(st.qty, 6) : '空仓'}　　末根待执行　${sideText(st.next)}</div>` +
        (st.conflicts
          ? `<div class="notice">有 ${st.conflicts} 次买入和卖出同时满足。持仓时卖出，空仓时不入场。</div>`
          : '') +
        (!st.fills
          ? '<div class="notice">本区间没有成交。请核对「信号核对」表，检查指标预热和阈值。</div>'
          : ''),
    );
  }
  function saveBlob(text, name, type) {
    if (desktop) {
      desktop.postMessage('save:' + name + '\n' + text);
      return;
    }
    const blob = new Blob([text], { type }),
      a = document.createElement('a'),
      url = URL.createObjectURL(blob);
    a.download = name;
    a.href = url;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  const filename = () => `Fathom_${DB.demo ? '模拟_' : ''}${cfg.symbol}_${usingHours() ? '1h_' : ''}${cfg.start}_${cfg.end}`;
  const tabName = {
    matrix: '参数对比',
    compare: '绩效对比',
    years: '年度收益',
    months: '月度收益',
    trades: '交易明细',
    daily: '信号核对',
  };
  function csvCell(v) {
    if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
    let s = String(v ?? '');
    if (/^[\s]*[=+\-@\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }
  function downloadCSV() {
    const body = tableCSV.map((row) => row.map(csvCell).join(',')).join('\r\n');
    saveBlob('\uFEFF' + body + '\r\n', filename() + '_' + tabName[tab] + '.csv', 'text/csv;charset=utf-8');
    if (!desktop) toast('已生成完整 CSV。收益率以小数表示，0.10 代表 10%。');
  }
  function exportDialog() {
    const action = (id, ico, title, desc) =>
      `<button data-do="${id}" class="menuAction">${icon(ico)}<span><b>${title}</b><small>${desc}</small></span>${icon('right')}</button>`;
    modal(
      '保存与导出',
      `<p class="smallText">${savedOK ? (desktop ? '已运行方案已自动保存到本机桌面版。' : '已运行方案已自动保存在当前浏览器。') : '无法自动保存，请导出方案。'}导出对象为上一次成功运行的结果。</p>` +
        action(
          'saveConfig',
          'save',
          '保存回测方案 · JSON',
          '保存标的、日期、资金、交易设置及全部规则，可再次导入。',
        ) +
        action('import', 'upload', '导入回测方案 · JSON', '从本机读取方案，确认后替换当前工作台。') +
        action(
          'csv',
          'download',
          `导出${tabName[tab]} · CSV`,
          '导出当前表格全部行，比例为小数，0.10 代表 10%。',
        ) +
        action('equityCSV', 'chart', '导出全部资金曲线 · CSV', '每个策略逐根收盘的资金和回撤。') +
        action('resetAsk', 'reset', '恢复示例方案', '恢复默认参数和示例策略。'),
    );
  }
  function equityCSV() {
    const header = ['日期', ...all.flatMap((x) => [x.name + ' 资金($)', x.name + ' 回撤'])];
    const data = all[0].out.window.dates.map((date, i) => [
      date,
      ...all.flatMap((x) => [x.out.equity[i], x.out.drawdown[i]]),
    ]);
    saveBlob(
      '\uFEFF' + [header, ...data].map((line) => line.map(csvCell).join(',')).join('\r\n'),
      filename() + '_资金曲线.csv',
      'text/csv;charset=utf-8',
    );
  }
  let proposed = null;
  $('file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      if (file.size > 300000) throw new Error('方案文件过大');
      const next = JSON.parse(await file.text());
      if (
        next?.schema !== 1 ||
        !Array.isArray(next.groups) ||
        next.groups.length > 20 ||
        !symbols.includes(next.settings?.symbol)
      )
        throw new Error('这不是有效的 Fathom 方案');
      const c = next.settings;
      if (c.frequency != null && !['day', 'hour'].includes(c.frequency)) throw new Error('方案回测频率无效');
      QLEngine.range(marketFor(c.symbol, c.frequency), c);
      let n = 0;
      for (const g of next.groups) {
        n += QLRules.compile(g.code).length;
        if (n > 20) throw new Error('自定义结果超过 20 条');
      }
      const snapshotDate = c.frequency === 'hour' ? marketFor(c.symbol, 'hour').dates.at(-1) : DB.cutoff;
      proposed = next;
      modal(
        '导入并替换当前方案？',
        `<div class="formula">${c.symbol} · ${c.frequency === 'hour' ? '小时' : '日线'} · ${html(c.start)} — ${html(c.end)}\n${n} 条自定义结果 · 初始资金 ${money(c.capital)}</div>` +
          `<p>将使用本机行情重新计算，当前未导出的方案会被替换。</p>` +
          (next.asOf && next.asOf !== snapshotDate
            ? `<p class="notice">源方案数据截至 ${html(next.asOf)}，本机数据截至 ${snapshotDate}，结果可能不同。</p>`
            : ''),
        cancel + modalOK('confirmImport', '导入并回测'),
      );
    } catch (e) {
      proposed = null;
      modal('无法导入', `<p>${html(e.message)}</p><p>原方案未更改。</p>`);
    }
  });
  function applySnapshot(next) {
    try {
      mode = 'price';
      period = next.settings.frequency === 'hour' ? 'hour' : 'day';
      ranges.clear();
      tab = 'compare';
      sortBy = '';
      run(next);
      dialog.close();
      toast('方案已载入');
    } catch (e) {
      modal('未能载入方案', `<p>${html(e.message)}</p>`);
    }
  }
  function expandChart() {
    const big = $('chartCard').classList.toggle('large'),
      b = document.querySelector('[data-do=expand]');
    b.innerHTML = icon(big ? 'collapse' : 'expand');
    b.title = big ? '还原图表' : '放大图表';
    b.setAttribute('aria-label', b.title);
    plot.queue();
  }

  function jumpToDate() {
    const dates = current().out.window.dates;
    const stamp = (x) => x.replace(' ', 'T');
    modal(
      '定位历史 K 线',
      `<p>输入${usingHours() ? QLFeed.zone(cfg.symbol) + ' 的日期和开盘时间' : '区间内的日期'}，休市时定位到下一根已收盘的 K 线。</p><label class="field">日期
      <input id="jumpDate" type="${usingHours() ? 'datetime-local' : 'date'}" required min="${stamp(dates[0])}" max="${stamp(dates.at(-1))}" value="${stamp(plot.rows[plot.b].forming ? dates.at(-1) : plot.rows[plot.b].date)}"></label><p class="muted smallText">${dates[0]} — ${dates.at(-1)}</p>`,
      cancel + modalOK('goDay', '定位'),
    );
    $('jumpDate').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        actions.goDay();
      }
    });
    $('jumpDate').focus();
  }
  function goToDate() {
    const input = $('jumpDate');
    if (!input.reportValidity()) return;
    const dates = current().out.window.dates;
    const i = dates.findIndex((date) => date >= input.value.replace('T', ' '));
    if (i < 0) return;
    const chosenDay = input.value.replace('T', ' ');
    dialog.close();
    plot.reveal(i);
    if (dates[i] !== chosenDay) toast('该时点没有 K 线，已定位到 ' + dates[i]);
  }
  const lab = QLLab.create({
    html,
    icon,
    fmt,
    money,
    pct,
    signed,
    modal,
    saveBlob,
    csvCell,
    context: () => ({ market, cfg, groups, all, selected }),
    apply: (name, code, draftRule) => {
      if (draftRule && editor.open) {
        box.value = code;
        updateCode(true);
        return '已填回编辑器，保存后可在工作台对比';
      }
      if (dirty && !rerun(false)) throw new Error('请先在工作台检查待更新的回测参数。');
      const normalized = QLRules.compile(code)[0].code;
      const existing = all.find((x) => x.out.plan?.code === normalized);
      if (existing) {
        hidden.delete(existing.id);
        focus(existing.id);
        return '同一条规则已在工作台中，已选中';
      }
      const id = newID();
      run(
        { ...state(), groups: [...groups, { id, name: name.slice(0, 40), code }], selected: id + '.0' },
        { reset: false },
      );
      tab = 'compare';
      sortBy = '';
      render(false);
      document.querySelector('.strat.focus')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      return '已作为新策略加入工作台，并按当前完整区间回测';
    },
    toast,
  });
  const actions = {
    theme: switchTheme,
    toResults: () => $('results').scrollIntoView({ block: 'start', behavior: 'smooth' }),
    toChart: () => $('chartCard').scrollIntoView({ block: 'center', behavior: 'smooth' }),
    copyConditions,
    compose: () => openConditions(),
    composeMulti: () => {
      openConditions();
      if (composer.active) $('compareParams').click();
    },
    asConditions,
    discardConditions: () => {
      dialog.close();
      composer.close();
    },
    openTrades: () => {
      tab = 'trades';
      page = 0;
      renderTable();
      $('results').scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    research: () => {
      if (!lab.running && dirty && !rerun(false)) return;
      lab.open();
    },
    researchDraft: () => lab.open({ name: $('ruleName').value.trim() || '编辑器草稿', code: box.value }),
    refreshMarket: () => live.refresh(true),
    gaps: () => missingInfo(),
    licenses: () => desktop?.postMessage('licenses'),
    jump: jumpToDate,
    goDay: goToDate,
    latest: () => plot.latest(),
    colors: () => {
      redUp = !redUp;
      updateChartPrefs();
    },
    marks: () => {
      marks = !marks;
      updateChartPrefs();
    },
    new: () => openEditor(),
    templates: () => openEditor(null, true),
    cost: costDialog,
    applyCost: () => {
      const fee = $('fee').valueAsNumber,
        slip = $('slip').valueAsNumber;
      if (![fee, slip].every((x) => Number.isFinite(x) && x >= 0 && x <= 10))
        return ($('costError').textContent = '手续费和滑点都应在 0% 至 10% 之间。');
      draftCost = { fee, slip, dividends: $('dividends').checked };
      dialog.close();
      rerun();
    },
    toggleAll: () => {
      if (hidden.size) hidden.clear();
      else hidden = new Set(all.map((s) => s.id).filter((x) => x !== selected));
      saveLocal();
      render(false);
    },
    undo: () => {
      syncControls();
      applyPending();
    },
    help,
    data: () => dataInfo(),
    metrics: () => dataInfo(true),
    inspect: () => inspect(),
    baseline: () => inspect(all[0]),
    split: testPeriods,
    splitRun: verifySplit,
    midpoint: () => {
      const d = [...new Set(all[0].out.window.dates.map((t) => t.slice(0, 10)))];
      $('splitDate').value = d[Math.floor(d.length / 2)];
      verifySplit();
    },
    splitCSV: () => {
      if (validationCSV)
        saveBlob(
          '\uFEFF' + validationCSV.map((r) => r.map(csvCell).join(',')).join('\r\n'),
          filename() + '_分段复验.csv',
          'text/csv;charset=utf-8',
        );
    },
    expand: expandChart,
    zoomOut: () => plot.zoom(1.35),
    zoomIn: () => plot.zoom(0.72),
    fit: () => plot.set(0, plot.length - 1),
    export: exportDialog,
    saveConfig: () => {
      saveBlob(JSON.stringify(state(), null, 2), filename() + '_方案.json', 'application/json');
      dialog.close();
    },
    import: () => $('file').click(),
    confirmImport: () => applySnapshot(proposed),
    resetAsk: () =>
      modal(
        '恢复示例方案？',
        '<p>将替换当前设置和所有自定义规则。需要保留时，请先导出 JSON 方案。</p>',
        cancel + '<button class="btn danger" data-do="reset">恢复示例</button>',
      ),
    reset: () => applySnapshot(defaults()),
    csv: () => {
      if (dialog.open) dialog.close();
      downloadCSV();
    },
    equityCSV: () => {
      equityCSV();
      dialog.close();
    },
    closeModal: () => dialog.close(),
    closeEditor,
    discard: () => {
      dialog.close();
      editor.close();
    },
    loadSample: () => pickTemplate(0),
    resetCode: () => {
      box.value = blank;
      selectCode(4);
      updateCode(true);
    },
    batch: batchDialog,
    applyBatch,
    addIndicator: () => {
      const value = formulaBuilder?.();
      if (value) {
        dialog.close();
        insert(value);
      }
    },
    acceptText: () => {
      dialog.close();
      loadText(pendingRuleText);
    },
    saveRule: () => submitRule(),
    copyRule: () => submitRule(true),
    deleteGroup: () => {
      const group = groups.find((x) => x.id === editing);
      if (group)
        modal(
          '移除这条策略？',
          `<p>「${html(group.name)}」及其 ${all.filter((x) => x.gid === group.id).length} 条结果会从工作台移除。</p>`,
          cancel + '<button class="btn danger" data-do="confirmDelete">移除</button>',
        );
    },
    confirmDelete: () => {
      run({ ...state(), groups: groups.filter((x) => x.id !== editing) }, { reset: false });
      dialog.close();
      editor.close();
      if (composer.active) composer.close();
      toast('策略已移除');
    },
  };
  function actionClick(e) {
    const t = e.target.closest('button,[data-selectrow]');
    if (!t || t.disabled) return;
    const d = t.dataset;
    if (d.do && Object.hasOwn(actions, d.do)) {
      if (t.closest('#newStrategy,#marketPanel') || d.do === 'cost') dismissFlyout();
      actions[d.do]();
      return;
    }
    if (d.quote) {
      if (d.quote === 'VIX') dataInfo();
      else switchAsset(d.quote);
      return;
    }
    if (d.symbol) {
      switchAsset(d.symbol);
      return;
    }
    if (d.years) {
      quick = +d.years;
      $('start').value = ago(chosen, quick);
      $('end').value = bounds(chosen)[1];
      showControls();
      rerun(false);
      return;
    }
    if (d.period) {
      switchPeriod(d.period);
      return;
    }
    if (d.bars) {
      const count = Number(d.bars);
      plot.set(plot.b - count + 1, plot.b);
      dismissFlyout();
      return;
    }
    if (d.view) {
      const priceChange = (mode === 'price') !== (d.view === 'price');
      mode = d.view;
      renderPlot(priceChange);
      return;
    }
    if (d.unit) {
      unit = d.unit;
      renderPlot(false);
      return;
    }
    if (d.riskPoint) {
      focus(riskAt(e).dataset.riskPoint);
      const row = document.querySelector('#strats .focus');
      const list = $('strats');
      if (row && list.scrollHeight > list.clientHeight)
        list.scrollTop +=
          row.getBoundingClientRect().top -
          list.getBoundingClientRect().top -
          (list.clientHeight - row.offsetHeight) / 2;
      const point = document.querySelector('#riskPlot [aria-pressed="true"]');
      if (!e.detail) point?.focus({ preventScroll: true });
      else riskHint(point);
      return;
    }
    if (d.toggle) {
      toggle(d.toggle);
      if (!e.detail) document.querySelector(`[data-toggle="${d.toggle}"]`)?.focus({ preventScroll: true });
      return;
    }
    if (d.focus) {
      const region = t.closest('#chartHeading') ? '#chartHeading' : '#strats';
      focus(d.focus);
      if (!e.detail)
        document.querySelector(`${region} [data-focus="${d.focus}"]`)?.focus({ preventScroll: true });
      return;
    }
    if (d.selectrow) {
      focus(d.selectrow);
      inspect();
      return;
    }
    if (d.preset) {
      openEditor();
      if (editor.open) useTemplate(+d.preset);
      return;
    }
    if (d.edit) {
      openConditions(d.edit, Number(d.variant) || 0);
      return;
    }
    if (d.editFromModal) {
      dialog.close();
      openConditions(d.editFromModal, current().ordinal || 0);
      return;
    }
    if (d.copy) {
      const s = all.find((x) => x.id === d.copy);
      dialog.close();
      openEditor();
      if (!editor.open) return;
      $('ruleName').value = (s.name + ' 副本').slice(0, 40);
      box.value = s.out.plan.code;
      selectCode(box.value.length);
      updateCode(true);
      return;
    }
    if (d.matrixCell) {
      focus(d.matrixCell);
      inspect();
      return;
    }
    if (d.tab) {
      tab = d.tab;
      page = 0;
      if (tab === 'matrix') matrixGroup = current().gid || '';
      renderTable();
      return;
    }
    if (d.sort) {
      order = sortBy === d.sort ? -order : d.sort === 'name' ? 1 : -1;
      sortBy = d.sort;
      renderTable();
      return;
    }
    if (d.log) {
      tab = 'trades';
      focus(d.log);
      return;
    }
    if (d.page) {
      page += +d.page;
      renderTable();
      $('results').scrollIntoView({ block: 'start', behavior: 'smooth' });
      return;
    }
    if (d.trace != null) {
      explainDay(+d.trace);
      return;
    }
    if (d.reveal != null) {
      dialog.close();
      mode = 'price';
      period = usingHours() ? 'hour' : 'day';
      renderPlot(true);
      plot.reveal(+d.reveal);
      $('chartCard').scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    if (d.locate != null) {
      mode = 'price';
      period = usingHours() ? 'hour' : 'day';
      renderPlot(true);
      plot.reveal(+d.locate);
      $('chartCard').scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    if (d.pick) {
      changePicker(d.pick);
      return;
    }
    if (d.cat) {
      category = d.cat;
      $('search').value = '';
      renderChoices();
      return;
    }
    if (d.configure != null) {
      customize(+d.configure);
      return;
    }
    if (d.item != null) {
      if (picker === 'templates') pickTemplate(+d.item);
      else insert(catalog[+d.item].code);
      return;
    }
    if (d.confirmTemplate != null) {
      dialog.close();
      useTemplate(+d.confirmTemplate);
      return;
    }
    if (d.op) {
      if (d.op === '( )') {
        const selection = box.value.slice(box.selectionStart, box.selectionEnd);
        insert('(' + selection + ')', true, selection ? 0 : -1);
      } else insert(d.op === '%' ? '%' : ' ' + d.op + ' ', true);
      return;
    }
    if (d.addto) appendCondition(d.addto);
  }
  document.addEventListener('click', actionClick);
  $('setup').addEventListener('submit', (e) => {
    e.preventDefault();
    if (rerun()) dismissFlyout();
  });
  $('setup').addEventListener('input', (e) => {
    if (e.target.id === 'frequency') return;
    if (e.target.id === 'start' || e.target.id === 'end') {
      quick = null;
      showControls();
    }
    draft();
  });
  document.addEventListener('change', (e) => {
    const el = e.target,
      v = el.value;
    switch (el.id) {
      case 'frequency':
        switchPeriod(v);
        break;
      case 'resultStrategy':
        focus(v);
        break;
      case 'subchart':
        sub = v;
        renderPlot(false);
        break;
      case 'overlay':
        overlay = v;
        renderPlot(false);
        break;
      case 'metricSelect':
        matrixMetric = v;
        renderTable();
        break;
      case 'groupSelect':
        matrixGroup = v;
        renderTable();
        break;
      case 'goPage':
        page = +v;
        renderTable();
        break;
    }
  });
  editor.addEventListener('cancel', (e) => {
    e.preventDefault();
    closeEditor();
  });
  box.addEventListener('input', () => updateCode());
  box.addEventListener('scroll', () => {
    $('lineNumbers').scrollTop = box.scrollTop;
  });
  for (const f of [box, $('lhs'), $('rhs')])
    f.addEventListener('focus', () => {
      targetField = f;
    });
  $('search').addEventListener('input', () => {
    category = '全部';
    renderChoices();
  });
  for (const event of ['mouseover', 'focusin'])
    $('choices').addEventListener(event, (e) => {
      const t = e.target.closest('[data-item]');
      if (t) explain((picker === 'templates' ? templates : catalog)[+t.dataset.item]);
    });
  document.addEventListener('keydown', (e) => {
    if (dialog.open || composer.active || $('research').open) return;
    if (e.key === 'Escape' && flyouts.some((p) => p.matches(':popover-open'))) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n' && !editor.open) {
      e.preventDefault();
      dismissFlyout();
      actions.compose();
      return;
    }
    if (desktop && !editor.open) {
      const command =
        e.ctrlKey && !e.shiftKey && !e.altKey
          ? { s: 'saveConfig', o: 'import', r: 'refreshMarket' }[e.key.toLowerCase()]
          : e.key === 'F11'
            ? 'expand'
            : e.key === 'F1'
              ? 'help'
              : null;
      if (command) {
        e.preventDefault();
        dismissFlyout();
        actions[command]();
        return;
      }
    }
    if (e.key === 'Escape' && $('chartCard').classList.contains('large')) expandChart();
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      if (editor.open) submitRule();
      else if (rerun()) dismissFlyout();
    }
  });

  let pendingBook = null;
  function commitBook(book, fromCache) {
    if (fromCache || !cfg) {
      DB = book.db;
      Hours = book.feed;
      return;
    }
    if (
      dirty ||
      $('setup').matches(':popover-open') ||
      editor.open ||
      composer.active ||
      dialog.open ||
      $('research').open
    ) {
      pendingBook = book;
      return;
    }
    const oldDaily = DB,
      oldHours = Hours,
      oldmarket = market;
    const oldHigh = bounds(cfg.symbol)[1];
    const previous = state();
    const focusWindow =
      mode === 'price' && plot.length
        ? {
            start: plot.rows[plot.a].start,
            end: plot.rows[plot.b].date,
            latest: plot.b === plot.length - 1,
            size: plot.size,
          }
        : null;
    const oldPage = page;
    try {
      pendingBook = null;
      DB = book.db;
      Hours = book.feed;
      const hi = bounds(cfg.symbol)[1];
      const updated = { ...cfg };
      if (quick !== null && cfg.end === oldHigh && hi > oldHigh) {
        updated.start = ago(cfg.symbol, quick);
        updated.end = hi;
      }
      const oldBars = oldHours[cfg.symbol].bars,
        newBars = Hours[cfg.symbol].bars;
      const changes =
        oldDaily !== DB ||
        (usingHours() &&
          (oldBars.at(-1)[0] !== newBars.at(-1)[0] ||
            oldBars.length !== newBars.length ||
            JSON.stringify(oldHours[cfg.symbol].payouts) !== JSON.stringify(Hours[cfg.symbol].payouts) ||
            JSON.stringify(oldHours[cfg.symbol].missing) !== JSON.stringify(Hours[cfg.symbol].missing) ||
            oldHours.VIX.bars.at(-1)[1] !== Hours.VIX.bars.at(-1)[1] ||
            JSON.stringify(oldBars.slice(-160)) !== JSON.stringify(newBars.slice(-160)) ||
            JSON.stringify(oldHours.VIX.bars.slice(-160)) !== JSON.stringify(Hours.VIX.bars.slice(-160))));
      if (changes) {
        run({ ...previous, settings: updated }, { persist: true, reset: false });
        if (oldPage > 0) {
          page = oldPage;
          renderTable();
        }
      } else {
        market.hourBook = Hours;
        if (usingHours() && mode === 'price') renderPlot(false);
      }
      if (focusWindow && mode === 'price') {
        if (focusWindow.latest) plot.latest(focusWindow.size);
        else {
          const index = plot.rows.findIndex((r) => r.date >= focusWindow.start);
          if (index >= 0) plot.set(index, index + focusWindow.size - 1);
        }
      }
    } catch (e) {
      DB = oldDaily;
      Hours = oldHours;
      market = oldmarket;
      run(previous, { reset: false });
      throw e;
    }
  }
  function applyPending() {
    if (pendingBook && !dirty && !editor.open && !composer.active && !dialog.open && !$('research').open) {
      try {
        commitBook(pendingBook, false);
      } catch {
        toast('新行情与当前区间不兼容，仍使用上次结果。');
      }
    }
  }
  $('setup').addEventListener('toggle', (e) => {
    if (e.newState === 'closed') applyPending();
  });
  editor.addEventListener('close', applyPending);
  dialog.addEventListener('close', applyPending);
  $('research').addEventListener('close', applyPending);
  const live = QLLive.create({ bridge: desktop, daily: DB, hours: Hours, notify: toast, commit: commitBook });
  async function boot() {
    await Promise.all([live.hydrate(), QLView.fontsReady()]);
    let cached = null;
    try {
      cached = JSON.parse(localStorage.getItem(STORAGE));
    } catch {
      savedOK = false;
    }
    try {
      if (cached?.follow != null && cached.settings && symbols.includes(cached.settings.symbol)) {
        const f = cached.settings.frequency || 'day';
        if ((f === 'hour' ? hoursAgo : yearsAgo).includes(cached.follow)) {
          cached.settings.start = ago(cached.settings.symbol, cached.follow, f);
          cached.settings.end = bounds(cached.settings.symbol, f)[1];
        }
      }
      run(cached || defaults(), { persist: !cached });
    } catch (e) {
      if (!cached) throw e;
      run(defaults(), { persist: false });
      toast('上次的方案无法读取，已展示示例。');
    }
    window.hengceReady = true;
    live.start();
  }
  boot().catch((e) => {
    window.hengceError = true;
    $('dirty').hidden = false;
    $('dirty').textContent = '初始化失败：' + e.message;
    console.error(e);
  });
})();
