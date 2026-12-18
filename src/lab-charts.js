'use strict';
globalThis.QLLabCharts = {
  create({ html, pct, money, fmt }) {
    const W = 820,
      H = 244,
      L = 78,
      R = 791,
      T = 19,
      B = 209;
    const green = 'var(--green)',
      light = 'var(--green)',
      blue = 'var(--blue)',
      red = 'var(--red)',
      grid = 'var(--grid)';
    const short = (x) => pct(x, false, Math.abs(x) >= 0.1 ? 0 : 1);
    const n = (x) => Number(x.toFixed(2));
    const svg = (label, content, height = H) =>
      `<div class="lrVisual"><svg role="img" aria-label="${html(label)}" viewBox="0 0 ${W} ${height}" width="${W}" height="${height}">${content}</svg></div>`;
    const line = (x1, y1, x2, y2, color = grid, attr = '') =>
      `<line x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}" stroke="${color}" ${attr}/>`;
    const text = (x, y, s, anchor = 'middle', color = 'var(--caption)', attr = '') =>
      `<text x="${n(x)}" y="${n(y)}" text-anchor="${anchor}" fill="${color}" ${attr}>${html(s)}</text>`;
    const rect = (x, y, w, h, fill, rx = 0, tip = '') =>
      `<rect x="${n(x)}" y="${n(y)}" width="${n(Math.max(0, w))}" height="${n(Math.max(0, h))}" rx="${rx}" fill="${fill}" ${tip ? 'class="lrHover" data-hint="' + html(tip) + '"' : ''}>${tip ? '<title>' + html(tip) + '</title>' : ''}</rect>`;
    const dot = (x, y, fill, r = 4) =>
      `<circle cx="${n(x)}" cy="${n(y)}" r="${r}" fill="${fill}" stroke="var(--paper)" stroke-width="1.75"/>`;
    const poly = (pts, stroke, width = 2, fill = 'none', extra = '') =>
      `<path d="M${pts.map((p) => n(p[0]) + ',' + n(p[1])).join('L')}" stroke="${stroke}" stroke-width="${width}" vector-effect="non-scaling-stroke" stroke-linejoin="round" fill="${fill}" ${extra}/>`;
    const gradient = `<defs><linearGradient id="lrArea" x1="0" x2="0" y1="0" y2="1"><stop stop-color="var(--green)" stop-opacity=".17"/><stop offset="1" stop-color="var(--green)" stop-opacity=".02"/></linearGradient></defs>`;
    function axes(low, high, format = short) {
      let lo = Math.min(0, low),
        hi = Math.max(0, high);
      if (hi - lo < 1e-10) {
        lo -= 0.005;
        hi += 0.005;
      }
      const margin = (hi - lo) * 0.06;
      if (lo < 0) lo -= margin;
      if (hi > 0) hi += margin;
      const step = (hi - lo) / 4;
      const y = (v) => B - ((v - lo) * (B - T)) / (hi - lo);
      let s = '';
      for (let i = 0; i <= 4; i++) {
        const v = lo + step * i;
        s += line(L, y(v), R, y(v)) + text(L - 11, y(v) + 4, format(Math.abs(v) < 1e-13 ? 0 : v), 'end');
      }
      if (lo < 0 && hi > 0) s += line(L, y(0), R, y(0), 'var(--border)', 'stroke-dasharray="4 4"');
      return { s, y };
    }
    function ticks(width, format, k = 4) {
      let s = '';
      for (let i = 0; i <= k; i++)
        s += text(
          L + ((width - L) * i) / k,
          B + 22,
          format(i / k),
          i === 0 ? 'start' : i === k ? 'end' : 'middle',
        );
      return s;
    }
    function preview(values, dates, ratio, unit = '训练') {
      const count = values.length;
      if (!count) return '';
      let lo = 0,
        hi = 0;
      for (const v of values) {
        lo = Math.min(v, lo);
        hi = Math.max(v, hi);
      }
      let { s, y } = axes(lo, hi);
      const bound = L + (R - L) * ratio,
        x = (i) => L + ((bound - L) * i) / Math.max(1, count - 1);
      const pts = [],
        stride = Math.max(1, Math.ceil(count / 850));
      for (let i = 0; i < count; i += stride) {
        let a = i,
          b = i;
        for (let j = i + 1; j < Math.min(count, i + stride); j++) {
          if (values[j] < values[a]) a = j;
          if (values[j] > values[b]) b = j;
        }
        for (const k of a === b ? [a] : [Math.min(a, b), Math.max(a, b)]) pts.push([x(k), y(values[k])]);
      }
      if ((count - 1) % stride) pts.push([bound, y(values.at(-1))]);
      if (ratio < 1) {
        s +=
          rect(bound, T, R - bound, B - T, 'var(--blueSoft)') +
          line(bound, T, bound, B, blue, 'stroke-dasharray="4 4"') +
          text((bound + R) / 2, (T + B) / 2 - 4, '样本外', 'middle', 'var(--blue)', 'font-weight="500"') +
          text((bound + R) / 2, (T + B) / 2 + 17, fmt((1 - ratio) * 100, 0) + '%', 'middle', 'var(--blue)');
      }
      const dataLabel = (v) => dates[Math.min(count - 1, Math.round(v * (count - 1)))];
      const day = dates[0].slice(0, 10) === dates.at(-1).slice(0, 10);
      s +=
        gradient +
        poly([[L, B], ...pts, [bound, B]], 'none', 0, 'url(#lrArea)') +
        poly(pts, green, 1.5) +
        dot(bound, y(values.at(-1)), green);
      s += ticks(
        bound,
        (p) => (day ? dataLabel(p).slice(11, 16) : dataLabel(p).slice(0, 10)),
        Math.min(count - 1, ratio < 0.75 ? 3 : 4),
      );
      const samples = Math.min(145, count);
      for (let i = 0; i < samples; i++) {
        const index = Math.round((i * (count - 1)) / Math.max(1, samples - 1)),
          v = values[index];
        s += rect(
          L + (i * (bound - L)) / samples,
          T,
          (bound - L) / samples,
          B - T,
          'transparent',
          0,
          dates[index] + '  ' + unit + '收益 ' + pct(v),
        );
      }
      return svg(unit + '收益与样本区间', s);
    }
    function timeline(windows, dates) {
      const first = windows[0].train[0],
        end = windows.at(-1).test[1];
      const x = (i) => L + ((i - first) * (R - L)) / (end - first + 1);
      const ids =
        windows.length <= 8
          ? windows.map((_, i) => i)
          : [0, 1, 2, 3, -1, windows.length - 2, windows.length - 1];
      let s = '';
      for (let i = 0; i <= 4; i++) {
        const t = i / 4,
          idx = first + Math.round((end - first) * t);
        s +=
          line(x(idx), T, x(idx), B) +
          text(x(idx), B + 21, dates[idx].slice(0, 10), i === 0 ? 'start' : i === 4 ? 'end' : 'middle');
      }
      const step = (B - T) / Math.max(ids.length, 3);
      ids.forEach((i, j) => {
        const y = T + j * step + step / 2;
        if (i < 0) {
          s += text(L + 7, y + 3, '⋯');
          return;
        }
        const { train, test } = windows[i];
        s += text(L - 10, y + 4, '第 ' + (i + 1) + ' 轮', 'end');
        for (const [k, period] of [train, test].entries()) {
          const [a, b] = period;
          s += rect(
            x(a),
            y - 7,
            Math.max(2, x(b + 1) - x(a) - 1),
            14,
            k ? blue : light,
            3,
            (k ? '样本外' : '训练') + '  ' + dates[a] + ' → ' + dates[b] + '  ·  ' + (b - a + 1) + ' 根',
          );
        }
      });
      return svg('训练与验证区间时间轴', s);
    }

    function fan(report, horizon, capital) {
      const points = [[0, 0, 0, 0, 0, 0], ...report.curves];
      const { s, y } = axes(Math.min(...points.map((a) => a[1])), Math.max(...points.map((a) => a[5])));
      const x = (i) => L + ((R - L) * i) / horizon;
      const series = (col) => points.map((a) => [x(a[0]), y(a[col])]);
      const ribbon = (a, b, color) => poly([...series(a), ...series(b).reverse()], 'none', 0, color);
      let data =
        s +
        ticks(R, (t) => fmt(Math.round(t * horizon), 0) + ' 根', Math.min(horizon, 4)) +
        ribbon(1, 5, 'var(--labBand)') +
        ribbon(2, 4, 'var(--labInner)') +
        poly(series(3), green, 2.4);
      for (const [i, row] of points.entries()) {
        const xx = x(row[0]),
          dx = (R - L) / (points.length - 1);
        if (i === points.length - 1) data += dot(xx, y(row[3]), green);
        data += rect(
          Math.max(L, xx - dx / 2),
          T,
          dx * (i === 0 || i === points.length - 1 ? 0.5 : 1),
          B - T,
          'transparent',
          0,
          `${row[0]} 根  ·  P5 ${money((1 + row[1]) * capital, 0)}  ·  中位 ${money((1 + row[3]) * capital, 0)}  ·  P95 ${money((1 + row[5]) * capital, 0)}`,
        );
      }
      return svg('模拟收益路径的分位区间', data);
    }
    function histogram(bins, count, label) {
      const max = Math.max(...bins.map((b) => b.count / count));
      const { s, y } = axes(0, max, (v) => pct(v, false, 1)),
        w = (R - L) / bins.length;
      let data = s;
      bins.forEach((bin, i) => {
        const f = bin.count / count;
        data += rect(
          L + i * w + 1,
          y(f),
          w - 2,
          B - y(f),
          bin.hi <= 0 ? red : light,
          2,
          `${pct(bin.lo)} 至 ${pct(bin.hi)} · ${fmt(bin.count, 0)} 条 · ${pct(f, false)}`,
        );
      });
      const a = bins[0].lo,
        b = bins.at(-1).hi;
      data +=
        bins.length === 1
          ? text((L + R) / 2, B + 22, pct(a))
          : ticks(R, (t) => pct(a + t * (b - a), true, 1));
      return svg(label + '模拟分布', data);
    }
    function comparison(rows) {
      const all = rows.flatMap((r) => [r.test?.total, r.hold?.total]).filter(Number.isFinite);
      const { s, y } = axes(Math.min(0, ...all), Math.max(0, ...all)),
        w = (R - L) / rows.length,
        width = Math.min(32, w * 0.34);
      let data = s;
      const stride = Math.max(1, Math.ceil(rows.length / 12));
      rows.forEach((row, i) => {
        const x = L + w * (i + 0.5);
        for (const [j, v] of [row.test?.total, row.hold?.total].entries()) {
          if (!Number.isFinite(v)) continue;
          data += rect(
            x + (j ? w * 0.02 : -width - w * 0.02),
            Math.min(y(0), y(v)),
            width,
            Math.max(0.7, Math.abs(y(0) - y(v))),
            j ? blue : green,
            1,
          );
        }
        if (i % stride === 0) data += text(x, B + 20, i + 1);
        data += rect(
          x - w / 2,
          T,
          w,
          B - T,
          'transparent',
          0,
          `第 ${i + 1} 轮  ·  样本外 ${pct(row.test?.total)}  ·  长期持有 ${pct(row.hold?.total)}`,
        );
      });
      return svg('样本外与同期长期持有收益率', data);
    }
    return { preview, timeline, fan, histogram, comparison };
  },
};
