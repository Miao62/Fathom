(function (root) {
  'use strict';

  const $ = (x) => document.getElementById(x),
    clamp = (x, l, h) => Math.max(l, Math.min(h, x));
  const finite = Number.isFinite,
    dark = () => !!root.QLView?.dark();
  let ink, grid;
  const compact = (n) =>
    Math.abs(n) >= 1e9
      ? (n / 1e9).toFixed(1) + 'B'
      : Math.abs(n) >= 1e6
        ? (n / 1e6).toFixed(1) + 'M'
        : Math.abs(n) >= 1e3
          ? (n / 1e3).toFixed(1) + 'K'
          : n.toFixed(1);
  const number = (x, d = 2) =>
    finite(x) ? x.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—';
  const pct = (x) => (finite(x) ? (x > 0 ? '+' : '') + number(x * 100) + '%' : '—');
  const esc = (s) =>
    String(s).replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
  function surface(el, w, h, dpr) {
    el.width = Math.round(w * dpr);
    el.height = Math.round(h * dpr);
    const c = el.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.font = root.QLView.chartFont(11.5);
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    c.lineCap = 'round';
    return c;
  }
  function stroke(c, x, y, X, Y, color, width = 1) {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(X, Y);
    c.stroke();
  }
  function text(c, txt, x, y, color = ink, align = 'left') {
    c.fillStyle = color;
    c.textAlign = align;
    c.fillText(txt, x, y);
  }
  function dot(c, x, y, color, r = 3.5) {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fill();
  }
  const line = (c, a, b, x, y, v, color, weight = 1.7) => {
    c.beginPath();
    let ready = false;
    for (let k = a; k <= b; k++) {
      const value = v(k);
      if (!finite(value)) {
        ready = false;
        continue;
      }
      if (ready) c.lineTo(x(k), y(value));
      else {
        c.moveTo(x(k), y(value));
        ready = true;
      }
    }
    c.lineWidth = weight;
    c.strokeStyle = color;
    c.stroke();
  };
  function ticks(min, max, count) {
    const span = Math.max(1e-10, max - min);
    const raw = span / count,
      scale = 10 ** Math.floor(Math.log10(raw));
    const step = ([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((k) => k * scale >= raw) || 10) * scale;
    const a = Math.floor(min / step + 1e-8),
      b = Math.ceil(max / step - 1e-8);
    return Array.from({ length: Math.max(2, b - a + 1) }, (_, i) => (a + i) * step);
  }

  function candles(m, run, period, overlay, sub) {
    const { first, n } = run.window;
    const ev = QLIndicators.evaluator(m),
      calc = (s) => ev.read(QLRules.parseExpr(s));
    const options = {
      ma: [
        ['MA20', dark() ? '#cdaa76' : '#936830'],
        ['MA200', dark() ? '#a99ec9' : '#75618f'],
      ],
      ema: [
        ['EMA12', dark() ? '#cdaa76' : '#936830'],
        ['EMA26', dark() ? '#a99ec9' : '#75618f'],
      ],
      boll: [
        ['BOLL_UP(20,2)', dark() ? '#bb9c71' : '#936830'],
        ['MA20', dark() ? '#8faec9' : '#516f8c'],
        ['BOLL_LOW(20,2)', dark() ? '#bb9c71' : '#936830'],
      ],
      none: [],
    };
    const lines = (options[overlay] || []).map(([s, color]) => ({ name: s, color, values: calc(s) }));
    if (overlay === 'rule') {
      const colors = [
        dark() ? '#cdaa76' : '#936830',
        dark() ? '#a99ec9' : '#75618f',
        dark() ? '#8faec9' : '#516f8c',
      ];
      for (const tr of run.tracked) {
        if (
          !/^(MA|EMA|WMA|BOLL_UP|BOLL_LOW|BOLL_MID|HHV|LLV|VWMA)\((CLOSE|HIGH|LOW|OPEN|[0-9])/.test(tr.name)
        )
          continue;
        lines.push({ ...tr, color: colors[lines.length] });
        if (lines.length === 3) break;
      }
    }
    const aux = sub === 'RSI' ? calc('RSI(14)') : sub === 'VIX' ? m.fields.VIX : null;
    const rows = QLCandles.rollup(m.bars, first, n, period, run.trades, lines, aux);
    return { rows, lines };
  }
  class Plot {
    constructor() {
      this.el = $('plot');
      this.nav = $('navPlot');
      this.tip = $('tip');
      this.bg = document.createElement('canvas');
      this.data = null;
      this.windows = new Map();
      this.a = this.b = 0;
      this.pointer = null;
      this.move = null;
      this.pending = 0;
      this.ro = new ResizeObserver(() => this.queue());
      this.ro.observe($('chartShell'));
      this.ro.observe(this.nav.parentElement);
      this.bind();
    }
    update(data, reset = true) {
      const previous = this.length;
      const dates = data.focus.out.window.dates;
      const key = [data.market.symbol, dates[0], dates.at(-1)].join('/');
      const tabKey = data.mode === 'price' ? data.period : 'performance';
      const sameHistory = this.history === key;
      const switched = sameHistory && this.view !== tabKey;
      const oldPrice = this.price;
      const oldCenter = oldPrice ? this.rows[Math.floor((this.a + this.b) / 2)].last : 0;
      const atEnd = this.b === this.length - 1;
      if (sameHistory) this.windows.set(this.view, [this.a, this.b]);
      else this.windows.clear();
      this.history = key;
      this.view = tabKey;
      this.data = data;
      this.price = data.mode === 'price';
      this.paintData = this.price
        ? candles(data.market, data.focus.out, data.period, data.overlay, data.sub)
        : null;

      this.rows = this.price ? this.paintData.rows : null;
      // The open bar is a display-only copy. It never enters the market used for indicators, signals or fills.
      if (this.price && data.period === 'hour' && data.currentBar) {
        const [start, end, o, h, l, c, v] = data.currentBar;
        const when = QLFeed.clock(start, data.market.symbol),
          prior = this.rows.at(-1);
        if (when > prior.date)
          this.rows.push({
            start: when,
            date: when,
            first: prior.last + 1,
            last: prior.last + 1,
            forming: true,
            prev: prior.c,
            o,
            h,
            l,
            c,
            v,
            aux: data.sub === 'VOL' ? v : NaN,
            fills: [],
            lines: this.paintData.lines.map(() => NaN),
          });
      }
      this.length = this.price ? this.rows.length : data.focus.out.window.n;

      if (switched && this.windows.has(tabKey)) {
        [this.a, this.b] = this.windows.get(tabKey);
      } else if (reset || !sameHistory || switched || previous !== this.length) {
        const n = this.price ? this.defaultSize() : this.length;
        this.a = this.length - n;
        if (switched && oldPrice && this.price && !atEnd) {
          const middle = this.rows.findIndex((r) => r.last >= oldCenter);
          this.a = clamp(middle - Math.floor(n / 2), 0, this.length - n);
        }
        this.b = this.a + n - 1;
      }
      this.pointer = null;
      this.move = null;
      this.tip.hidden = true;
      this.draw();
    }
    defaultSize() {
      const n = clamp(Math.floor((this.el.clientWidth - 78) / 13), 20, 88);
      return Math.min(this.length, n >= 57 ? 60 : n);
    }
    latest(n = this.defaultSize()) {
      this.set(this.length - n, this.length - 1);
    }
    refreshQuote(i = this.b) {
      if (!this.price || !this.g?.bar || !this.data.onPrice) return;
      // In standby show the rightmost native period. Its close and change
      // must not depend on window width or the last bucket's remainder.
      const hovering = !!this.pointer;
      const row = hovering ? this.g.bar(i) : this.rows[i];
      this.data.onPrice(row, this.paintData.lines, hovering, this.g.stride);
    }
    get size() {
      return this.b - this.a + 1;
    }
    get minimum() {
      return Math.min(this.length, this.price ? 5 : 10);
    }
    date(i) {
      return this.price ? this.rows[i].date : this.data.focus.out.window.dates[i];
    }
    value(item, i) {
      const { mode, unit } = this.data;
      if (mode === 'draw') return item.out.drawdown[i] * 100;
      const value = item.out.equity[i];
      return unit === 'amount' ? value : (value / item.out.reportConfig.capital - 1) * 100;
    }
    set(a, b) {
      const size = clamp(Math.round(b - a + 1), this.minimum, this.length);
      this.a = clamp(Math.round(a), 0, this.length - size);
      this.b = this.a + size - 1;
      this.pointer = null;
      this.tip.hidden = true;
      this.queue();
    }
    zoom(multiplier, anchor = 0.5) {
      const n = clamp(Math.round(this.size * multiplier), this.minimum, this.length);
      const a = this.a + (this.size - n) * anchor;
      this.set(a, a + n - 1);
    }
    reveal(idx) {
      if (!this.price) return;
      const i = this.rows.findIndex((r) => r.first <= idx && r.last >= idx);
      if (i < 0) return;
      const n = this.defaultSize();
      this.set(i - Math.floor(n / 2), i - Math.floor(n / 2) + n - 1);
      this.pointer = { i };
      this.draw();
      this.hover(i);
    }
    queue() {
      if (!this.pending)
        this.pending = requestAnimationFrame(() => {
          this.pending = 0;
          this.draw();
        });
    }
  }

  Plot.prototype.draw = function () {
    ink = dark() ? '#8995a0' : '#687376';
    grid = root.QLView.palette().grid;
    if (!this.data) return;
    const W = this.el.clientWidth,
      H = this.el.clientHeight;
    if (W < 80 || H < 50) return;
    const dpr = (this.dpr = Math.min(3, window.devicePixelRatio || 1));
    const c = surface(this.bg, W, H, dpr),
      { mode, unit, series, focus } = this.data;
    this.ctx = surface(this.el, W, H, dpr);
    const { a, b, price } = this;
    this.el.dataset.kind = mode;
    if (price) {
      QLCandles.draw(this, c, W, H, dpr);
      this.paintNav();
      this.restore();
      this.refreshQuote();
      if (this.pointer) this.hover(this.pointer.i, this.pointer.py, this.pointer.fill);
      return;
    }
    delete this.el.dataset.stride;
    delete this.el.dataset.count;
    this.el.setAttribute('aria-label', mode === 'return' ? '策略收益曲线' : '策略回撤曲线');
    const dollars = mode === 'return' && unit === 'amount';
    let min = Infinity,
      max = -Infinity;
    const add = (x) => {
      if (finite(x)) {
        min = Math.min(x, min);
        max = Math.max(x, max);
      }
    };
    for (const s of series) for (let i = a; i <= b; i++) add(this.value(s, i));
    if (a === 0) add(dollars ? focus.out.reportConfig.capital : 0);
    if (mode === 'draw') add(0);
    if (!finite(max) || !finite(min)) min = max = 0;
    if (max === min) {
      const pad = Math.abs(min) * 0.01 || 1;
      min -= pad;
      max += pad;
    }

    const T = 14,
      B = H - 28,
      R = W - 18;
    const levels = ticks(min, max, Math.max(3, Math.floor((B - T) / 48)));
    const step = levels[1] - levels[0],
      digits =
        step >= 1 && Number.isInteger(step) ? 0 : Math.min(5, Math.max(1, 1 - Math.floor(Math.log10(step))));
    const label = (value) =>
      (Math.abs(value) >= 1000000 || (Math.abs(value) >= 10000 && W < 550)
        ? (dollars ? '$' : '') + compact(value) + (dollars ? '' : '%')
        : (dollars ? '$' : '') + number(value, digits) + (dollars ? '' : '%')
      ).replace('-', '−');
    const L = Math.max(0, ...levels.map((x) => c.measureText(label(x)).width)) + 19;
    const width = Math.max(8, R - L);
    const spacing = width / Math.max(1, this.size - 1);
    const x = (i) => L + (i - a) * spacing;
    const lo = levels[0],
      hi = levels.at(-1),
      y = (v) => B - ((B - T) * (v - lo)) / (hi - lo);
    this.g = { x, y, L, T, R, B, W, H, spacing };
    for (const v of levels) {
      const pos = y(v);
      stroke(c, L, pos, R, pos, v === 0 ? root.QLView.palette().border : grid, 1);
      text(c, label(v), L - 10, pos, ink, 'right');
    }
    const divisions = Math.min(Math.max(1, Math.floor(width / (W < 520 ? 86 : 113))), this.size - 1);
    const span = QLCandles.spanDays(this.date(a), this.date(b));
    for (let j = 0; j <= divisions; j++) {
      const i = divisions ? Math.round(a + ((b - a) * j) / divisions) : a,
        d = this.date(i);
      const lbl = QLCandles.tickLabel(d, span);
      text(c, lbl, clamp(x(i), 25, W - 27), H - 10, ink, 'center');
    }
    {
      const order = series.slice().sort((u, v) => +(u.id === focus.id) - +(v.id === focus.id));
      for (const s of order) {
        const chosen = s.id === focus.id;
        const val = (i) => this.value(s, i);
        c.globalAlpha = chosen ? 1 : series.length <= 4 ? 0.85 : 0.73;
        if (series.length === 1) {
          const grad = c.createLinearGradient(0, T, 0, B);
          grad.addColorStop(0, s.color + '22');
          grad.addColorStop(1, s.color + '01');
          c.beginPath();
          c.moveTo(x(a), B);
          for (let i = a; i <= b; i++) c.lineTo(x(i), y(val(i)));
          c.lineTo(x(b), B);
          c.closePath();
          c.fillStyle = grad;
          c.fill();
        }
        line(c, a, b, x, y, val, s.color, chosen ? 1.85 : 1.35);
        dot(c, x(b), y(val(b)), root.QLView.palette().paper, 3.8);
        dot(c, x(b), y(val(b)), s.color, 2.6);
      }
      c.globalAlpha = 1;
    }
    const from = this.date(a),
      to = this.date(b);
    $('visibleRange').textContent =
      from +
      ' — ' +
      to +
      (W >= 525
        ? `  ·  ${this.size.toLocaleString('en-US')} ${this.data.market.hourly ? '根小时线' : '日'}`
        : '');
    this.paintNav();
    this.restore();
    if (this.pointer) this.hover(this.pointer.i, this.pointer.py);
  };
  Plot.prototype.restore = function () {
    if (!this.ctx) return;
    const { W, H } = this.g;
    this.ctx.clearRect(0, 0, W, H);
    this.ctx.drawImage(this.bg, 0, 0, W, H);
  };

  Plot.prototype.paintNav = function () {
    const w = this.nav.clientWidth,
      h = this.nav.clientHeight;
    if (w < 10 || h < 10) return;
    const c = surface(this.nav, w, h, this.dpr);
    const { length: n, a, b } = this;

    c.fillStyle = dark() ? '#192129' : '#eeeee8';
    c.fillRect(5, 0, w - 10, h);
    if (this.price) QLCandles.mini(c, this.rows, w, h);
    else {
      const v = (i) => this.value(this.data.focus, i);
      let lo = Infinity,
        hi = -Infinity;
      for (let i = 0; i < n; i++) {
        lo = Math.min(lo, v(i));
        hi = Math.max(hi, v(i));
      }
      const x = (i) => 6 + ((w - 12) * i) / Math.max(1, n - 1),
        y = (z) => h - 5 - ((h - 10) * (z - lo)) / (hi - lo || 1);
      line(c, 0, n - 1, x, y, v, dark() ? '#819da5' : '#92a6a5', 1);
    }
    const l = 6 + ((w - 12) * a) / n,
      r = 6 + ((w - 12) * (b + 1)) / n;
    c.fillStyle = dark() ? '#0e131944' : '#f4f2ec60';
    c.fillRect(5, 0, l - 5, h);
    c.fillRect(r, 0, w - 5 - r, h);
    c.fillStyle = root.QLView.palette().green + '13';
    c.fillRect(l, 0, r - l, h);
    c.strokeStyle = root.QLView.palette().green + '91';
    c.lineWidth = 1;
    c.strokeRect(l, 0.5, r - l, h - 1);
    for (const xx of [l, r]) {
      c.fillStyle = dark() ? '#336e61' : '#568579';
      c.beginPath();
      c.roundRect(xx - 4.5, 0, 9, h, 3);
      c.fill();
      for (const off of [-1.3, 1.3]) stroke(c, xx + off, h * 0.37, xx + off, h * 0.63, '#e0efe9', 1);
    }
    this.navGeom = { l, r, w };
  };
  Plot.prototype.hover = function (i, py, fill) {
    if (!this.g) return;
    const { x, y, L, T, R, B, H, W } = this.g;
    i = clamp(i, this.a, this.b);
    // Hovering a badge reads the actual execution, not the price of the
    // whitespace above or below its wick. A bucket can contain both sides.
    const hit = fill && this.price && this.g.markers.find((m) => m.fill === fill && this.g.list[m.index] === this.g.bar(i));
    this.pointer = { i, py, fill: hit?.fill };
    if (hit) py = y(fill.price);
    const c = this.ctx;
    this.restore();
    c.save();
    c.setLineDash([3, 4]);
    stroke(c, x(i), T - 6, x(i), H - 22, dark() ? '#85909d' : '#939c9c');
    if (finite(py) && py >= T && py <= B) stroke(c, L, py, R, py, dark() ? '#6d7e86' : '#a5aeae');
    c.restore();
    const { focus, series, sub } = this.data;
    const pair = (name, value, swatch = '', symbol = '') =>
      `<div class="tipRow"><span>${swatch ? `<i class="dot" aria-hidden="true" style="--swatch:${swatch}">${symbol}</i>` : ''}<em class="ellipse">${esc(name)}</em></span><b>${esc(value)}</b></div>`;
    let body = `<b>${this.date(i)}${this.data.market.hourly ? ' ' + QLFeed.zone(this.data.market.symbol) : ''}</b>`;
    if (this.price) {
      const bar = this.g.bar(i),
        m = this.data.market;
      this.refreshQuote(i);
      QLCandles.cursor(c, this.g, i, py, hit);

      if (bar.start !== bar.date)
        body = `<b>${bar.start} — ${bar.date}${m.hourly ? ' ' + QLFeed.zone(m.symbol) : ''}</b>`;
      const idx = focus.out.window.first + bar.last;
      if (bar.forming) body += pair('末根未收盘', '不计入回测');
      else {
        if (sub !== 'VIX')
          body += pair(m.fields.VIX_NEW[idx] ? 'VIX' : 'VIX · 沿用', number(m.fields.VIX[idx]));
        body += pair('收盘状态', focus.out.position[bar.last] ? '持仓' : '空仓');
      }
      if (this.data.marks && bar.fills.length) {
        const colors = root.QLView.palette();
        // Keep the most recent trades readable even on small canvases. A
        // grouped quote always reports its full count and any omitted fills.
        const limit = clamp(Math.floor((H - $('chartHeading').offsetHeight - 140) / 54), 1, 6);
        const shown = bar.fills.slice(-limit);
        if (hit && !shown.includes(fill)) shown[0] = fill;
        if (bar.fills.length > shown.length)
          body += `<div class="moreFills">共 ${bar.fills.length} 笔，显示${hit ? '其中' : '最近'} ${shown.length} 笔 · 详见交易明细</div>`;
        for (const trade of shown) {
          const buy = trade.side === 'buy';
          body +=
            `<div class="fillInfo ${trade.side}${hit?.fill === trade ? ' targeted' : ''}">` +
            pair(
              (buy ? '买入 ' : '卖出 ') + trade.date,
              '$' + number(trade.price),
              buy ? colors.tradeBuy : colors.tradeSell,
              buy ? 'B' : 'S',
            );
          if (!buy)
            body += pair(
              '本轮盈亏',
              (trade.profit < 0 ? '−' : trade.profit > 0 ? '+' : '') +
                '$' +
                number(Math.abs(trade.profit)) +
                '  (' +
                pct(trade.rate) +
                ')',
            );
          body += '</div>';
        }
      }
    } else {
      const max = Math.max(4, Math.floor((H - 57) / 24));
      const sorted = series.slice().sort((a, b) => this.value(b, i) - this.value(a, i));
      for (const [k, s] of sorted.entries()) {
        const val = this.value(s, i);
        dot(c, x(i), y(val), 'white', 4.8);
        dot(c, x(i), y(val), s.color, 3);
        if (k < max)
          body += pair(
            s.name,
            this.data.mode === 'return' && this.data.unit === 'amount' ? '$' + number(val) : pct(val / 100),
            s.color,
          );
      }
      if (sorted.length > max)
        body += `<div class="smallText muted">另有 ${sorted.length - max} 组，详见表格</div>`;
    }
    this.tip.innerHTML = body;
    this.tip.hidden = false;
    const rightEdge = Math.max(x(i), hit?.x ?? x(i)) + 18;
    const leftEdge = Math.min(x(i), hit?.x ?? x(i)) - 18;
    const left = rightEdge + this.tip.offsetWidth < W ? rightEdge : leftEdge - this.tip.offsetWidth;
    this.tip.style.left = clamp(left, 2, W - this.tip.offsetWidth - 2) + 'px';
    const minY = this.price
      ? Math.min($('chartHeading').offsetHeight + 12, H - this.tip.offsetHeight - 1)
      : 1;
    this.tip.style.top =
      clamp((py || H * 0.42) - this.tip.offsetHeight / 2, Math.max(1, minY), H - this.tip.offsetHeight - 1) +
      'px';
  };
  Plot.prototype.bind = function () {
    const el = this.el,
      nav = this.nav;
    const local = (e, element) => e.clientX - element.getBoundingClientRect().left;
    const inspect = (e) => {
      const rect = el.getBoundingClientRect();
      const px = e.clientX - rect.left, py = e.clientY - rect.top;
      if (!this.price) return this.hover(this.a + Math.round((px - this.g.L) / this.g.spacing), py);
      const hit = this.g.tradeAt(px, py);
      const i = hit ? this.a + hit.index * this.g.stride : this.g.indexAt(px);
      this.hover(i, py, hit?.fill);
    };
    // Offer the gestures once, on first use. Do not cover a fresh chart or
    // keep nagging when the user already scrolls or drags.
    const hint = $('chartHint');
    const dismiss = () => (hint.hidden = true);
    el.addEventListener(
      'pointerenter',
      () => {
        try {
          if (localStorage.getItem('fathom.gestures.1')) return;
          localStorage.setItem('fathom.gestures.1', '1');
        } catch {}
        hint.hidden = false;
        setTimeout(dismiss, 3200);
      },
      { once: true },
    );
    el.addEventListener('wheel', dismiss, { once: true, passive: true });
    el.addEventListener('pointerleave', dismiss);
    el.addEventListener('pointerdown', (e) => {
      dismiss();
      if (e.button !== 0 || !this.g) return;
      el.setPointerCapture(e.pointerId);
      this.move = { origin: e.clientX, a: this.a, b: this.b };
      el.style.cursor = 'grabbing';
      inspect(e);
    });
    el.addEventListener('pointermove', (e) => {
      if (!this.g) return;
      if (this.move && this.size < this.length) {
        const shift = (this.move.origin - e.clientX) / this.g.spacing;
        if (Math.abs(this.move.origin - e.clientX) >= 3) this.set(this.move.a + shift, this.move.b + shift);
      } else inspect(e);
    });
    const endMove = () => {
      this.move = null;
      el.style.cursor = 'crosshair';
    };
    el.addEventListener('pointerup', endMove);
    el.addEventListener('pointercancel', endMove);
    el.addEventListener('pointerleave', () => {
      if (!this.move) {
        this.pointer = null;
        this.tip.hidden = true;
        this.restore();
        this.refreshQuote();
      }
    });
    el.addEventListener(
      'wheel',
      (e) => {
        if (!this.g || e.ctrlKey || e.metaKey) return;
        if (this.size === this.length && e.deltaY > 0) return;
        e.preventDefault();
        this.zoom(e.deltaY > 0 ? 1.27 : 0.8, clamp((local(e, el) - this.g.L) / (this.g.R - this.g.L), 0, 1));
      },
      { passive: false },
    );
    el.addEventListener('dblclick', () => this.set(0, this.length - 1));
    el.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        this.hover((this.pointer?.i ?? this.b) + (e.key === 'ArrowLeft' ? -1 : 1) * (this.g.stride || 1));
      } else if (e.key === 'Escape') {
        this.pointer = null;
        this.tip.hidden = true;
        this.restore();
        this.refreshQuote();
      } else if (e.key === 'Home') this.set(0, this.length - 1);
      else if (['+', '=', '-'].includes(e.key)) this.zoom(e.key === '-' ? 1.25 : 0.8);
    });
    let drag = null;
    nav.addEventListener('pointerdown', (e) => {
      if (!this.navGeom || e.button !== 0) return;
      const x = local(e, nav),
        { l, r, w } = this.navGeom;
      nav.setPointerCapture(e.pointerId);
      let op =
        Math.min(Math.abs(x - l), Math.abs(x - r)) <= 10
          ? Math.abs(x - l) < Math.abs(x - r)
            ? 'left'
            : 'right'
          : 'pan';
      if (op === 'pan' && (x < l || x > r)) {
        const m = ((x - 6) / (w - 12)) * this.length;
        this.set(m - this.size / 2, m + this.size / 2 - 1);
      }
      drag = { x, a: this.a, b: this.b, op };
    });
    nav.addEventListener('pointermove', (e) => {
      if (!this.navGeom) return;
      const x = local(e, nav),
        { l, r, w } = this.navGeom;
      if (!drag) {
        nav.style.cursor = Math.min(Math.abs(x - l), Math.abs(x - r)) <= 10 ? 'ew-resize' : 'grab';
        return;
      }
      const step = Math.round(((x - drag.x) / (w - 12)) * this.length);
      if (drag.op === 'left') this.set(clamp(drag.a + step, 0, drag.b - this.minimum + 1), drag.b);
      else if (drag.op === 'right')
        this.set(drag.a, clamp(drag.b + step, drag.a + this.minimum - 1, this.length - 1));
      else this.set(drag.a + step, drag.b + step);
    });
    nav.addEventListener('pointerup', () => {
      drag = null;
    });
    nav.addEventListener('pointercancel', () => {
      drag = null;
    });
    nav.addEventListener('dblclick', () => this.set(0, this.length - 1));
  };
  root.QLPlot = Plot;
})(globalThis);
