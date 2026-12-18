(function (root) {
  'use strict';
  // Set the color scheme before the first paint, including in the offline file.
  const key = 'hengce.theme.1',
    el = document.documentElement;
  function set(value, persist = true) {
    el.dataset.theme = value === 'light' ? 'light' : 'dark';
    if (persist)
      try {
        localStorage.setItem(key, el.dataset.theme);
      } catch {}
  }
  let initial;
  try {
    initial = localStorage.getItem(key);
  } catch {}
  set(initial, false);
  const dark = () => el.dataset.theme === 'dark';
  // Canvas snapshots do not automatically repaint when a webfont arrives.
  // Load the two embedded faces before the first measurement. If the host
  // blocks a font, the same system fallbacks remain usable in CSS and Canvas.
  function fontsReady() {
    if (!document.fonts) return Promise.resolve();
    return Promise.allSettled([
      document.fonts.load('500 14px "Fathom Figures"', '0.19%'),
      document.fonts.load('400 14px "Fathom Han"', '策略回测'),
    ]);
  }
  let chartFamily;
  function chartFont(size, weight = 420) {
    chartFamily ||= getComputedStyle(el).getPropertyValue('--figures').trim() || 'sans-serif';
    return `${weight} ${size}px ${chartFamily}`;
  }
  // Resolve paint colours once per theme. Canvas cannot use CSS variables directly.
  let active;
  function palette() {
    if (active?.theme === el.dataset.theme) return active;
    const style = getComputedStyle(el);
    const value = (key) => style.getPropertyValue('--' + key).trim();
    active = { theme: el.dataset.theme };
    for (const key of [
      'paper',
      'bg',
      'field',
      'ink',
      'secondary',
      'quiet',
      'green',
      'red',
      'gold',
      'blue',
      'sell',
      'tradeBuy',
      'tradeSell',
      'buyPaper',
      'sellPaper',
      'line',
      'border',
      'edge',
      'grid',
      'labLow',
      'labMid',
      'labHigh',
    ]) {
      active[key] = value(key);
    }
    return active;
  }
  // Preserve extremes in each bin when fitting long histories to a small SVG.
  function series(values, columns) {
    const points = [],
      size = values.length,
      step = Math.max(1, (size - 2) / columns);
    if (!size) return points;
    points.push([0, values[0]]);
    for (let x = 1; x < size - 1; x += step) {
      const start = Math.floor(x),
        end = Math.min(size - 1, Math.floor(x + step));
      let min = start,
        max = start;
      for (let i = start + 1; i < end; i++) {
        if (values[i] < values[min]) min = i;
        if (values[i] > values[max]) max = i;
      }
      const a = Math.min(min, max),
        b = Math.max(min, max);
      points.push([a, values[a]]);
      if (b !== a) points.push([b, values[b]]);
    }
    if (size > 1) points.push([size - 1, values[size - 1]]);
    return points;
  }
  function path(points, n, w, h, min, max, pad = 2) {
    const scale = Math.max(1, n - 1);
    return points
      .map(([i, v], j) => {
        const x = pad + ((w - 2 * pad) * i) / scale;
        const y = min === max ? h / 2 : pad + ((h - 2 * pad) * (max - v)) / (max - min);
        return (j ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1);
      })
      .join('');
  }

  // The rail is a single, independently scaled equity trace.
  function spark(values) {
    const pts = series(values, 116);
    const ys = pts.map((x) => x[1]);
    const w = 200, h = 34;
    const d = path(pts, values.length, w, h, Math.min(...ys), Math.max(...ys));
    return `<svg aria-hidden="true" class="miniTrace" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" fill="none">
      <path d="${d}" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.25" vector-effect="non-scaling-stroke"/>
    </svg>`;
  }

  // Zero belongs to both scales. A single common range keeps the bar lengths
  // honest when the strategy and the benchmark fall on opposite sides of zero.
  function comparison(selected, baseline) {
    const lo = Math.min(0, selected, baseline),
      hi = Math.max(0, selected, baseline);
    const scale = hi - lo || 1;
    const zero = (-lo / scale) * 100;
    const bar = (value) => ({
      left: ((Math.min(0, value) - lo) / scale) * 100,
      width: (Math.abs(value) / scale) * 100,
    });
    return { zero, selected: bar(selected), baseline: bar(baseline) };
  }

  function riskScale(stats) {
    // Round the bounds outwards, keeping enough room for small hourly samples.
    function bound(value) {
      if (value <= 0) return 0;
      const factor = 10 ** Math.floor(Math.log10(value));
      return (Math.ceil((value / factor) * 2) * factor) / 2;
    }
    const minX = -bound(Math.max(0.01, ...stats.map((s) => -s.maxDD)));
    const minY = -bound(Math.max(0, ...stats.map((s) => -s.total)));
    const maxY = bound(Math.max(minY ? 0 : 0.01, ...stats.map((s) => s.total)));
    const top = (v) => ((maxY - v) / (maxY - minY)) * 100;
    const point = (s) => ({ x: (1 - s.maxDD / minX) * 100, y: top(s.total) });
    return { minX, minY, maxY, zero: top(0), point };
  }
  function preview(equity, hold, capital) {
    const a = series(equity, 245),
      b = series(hold, 245);
    const ys = a.concat(b).map((x) => x[1]);
    const min = Math.min(capital, ...ys),
      max = Math.max(capital, ...ys);
    const w = 302,
      h = 122;
    const moneyPath = (pts) => path(pts, equity.length, w, h, min, max, 4);
    const curve = moneyPath(a),
      zero = moneyPath([
        [0, capital],
        [equity.length - 1, capital],
      ]);
    return `<svg class="vTrace" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="本策略与长期持有在相同本金下的资金曲线" fill="none" stroke-linecap="round" stroke-linejoin="round"><defs><linearGradient id="previewFill" x1="0" y1="0" x2="0" y2="1"><stop stop-color="var(--green)" stop-opacity=".145"/><stop offset="1" stop-color="var(--green)" stop-opacity=".01"/></linearGradient></defs>
      <path d="M3 5H299 M3 32H299 M3 60H299 M3 88H299 M3 117H299" stroke="var(--grid)" />
      <path d="${zero}" stroke="var(--quiet)" stroke-dasharray="3 5" opacity=".6"/>
      <path d="${curve} L298 122H4Z" fill="url(#previewFill)"/>
      <path d="${moneyPath(b)}" stroke="var(--blue)" stroke-width="1.25" opacity=".78"/>
      <path d="${curve}" stroke="var(--green)" stroke-width="1.5" />
      </svg>`;
  }
  root.QLView = { set, dark, spark, preview, palette, comparison, riskScale, chartFont, fontsReady };
})(globalThis);
