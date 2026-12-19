// SVG chart renderer: column, bar, line, area, pie, donut, scatter. Pure function of the element + theme.
(function (S) {
  const { svg } = S;
  const fmt = (v) => (Math.abs(v) >= 1e6 ? +(v / 1e6).toFixed(2) + 'M' : Math.abs(v) >= 1e4 ? +(v / 1e3).toFixed(1) + 'k' : +v.toFixed(2) + '');

  function niceScale(min, max, n = 5) {
    if (min === max) { max = min + 1; }
    const span = max - min, raw = span / n, mag = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw);
    return { min: Math.floor(min / step) * step, max: Math.ceil(max / step) * step, step };
  }

  function render(e, doc) {
    const pal = S.model.themeOf(doc).acc;
    const W = Math.max(40, e.w), H = Math.max(40, e.h), fs = e.ts.fs, ink = e.ts.c, soft = S.rgba(ink, 0.18), mute = S.rgba(ink, 0.65);
    const root = svg('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, style: 'overflow:visible' });
    const T = (x, y, s, o = {}) => {
      const t = svg('text', { x, y, 'font-family': `"${e.ts.ff}", sans-serif`, 'font-size': o.size || fs, fill: o.fill || ink, 'text-anchor': o.anchor || 'middle', 'font-weight': o.bold ? 700 : 400, 'dominant-baseline': o.base || 'middle', transform: o.rot ? `rotate(${o.rot} ${x} ${y})` : null });
      t.textContent = s;
      return t;
    };
    const pie = e.ck === 'pie' || e.ck === 'donut';
    let top = 10, bottom = H - 10;
    if (e.title) { root.append(T(W / 2, 10 + fs * 0.9, e.title, { size: fs * 1.3, bold: true })); top = fs * 2.6; }
    const items = pie ? e.cats.map((c, i) => ({ n: c, c: pal[i % pal.length] })) : e.series.map((s) => ({ n: s.n, c: s.c }));
    if (e.legend && items.length > (pie ? 0 : 1)) {
      let x = 0; const widths = items.map((it) => it.n.length * fs * 0.58 + fs * 2);
      const total = widths.reduce((a, b) => a + b, 0), ly = H - 10 - fs * 0.6;
      x = Math.max(8, (W - total) / 2);
      items.forEach((it, i) => {
        root.append(svg('rect', { x, y: ly - fs * 0.35, width: fs * 0.7, height: fs * 0.7, fill: it.c, rx: 2 }), T(x + fs * 0.95, ly, it.n, { anchor: 'start', size: fs * 0.9 }));
        x += widths[i];
      });
      bottom = H - 10 - fs * 1.6;
    }

    if (pie) {
      const vals = e.series[0].v.map((v) => Math.max(0, v)), sum = vals.reduce((a, b) => a + b, 0) || 1;
      const r = Math.max(10, Math.min(W - 20, bottom - top) / 2 - 4), cx = W / 2, cy = (top + bottom) / 2, ri = e.ck === 'donut' ? r * 0.55 : 0;
      let a0 = -Math.PI / 2;
      vals.forEach((v, i) => {
        const a1 = a0 + (v / sum) * Math.PI * 2, big = a1 - a0 > Math.PI ? 1 : 0;
        const p = (rr, a) => `${(cx + rr * Math.cos(a)).toFixed(2)} ${(cy + rr * Math.sin(a)).toFixed(2)}`;
        let d;
        if (v / sum > 0.9999) d = `M${cx - r} ${cy}A${r} ${r} 0 1 1 ${cx + r} ${cy}A${r} ${r} 0 1 1 ${cx - r} ${cy}Z` + (ri ? `M${cx - ri} ${cy}A${ri} ${ri} 0 1 0 ${cx + ri} ${cy}A${ri} ${ri} 0 1 0 ${cx - ri} ${cy}Z` : '');
        else d = ri ? `M${p(r, a0)}A${r} ${r} 0 ${big} 1 ${p(r, a1)}L${p(ri, a1)}A${ri} ${ri} 0 ${big} 0 ${p(ri, a0)}Z` : `M${cx} ${cy}L${p(r, a0)}A${r} ${r} 0 ${big} 1 ${p(r, a1)}Z`;
        if (v > 0) root.append(svg('path', { d, fill: pal[i % pal.length], stroke: S.model.themeOf(doc).bg, 'stroke-width': 2, 'fill-rule': 'evenodd' }));
        if (e.labels && v / sum > 0.04) {
          const am = (a0 + a1) / 2, rr = ri ? (r + ri) / 2 : r * 0.65;
          root.append(T(cx + rr * Math.cos(am), cy + rr * Math.sin(am), Math.round((v / sum) * 100) + '%', { fill: S.isDark(pal[i % pal.length]) ? '#fff' : '#111', size: fs * 0.9, bold: true }));
        }
        a0 = a1;
      });
      return root;
    }

    const n = e.cats.length || 1, ns = e.series.length, horiz = e.ck === 'bar', stack = e.stack && (e.ck === 'column' || e.ck === 'bar' || e.ck === 'area');
    let lo = 0, hi = 0;
    if (e.ck === 'scatter') {
      const ys = e.series.flatMap((s) => s.v);
      lo = Math.min(...ys); hi = Math.max(...ys);
    } else if (stack) {
      for (let i = 0; i < n; i++) { let p = 0, q = 0; e.series.forEach((s) => (s.v[i] >= 0 ? (p += s.v[i]) : (q += s.v[i]))); hi = Math.max(hi, p); lo = Math.min(lo, q); }
    } else {
      const all = e.series.flatMap((s) => s.v);
      lo = Math.min(0, ...all); hi = Math.max(0, ...all);
      if (e.ck === 'line' || e.ck === 'scatter') lo = Math.min(...all) >= 0 ? Math.max(0, Math.min(...all) - (hi - Math.min(...all)) * 0.2) : lo;
    }
    const sc = niceScale(lo, hi);
    const ticks = []; for (let v = sc.min; v <= sc.max + sc.step / 1e6; v += sc.step) ticks.push(+v.toFixed(10));
    const lab = Math.max(...ticks.map((v) => fmt(v).length)) * fs * 0.6 + 12;
    const catH = horiz ? 0 : fs * 1.8;
    const L = horiz ? Math.max(...e.cats.map((c) => c.length), 2) * fs * 0.58 + 14 : lab, R = W - 14, B = bottom - (horiz ? fs * 1.6 : catH), Tp = top + 6;
    const pw = Math.max(10, R - L), ph = Math.max(10, B - Tp);
    const val = (v) => (horiz ? L + ((v - sc.min) / (sc.max - sc.min)) * pw : B - ((v - sc.min) / (sc.max - sc.min)) * ph);
    const slot = (i) => (horiz ? Tp + (ph / n) * i : L + (pw / n) * i);
    const slotSize = (horiz ? ph : pw) / n;

    ticks.forEach((v) => {
      const p = val(v);
      if (e.grid) root.append(svg('line', horiz ? { x1: p, x2: p, y1: Tp, y2: B, stroke: soft } : { x1: L, x2: R, y1: p, y2: p, stroke: soft }));
      root.append(horiz ? T(p, B + fs * 0.9, fmt(v), { size: fs * 0.85, fill: mute }) : T(L - 6, p, fmt(v), { anchor: 'end', size: fs * 0.85, fill: mute }));
    });
    root.append(svg('line', horiz ? { x1: val(0), x2: val(0), y1: Tp, y2: B, stroke: mute } : { x1: L, x2: R, y1: val(0), y2: val(0), stroke: mute }));
    if (e.ck === 'scatter') {
      const xs = e.cats.map((c, i) => (Number.isFinite(parseFloat(c)) ? parseFloat(c) : i)), xmin = Math.min(...xs), xmax = Math.max(...xs) || 1;
      e.series.forEach((s) => s.v.forEach((v, i) => root.append(svg('circle', { cx: L + ((xs[i] - xmin) / (xmax - xmin || 1)) * pw * 0.94 + pw * 0.03, cy: val(v), r: 5, fill: s.c, 'fill-opacity': 0.85 }))));
      e.cats.forEach((c, i) => root.append(T(L + ((xs[i] - xmin) / (xmax - xmin || 1)) * pw * 0.94 + pw * 0.03, B + fs, c, { size: fs * 0.85, fill: mute })));
      return root;
    }
    e.cats.forEach((c, i) => {
      const mid = slot(i) + slotSize / 2;
      root.append(horiz ? T(L - 6, mid, c, { anchor: 'end', size: fs * 0.9, fill: mute }) : T(mid, B + fs * 0.95, c, { size: fs * 0.9, fill: mute }));
    });

    if (e.ck === 'column' || e.ck === 'bar') {
      const bw = (slotSize * 0.72) / (stack ? 1 : ns);
      for (let i = 0; i < n; i++) {
        let pos = 0, neg = 0;
        e.series.forEach((s, k) => {
          const v = s.v[i];
          let a, b;
          if (stack) { if (v >= 0) { a = pos; b = pos + v; pos = b; } else { a = neg; b = neg + v; neg = b; } } else { a = 0; b = v; }
          const off = slot(i) + slotSize * 0.14 + (stack ? 0 : bw * k);
          const p0 = val(a), p1 = val(b);
          const r = horiz ? { x: Math.min(p0, p1), y: off, width: Math.abs(p1 - p0), height: bw } : { x: off, y: Math.min(p0, p1), width: bw, height: Math.abs(p1 - p0) };
          root.append(svg('rect', { ...r, fill: s.c, rx: 2 }));
          if (e.labels && v) root.append(horiz ? T(Math.max(p0, p1) + 4, off + bw / 2, fmt(v), { anchor: 'start', size: fs * 0.8 }) : T(off + bw / 2, Math.min(p0, p1) - fs * 0.6, fmt(v), { size: fs * 0.8 }));
        });
      }
    } else {
      const base = {};
      e.series.forEach((s, k) => {
        const pts = s.v.map((v, i) => {
          let y = v;
          if (stack) { base[i] = (base[i] || 0) + v; y = base[i]; }
          return [L + (pw / n) * (i + 0.5), val(y), val(base[i] != null && stack ? base[i] - v : 0)];
        });
        if (e.ck === 'area') {
          const d = 'M' + pts.map((p) => p[0] + ' ' + p[1]).join('L') + 'L' + pts[pts.length - 1][0] + ' ' + (stack ? pts[pts.length - 1][2] : val(0)) + 'L' + pts[0][0] + ' ' + (stack ? pts[0][2] : val(0)) + 'Z';
          root.append(svg('path', { d, fill: s.c, 'fill-opacity': 0.3 }));
        }
        root.append(svg('polyline', { points: pts.map((p) => p[0] + ',' + p[1]).join(' '), fill: 'none', stroke: s.c, 'stroke-width': 3, 'stroke-linejoin': 'round' }));
        pts.forEach((p, i) => {
          if (e.ck === 'line') root.append(svg('circle', { cx: p[0], cy: p[1], r: 4.5, fill: s.c }));
          if (e.labels) root.append(T(p[0], p[1] - fs * 0.8, fmt(s.v[i]), { size: fs * 0.8 }));
        });
      });
    }
    return root;
  }
  S.charts = { render };
})(window.S);
