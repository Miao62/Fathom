(function (root) {
  'use strict';

  const finite = Number.isFinite;
  const clip = (x, a, b) => Math.min(b, Math.max(a, x));
  const dark = () => !!root.QLView?.dark();
  // The geometry helpers also run outside the browser in the engine tests.
  const fallback = {
    green: '#0e6f60',
    red: '#c44943',
    tradeBuy: '#225dab',
    tradeSell: '#985500',
    buyPaper: '#edf5ff',
    sellPaper: '#fff4de',
    quiet: '#717a7b',
    grid: 'rgba(36,43,46,.065)',
    paper: '#faf9f5',
  };
  let paint, ink, grid;
  function paletteForTheme() {
    paint = root.QLView?.palette?.() || fallback;
    ink = dark() ? '#8995a0' : '#687376';
    grid = paint.grid;
  }
  paletteForTheme();
  const quote = (x, digits = 2) =>
    x.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits });
  const compact = (n) =>
    Math.abs(n) >= 1e12
      ? (n / 1e12).toFixed(1) + 'T'
      : Math.abs(n) >= 1e9
        ? (n / 1e9).toFixed(1) + 'B'
        : Math.abs(n) >= 1e6
          ? (n / 1e6).toFixed(1) + 'M'
          : Math.abs(n) >= 1e3
            ? (n / 1e3).toFixed(1) + 'K'
            : n.toFixed(0);
  function colors(redUp) {
    paletteForTheme();
    const { green, red, quiet } = paint;
    return { up: redUp ? red : green, down: redUp ? green : red, flat: quiet };
  }
  function tone(row, palette) {
    return row.c === row.o ? palette.flat : row.c > row.o ? palette.up : palette.down;
  }
  function groupOf(date, period) {
    if (period === 'month') return date.slice(0, 7);
    if (period === 'week') return Math.floor((Date.parse(date) / 86400000 + 3) / 7); // Monday to Sunday
    return date;
  }
  function rollup(bars, first, n, period, trades, lines = [], aux = null) {
    const rows = [],
      byIndex = new Map(trades.map((t) => [t.idx, t]));
    for (let j = 0; j < n; j++) {
      const i = first + j,
        [date, o, h, l, c, v] = bars[i],
        group = groupOf(date, period);
      if (!rows.length || rows.at(-1).group !== group)
        rows.push({
          group,
          start: date,
          first: j,
          prev: i > 0 ? bars[i - 1][4] : NaN,
          o,
          h,
          l,
          c,
          v: 0,
          fills: [],
        });
      const bar = rows.at(-1);
      bar.date = date;
      bar.h = Math.max(h, bar.h);
      bar.l = Math.min(l, bar.l);
      bar.c = c;
      bar.v += v;
      bar.last = j;
      if (byIndex.has(j)) bar.fills.push(byIndex.get(j));
      bar.aux = aux ? aux[i] : bar.v;
      bar.lines = lines.map((x) => x.values[i]);
    }

    return rows;
  }
  // All candles (including zoomed-out display buckets) use first O, max H, min L and last C.
  function join(rows, from, to, sub) {
    if (from === to) return rows[from];
    const start = rows[from],
      end = rows[to];
    let h = start.h,
      l = start.l,
      v = 0;
    const fills = [];
    for (let i = from; i <= to; i++) {
      const b = rows[i];
      h = Math.max(h, b.h);
      l = Math.min(l, b.l);
      v += b.v;
      fills.push(...b.fills);
    }
    return {
      start: start.start,
      date: end.date,
      first: start.first,
      last: end.last,
      o: start.o,
      prev: start.prev,
      c: end.c,
      h,
      l,
      v,
      aux: sub === 'VOL' ? v : end.aux,
      lines: end.lines,
      fills,
      count: to - from + 1,
      forming: !!end.forming,
    };
  }
  function bucket(rows, a, b, maxCount, sub) {
    const stride = Math.max(1, Math.ceil((b - a + 1) / Math.max(1, maxCount)));
    const list = [];
    for (let k = a; k <= b; k += stride) list.push(join(rows, k, Math.min(b, k + stride - 1), sub));
    return { stride, list };
  }
  function scale(min, max, pixels) {
    const range = Math.max(0.01, max - min);
    // Keep the top quote, a letter above the highest wick and a letter
    // below the lowest wick clear. Toggling markers never rescales prices.
    const top = Math.min(0.285, 65 / Math.max(1, pixels));
    const bottom = Math.min(0.19, 43 / Math.max(1, pixels));
    const span = range * Math.max(1.26, 1.125 / (1 - top), 1.135 / (1 - bottom), 1 / (1 - top - bottom));
    const low = min - Math.max(range * 0.125, bottom * span),
      high = max + Math.max(range * 0.135, top * span);
    const stepFloor = (high - low) / Math.max(3, Math.floor(pixels / 40));
    const unit = 10 ** Math.floor(Math.log10(stepFloor));
    const step =
      ([1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 7.5, 8, 10].find((n) => n * unit >= stepFloor) || 10) * unit;
    const levels = [];
    for (let m = Math.ceil(low / step); m <= Math.floor(high / step) && levels.length < 18; m++)
      if (m >= 0 || min < 0) levels.push(m === 0 ? 0 : m * step);
    return { low, high, levels, step };
  }
  function segment(ctx, x1, y1, x2, y2, col, width = 1) {
    ctx.beginPath();
    ctx.strokeStyle = col;
    ctx.lineWidth = width;
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  function text(ctx, str, x, y, col = ink, align = 'left') {
    ctx.textAlign = align;
    ctx.fillStyle = col;
    ctx.fillText(str, x, y);
  }
  const labelFont = root.QLView?.chartFont?.(11.5, 500) || '500 11.5px sans-serif';
  function pill(c, str, x, y, tint, axis) {
    c.save();
    c.font = labelFont;
    const w = Math.ceil(c.measureText(str).width) + 12;
    // Hover is painted over a cached chart. Clear the full tick under a
    // moving label so a date or price never leaves a few stray digits.
    if (axis) {
      if (axis.center) x = clip(x - w / 2, axis.L, axis.R - w);
      for (const tick of axis.ticks) {
        if (tick.x < x + w + 3 && tick.x + tick.w > x - 3 && Math.abs(tick.y - y) < 23) {
          c.clearRect(tick.x, tick.y - tick.h / 2, tick.w, tick.h);
        }
      }
    }
    c.beginPath();
    c.roundRect(x + 0.5, y - 9.5, w - 1, 19, 4);
    c.fillStyle = paint.paper;
    c.fill();
    c.fillStyle = tint + '17';
    c.fill();
    c.strokeStyle = tint + '65';
    c.lineWidth = 1;
    c.stroke();
    text(c, str, x + w / 2, y + 0.5, tint, 'center');
    c.restore();
  }
  function path(ctx, rows, x, y, get, color, width) {
    ctx.beginPath();
    let gap = true;
    rows.forEach((r, i) => {
      const v = get(r);
      if (!finite(v)) {
        gap = true;
        return;
      }
      if (gap) ctx.moveTo(x(i), y(v));
      else ctx.lineTo(x(i), y(v));
      gap = false;
    });
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  // Align both the body and the one- or two-pixel wick to physical pixels, even at 125% DPI.
  function geometry(bar, xx, y, spacing, dpr) {
    const wick = Math.max(1, Math.round(1.15 * dpr));
    const middle = (Math.round(xx * dpr - wick / 2) + wick / 2) / dpr;
    const limit = Math.min(39, spacing * 0.74);
    let width = Math.max(1, Math.round(limit * dpr));
    if ((width - wick) % 2 !== 0) width = Math.max(wick, width - 1);
    const top = Math.round(y(Math.max(bar.o, bar.c)) * dpr),
      bottom = Math.round(y(Math.min(bar.o, bar.c)) * dpr);
    return {
      mid: middle,
      bodyLeft: middle - width / dpr / 2,
      bodyWidth: width / dpr,
      bodyTop: top / dpr,
      bodyHeight: Math.max(bottom - top, Math.max(1, Math.round(dpr))) / dpr,
      wickLeft: middle - wick / dpr / 2,
      wickWidth: wick / dpr,
      wickTop: Math.round(y(bar.h) * dpr) / dpr,
      wickBottom: Math.round(y(bar.l) * dpr) / dpr,
    };
  }
  function candle(c, g, fill) {
    c.fillStyle = fill;
    c.fillRect(g.wickLeft, g.wickTop, g.wickWidth, Math.max(g.wickWidth, g.wickBottom - g.wickTop));
    c.fillRect(g.bodyLeft, g.bodyTop, g.bodyWidth, g.bodyHeight);
  }

  // Coordinates are measured in display candles. A week, month or zoom bucket
  // can contain several entries, exits and a short final subperiod. Sample the
  // original post-open holdings for interval analysis, separately from fills.
  function holdingSpans(list, position) {
    const spans = [];
    let start = null;
    for (let k = 0; k < list.length; k++) {
      const { first, last } = list[k];
      for (let j = first; j <= last; j++) {
        const held = !!position[j]; // display-only, still-forming bars are excluded
        if (held === (start !== null)) continue;
        const at = k + (j - first) / (last - first + 1);
        if (held) start = at;
        else {
          spans.push([start, at]);
          start = null;
        }
      }
    }
    if (start !== null) spans.push([start, list.length]);
    return spans;
  }

  // Keep the whole square outside the local envelope of candles. A narrow
  // wick and a wide real body each need clearance, including their neighbors.
  function labelY(x, ideal, d, r, box, pitch, positions, placed) {
    const padding = r + (r >= 11 ? 7 : 5);
    const lo = Math.max(0, Math.floor((x - box.L - padding) / pitch));
    const hi = Math.min(positions.length - 1, Math.floor((x - box.L + padding) / pitch));
    let y = d * ideal;
    for (let i = lo; i <= hi; i++) {
      const g = positions[i], dx = Math.abs(g.mid - x);
      if (dx < padding + g.wickWidth / 2)
        y = Math.max(y, (d > 0 ? g.wickBottom : -g.wickTop) + r + 10);
      if (dx < padding + g.bodyWidth / 2)
        y = Math.max(y, (d > 0 ? g.bodyTop + g.bodyHeight : -g.bodyTop) + padding);
    }
    const nearby = [];
    for (let i = placed.length - 1; i >= 0; i--) {
      const m = placed[i];
      if (x - m.pinX > r * 6) break;
      if (Math.abs(x - m.x) < r + m.r + 4) nearby.push(d * m.y);
    }
    for (const center of nearby.sort((a, b) => a - b)) {
      const gap = r * 2 + 4;
      if (center - gap >= y) break;
      y = Math.max(y, center + gap);
    }
    return d * y;
  }

  // One pin per displayed candle and side, even if a zoom bucket contains
  // several executions. Its letter can move, but its wick and fills cannot.
  function tradeMarkers(list, positions, box) {
    const { L, R, T, B } = box;
    const pitch = (R - L) / list.length;
    const r = pitch >= 12 && B - T >= 285 ? 11 : 9;
    const markers = [];
    for (const [index, bar] of list.entries()) {
      if (!bar.fills.length) continue;
      for (const buy of [true, false]) {
        const side = buy ? 'buy' : 'sell';
        const fill = bar.fills.findLast((t) => t.side === side);
        if (!fill) continue;
        const d = buy ? 1 : -1;
        const g = positions[index];
        const pinX = g.mid, pinY = (buy ? g.wickBottom : g.wickTop) + d * 6;
        const x = clip(pinX, L + r + 1, R - r - 1);
        const y = pinY + d * (r + (r === 11 ? 11 : 9));
        markers.push({ index, buy, pinX, pinY, x, y, fill, r: 0 });
      }
    }

    // When many trades are compressed into a short span, preserve every
    // pin and expand compact labels on pointer or keyboard focus.
    const dense = markers.length * (r + 2) > R - L;
    const lastX = [-Infinity, -Infinity];
    const slot = 2 * r + 5;
    const placed = [];
    for (const m of markers) {
      const side = Number(m.buy);
      const compact = dense && m.pinX - lastX[side] < r * 4;
      const d = m.buy ? 1 : -1;
      const home = m.x, ideal = m.y;
      let best = Infinity;
      for (const dx of [0, -r / 2, r / 2, -r, r, slot, -slot]) {
        const x = clip(home + dx, L + r + 1, R - r - 1);
        const y = labelY(x, ideal, d, r, box, pitch, positions, compact ? [] : placed);
        const ceiling = x < L + 365 ? T + 22 : T;
        if (y - r < ceiling || y + r > B - 1) continue;
        let cost = Math.abs(y - ideal) + 1.45 * Math.abs(x - m.pinX);
        // Prefer a short fan of separate leaders over stacking a second
        // label directly behind the first one.
        if (!compact) {
          for (let i = placed.length - 1; i >= 0; i--) {
            const prev = placed[i];
            if (m.pinX - prev.pinX > 2 * slot) break;
            const t = (prev.y - m.pinY) / (y - m.pinY);
            if (t > 0 && t < 1 && Math.abs(m.pinX + t * (x - m.pinX) - prev.x) < r + 2)
              cost += 2 * slot;
          }
        }
        if (cost < best) {
          best = cost;
          m.x = x;
          m.y = y;
          m.r = compact ? 0 : r;
        }
        if (!cost) break;
      }
      if (m.r) {
        lastX[side] = m.pinX;
        placed.push(m);
      }
    }
    return markers;
  }

  // Trade direction does not depend on the user's candle color convention.
  const tradeColor = (mark) => mark.buy ? paint.tradeBuy : paint.tradeSell;
  function badge(c, marker, active = false) {
    const { buy, x, y, r } = marker;
    if (!r && !active) return;
    const size = r || 9;
    const color = tradeColor(marker);
    c.beginPath();
    c.roundRect(x - size, y - size, size * 2, size * 2, 3);
    c.lineWidth = 5;
    c.strokeStyle = paint.paper;
    c.stroke();
    c.fillStyle = active ? color : buy ? paint.buyPaper : paint.sellPaper;
    c.fill();
    c.lineWidth = active ? 1.8 : 1.3;
    c.strokeStyle = color;
    c.stroke();
    const fontSize = size >= 11 ? 14 : 12.5;
    c.font = root.QLView?.chartFont?.(fontSize, 650) || `650 ${fontSize}px sans-serif`;
    c.textBaseline = 'alphabetic';
    text(c, buy ? 'B' : 'S', x, y + fontSize * 0.36, active ? paint.paper : color, 'center');
  }

  function trades(c, markers) {
    c.save();
    c.lineCap = 'round';
    for (const mark of markers) {
      const { pinX, pinY, r } = mark;
      const color = tradeColor(mark);
      c.beginPath();
      c.arc(pinX, pinY, r ? 1.9 : 2.2, 0, 2 * Math.PI);
      c.fillStyle = color;
      c.fill();
    }
    for (const marker of markers) badge(c, marker);
    c.restore();
  }

  function extremes(c, list, positions, y, box, marks) {
    const { R, L, T, B } = box;
    if (R - L < 345 || B - T < 156 || list.length < 3) return;
    c.save();
    c.font = labelFont;
    for (const top of [true, false]) {
      const field = top ? 'h' : 'l';
      const k = list.reduce(
        (prior, r, i) => ((top ? r.h > list[prior].h : r.l < list[prior].l) ? i : prior),
        0,
      );
      const price = list[k][field],
        xx = positions[k].mid,
        py = y(price);
      const d = xx > (R + L) / 2 ? -1 : 1;
      const label = quote(price);
      const length = c.measureText(label).width + 21;
      const v = top ? -1 : 1;
      const yText = py + v * 11;
      if (yText < T - 2 || yText > B - 1) continue;
      // Keep the high/low note clear of transaction badges on the same side.
      if (
        marks &&
        list.some(
          (r, i) =>
            r.fills.some((f) => f.side === (top ? 'sell' : 'buy')) &&
            (positions[i].mid - xx) * d >= -11 &&
            (positions[i].mid - xx) * d < length + 12 &&
            Math.abs(y(r[field]) - py) < 39,
        )
      )
        continue;
      const grey = paint.secondary;
      segment(c, xx, py + v * 2, xx + d * 6, yText, grey);
      segment(c, xx + d * 6, yText, xx + d * 14, yText, grey);
      text(c, label, xx + d * 18, yText, grey, d > 0 ? 'left' : 'right');
    }
    c.restore();
  }

  const stamp = (x) => Date.parse(x.length > 10 ? x.replace(' ', 'T') + ':00Z' : x);
  const spanDays = (a, b) => (stamp(b) - stamp(a)) / 86400000;
  function tickLabel(date, span) {
    if (span > 290) return date.slice(0, 7).replace('-', '/');
    const d = date.slice(5, 10).replace('-', '/');
    if (date.length === 10 || span >= 16) return d;
    if (span < 0.9) return date.slice(11);
    return d + ' ' + date.slice(11);
  }
  function draw(plot, c, W, H, dpr) {
    const { a, b, rows, data, paintData } = plot;
    const { sub, redUp, marks } = data,
      palette = colors(redUp);
    const L = W < 520 ? 3 : 9,
      T = 10,
      R = Math.max(L + 10, W - (rows[b].c >= 10000 ? 87 : 70));
    const base = H - 25,
      B = sub === 'none' ? base : base - Math.max(61, Math.floor(H * 0.205));
    const { list, stride } = bucket(rows, a, b, Math.floor((R - L) / 5.9), sub);
    const pitch = (R - L) / list.length,
      pos = (k) => L + (k + 0.5) * pitch;
    const kAt = (i) => clip(Math.floor((i - a) / stride), 0, list.length - 1);
    const x = (i) => pos(kAt(i)),
      bar = (i) => list[kAt(i)];
    let low = Infinity,
      high = -Infinity;
    for (const r of list) {
      low = Math.min(low, r.l);
      high = Math.max(high, r.h);
      for (const v of r.lines)
        if (finite(v)) {
          low = Math.min(low, v);
          high = Math.max(high, v);
        }
    }
    const scaleInfo = scale(low, high, B - T),
      { levels, step } = scaleInfo;
    const y = (v) => B - ((B - T) * (v - scaleInfo.low)) / (scaleInfo.high - scaleInfo.low);
    const valueAt = (py) => scaleInfo.low + ((B - py) * (scaleInfo.high - scaleInfo.low)) / (B - T);
    const positions = list.map((r, k) => geometry(r, pos(k), y, pitch, dpr));
    const markers = marks ? tradeMarkers(list, positions, { L, R, T, B }) : [];
    const last = list.at(-1),
      priceY = y(last.c),
      priceColor = tone(last, palette);
    plot.g = {
      x,
      y,
      L,
      T,
      R,
      B,
      W,
      H,
      spacing: pitch / stride,
      stride,
      list,
      bar,
      valueAt,
      markers,
      indexAt: (offset) => clip(a + Math.floor((offset - L) / pitch) * stride, a, b),
      // A badge can be wider than its candle. Hit-test the square and the
      // actual wick pin before falling back to the nearest time bucket.
      tradeAt: (px, py) =>
        markers.find((m) => m.r && Math.max(Math.abs(px - m.x), Math.abs(py - m.y)) <= m.r + 0.5) ||
        markers.find((m) => (px - m.pinX) ** 2 + (py - m.pinY) ** 2 <= 3.5 ** 2),
    };
    c.save();
    c.lineCap = 'butt';
    const dateTicks = (plot.g.dateTicks = []);
    const priceTicks = (plot.g.priceTicks = []);
    const span = spanDays(list[0].start, last.date);
    const long = span > 290 || data.period === 'hour';
    const count = Math.min(list.length - 1, Math.max(1, Math.floor((R - L) / (long ? 111 : 90))));
    for (let j = 0; j <= count; j++) {
      const k = count ? Math.round(((list.length - 1) * j) / count) : 0;
      const date = list[k].date,
        xx = pos(k);
      segment(c, xx, T, xx, base, grid);
      segment(c, xx, base, xx, base + 3, paint.edge);
      const lbl = tickLabel(date, span);
      const half = c.measureText(lbl).width / 2;
      const cx = clip(xx, L + half, R - half);
      text(c, lbl, cx, H - 10, ink, 'center');
      dateTicks.push({ x: Math.floor(cx - half) - 2, y: H - 10, w: Math.ceil(half * 2) + 5, h: 18 });
    }
    for (const v of levels) {
      const py = y(v);
      segment(c, L, py, R, py, grid);
      segment(c, R - 4, py, R, py, paint.edge);
      if (Math.abs(py - priceY) > 19) {
        text(c, quote(v, step >= 10 && Number.isInteger(v) ? 0 : 2), R + 9, py);
        priceTicks.push({ x: R + 2, y: py, w: W - R - 2, h: 18 });
      }
    }
    segment(c, R + 0.5, T, R + 0.5, base, grid);
    segment(c, L, base + 0.5, R, base + 0.5, grid);
    c.setLineDash([4, 4]);
    segment(c, L, priceY, R, priceY, priceColor + '80', 1);
    c.setLineDash([]);
    // Leaders go under the candles. Even a diagonal leader crossing a
    // steep jump cannot repaint a candle's body or wick.
    for (const m of markers) {
      if (m.r) segment(c, m.pinX, m.pinY, m.x, m.y, tradeColor(m));
    }
    list.forEach((r, k) => candle(c, positions[k], tone(r, palette)));
    paintData.lines.forEach((line, j) => path(c, list, pos, y, (r) => r.lines[j], line.color, 1.4));
    extremes(c, list, positions, y, plot.g, marks);
    if (markers.length) trades(c, markers);
    pill(c, quote(last.c), R + 3, priceY, priceColor);
    priceTicks.push({ x: R + 2, y: priceY, w: W - R - 2, h: 23 });
    if (sub !== 'none') {
      const top = B + 14;
      let peak = 1;
      for (const r of list) if (finite(r.aux)) peak = Math.max(peak, r.aux);
      if (sub === 'RSI') peak = 100;
      const sy = (v) => base - (v / peak) * (base - top);
      segment(c, L, B + 4, R, B + 4, paint.line);
      text(c, sub === 'VOL' ? '成交量' : sub, R + 9, top);
      priceTicks.push({ x: R + 2, y: top, w: W - R - 2, h: 18 });
      text(c, sub === 'VOL' ? compact(peak) : quote(peak, 1), R + 9, base - 8);
      if (sub === 'VOL') {
        for (const [k, r] of list.entries()) {
          const g = positions[k];
          c.fillStyle = tone(r, palette) + (dark() ? '80' : '77');
          c.fillRect(g.bodyLeft, sy(r.v), g.bodyWidth, base - sy(r.v));
        }
      } else {
        if (sub === 'RSI') for (const v of [30, 70]) segment(c, L, sy(v), R, sy(v), grid);
        path(
          c,
          list,
          pos,
          sy,
          (r) => r.aux,
          sub === 'VIX' ? (dark() ? '#bd91ac' : '#935576') : dark() ? '#aba0c5' : '#71608e',
          1.55,
        );
      }
    }
    c.restore();

    const unit = { hour: '小时', day: '日', week: '周', month: '月' }[data.period];
    const condensed = stride > 1 ? ` · 每 ${stride} 根合成显示` : '';
    const activePeriod = document.querySelector('#periodButtons .active');
    if (activePeriod) {
      const label = stride > 1 ? `${unit}K（×${stride} 合成）` : data.period === 'hour' ? '1H' : unit;
      if (activePeriod.textContent !== label) activePeriod.textContent = label;
      activePeriod.classList.toggle('aggregated', stride > 1);
    }
    const range = document.getElementById('visibleRange');
    const dates = `${rows[a].start} — ${last.date}`;
    const bars = `${(b - a + 1).toLocaleString('en-US')} 根${unit} K`;
    range.innerHTML = `<span>${dates}</span><span> · ${bars}</span>`;
    range.title =
      `${dates} · ${bars}${condensed}` + (stride > 1 ? '，末组可能不足。缩放只改变显示，不改变回测。' : '');
    for (const el of document.querySelectorAll('[data-bars]')) {
      const isSelected = Number(el.dataset.bars) === b - a + 1;
      el.classList.toggle('active', isSelected);
      el.setAttribute('aria-pressed', String(isSelected));
    }
    plot.el.dataset.count = String(list.length);
    plot.el.dataset.stride = String(stride);
    const tradesLabel = marks ? ' B 表示买入，S 表示卖出。' : '';
    plot.el.setAttribute(
      'aria-label',
      `${unit} K 实体蜡烛图。${rows[a].start} 至 ${last.date}，${list.length} 根${condensed}。${tradesLabel}左右键查看各根价格，正负号缩放。`,
    );
  }

  // The navigator has fewer vertical pixels than a typical candle's wick.
  // Preserve each column's high and low as one quiet range with a close trace.
  function mini(c, rows, w, h) {
    paletteForTheme();
    let lo = Infinity,
      hi = -Infinity;
    for (const r of rows) {
      lo = Math.min(lo, r.l);
      hi = Math.max(hi, r.h);
    }
    const x = (idx) => 6 + ((w - 12) * idx) / rows.length;
    const y = (v) => h - 3 - ((h - 6) * (v - lo)) / (hi - lo || 1);
    const { stride, list } = bucket(rows, 0, rows.length - 1, Math.floor(w - 12), 'none');
    const at = (i) => x((i * stride + Math.min((i + 1) * stride, rows.length)) / 2);
    c.save();
    c.beginPath();
    list.forEach((r, i) => c.lineTo(at(i), y(r.h) - 0.6));
    for (let i = list.length - 1; i >= 0; i--) c.lineTo(at(i), y(list[i].l) + 0.6);
    c.closePath();
    c.fillStyle = paint.blue;
    c.globalAlpha = 0.18;
    c.fill();
    c.globalAlpha = 0.75;
    c.lineJoin = 'round';
    path(c, list, at, y, (r) => r.c, paint.blue, 1.1);
    c.restore();
  }
  function cursor(c, g, i, py, hit) {
    const { x, L, T, R, B, H, valueAt, bar, priceTicks, dateTicks } = g;
    // Restore any letters under the crosshair and highlight the active fill.
    c.save();
    for (const mark of g.markers) {
      if (mark === hit) continue;
      const active = !hit && g.list[mark.index] === bar(i);
      if (active && !mark.r) segment(c, mark.pinX, mark.pinY, mark.x, mark.y, tradeColor(mark));
      if (active || Math.abs(x(i) - mark.x) < mark.r + 1 || Math.abs(py - mark.y) < mark.r + 1)
        badge(c, mark, active);
    }
    if (hit) {
      const color = tradeColor(hit);
      if (!hit.r) segment(c, hit.pinX, hit.pinY, hit.x, hit.y, color);
      badge(c, hit, true);
      if (py >= T && py <= B) {
        c.beginPath();
        c.arc(hit.pinX, py, 3.5, 0, 2 * Math.PI);
        c.fillStyle = paint.paper;
        c.fill();
        c.strokeStyle = color;
        c.lineWidth = 2;
        c.stroke();
      }
    }
    c.restore();
    if (finite(py) && py >= T && py <= B) {
      pill(c, quote(hit ? hit.fill.price : valueAt(py)), R + 3, py, paint.gold, { ticks: priceTicks });
    }
    pill(c, hit ? hit.fill.date : bar(i).date, x(i), H - 11, paint.gold, { ticks: dateTicks, center: true, L, R });
  }
  const api = {
    spanDays,
    tickLabel,
    rollup,
    draw,
    mini,
    cursor,
    bucket,
    geometry,
    candle,
    scale,
    colors,
    tone,
    groupOf,
    compact,
    holdingSpans,
    tradeMarkers,
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.QLCandles = api;
})(globalThis);
