// Pure rendering: document model -> DOM. Shared by the editor stage, thumbnails, presenter, PDF and PNG export.
(function (S) {
  const { h, svg, rgba, isDark, mix } = S;
  const { W, H } = S.model;
  let ctxN = 0;

  // Scale a 0..100 absolute-command path to w x h pixels so strokes keep a true width.
  function scalePath(d, w, hh) {
    const sx = w / 100, sy = hh / 100;
    const toks = d.match(/[MLHVACZ]|-?\d*\.?\d+(?:e-?\d+)?/gi);
    const out = [];
    let cmd = '', i = 0, k = 0;
    const need = { M: 2, L: 2, H: 1, V: 1, A: 7, C: 6, Z: 0 };
    while (i < toks.length) {
      const t = toks[i];
      if (/[A-Z]/i.test(t)) { cmd = t.toUpperCase(); out.push(cmd); i++; k = 0; if (cmd === 'Z') continue; continue; }
      const v = parseFloat(t);
      let r;
      if (cmd === 'H') r = v * sx;
      else if (cmd === 'V') r = v * sy;
      else if (cmd === 'A') r = [v * sx, v * sy, v, v, v, v * sx, v * sy][k % 7];
      else r = k % 2 === 0 ? v * sx : v * sy;
      out.push(+r.toFixed(2));
      i++; k++;
    }
    return out.join(' ').replace(/ ?([A-Z]) ?/g, '$1 ').trim();
  }

  const PROMPT = { title: 'Click to add title', sub: 'Click to add subtitle', body: 'Click to add text', body2: 'Click to add text' };
  const dashArr = (dash, sw) => (dash === 'dash' ? `${sw * 3} ${sw * 2}` : dash === 'dot' ? `${Math.max(0.1, sw * 0.01)} ${sw * 2}` : null);

  function fillAttr(fill, op, defs, id) {
    if (!fill) return { fill: 'none' };
    if (typeof fill === 'string') return { fill, 'fill-opacity': op };
    const g = svg('linearGradient', { id, x1: 0, y1: 0, x2: 1, y2: 0, gradientTransform: `rotate(${fill.a - 0} .5 .5)` },
      svg('stop', { offset: '0', 'stop-color': fill.g[0], 'stop-opacity': op }), svg('stop', { offset: '1', 'stop-color': fill.g[1], 'stop-opacity': op }));
    defs.append(g);
    return { fill: `url(#${id})` };
  }

  function shapeLayer(e, id) {
    const def = S.shapes.get(e.shape);
    const w = Math.max(1, e.w), hh = Math.max(1, e.h);
    const el = svg('svg', { width: w, height: hh, viewBox: `0 0 ${w} ${hh}`, class: 'shape-svg', style: 'overflow:visible' });
    const defs = svg('defs');
    el.append(defs);
    const attrs = { d: scalePath(def.d(e.adj ?? def.adj?.def, w, hh), w, hh), ...fillAttr(e.fill, e.op, defs, id + 'g') };
    if (e.sw > 0 && e.stroke) {
      Object.assign(attrs, { stroke: e.stroke, 'stroke-width': e.sw, 'stroke-opacity': e.op, 'stroke-linejoin': 'miter' });
      const da = dashArr(e.dash, e.sw);
      if (da) Object.assign(attrs, { 'stroke-dasharray': da, 'stroke-linecap': e.dash === 'dot' ? 'round' : 'butt' });
    }
    if (def.evenodd) attrs['fill-rule'] = 'evenodd';
    const p = svg('path', attrs);
    el.append(p);
    if (e.fx || e.fy) el.style.transform = `scale(${e.fx ? -1 : 1},${e.fy ? -1 : 1})`;
    return el;
  }

  function lineLayer(e, id) {
    const w = Math.max(1, e.w), sw = Math.max(1, e.sw);
    const el = svg('svg', { width: w, height: 1, viewBox: `0 0 ${w} 1`, class: 'shape-svg', style: 'overflow:visible;top:0' });
    const defs = svg('defs');
    const marker = (kind, mid, start) => {
      const m = svg('marker', { id: mid, viewBox: '0 0 10 10', refX: kind === 'dot' ? 5 : 9, refY: 5, markerWidth: kind === 'dot' ? 3 : 4, markerHeight: kind === 'dot' ? 3 : 4, markerUnits: 'strokeWidth', orient: start ? 'auto-start-reverse' : 'auto' });
      m.append(kind === 'dot' ? svg('circle', { cx: 5, cy: 5, r: 5, fill: e.stroke }) : kind === 'open' ? svg('path', { d: 'M1 1L9 5L1 9', fill: 'none', stroke: e.stroke, 'stroke-width': 1.6 }) : svg('path', { d: 'M0 0L10 5L0 10Z', fill: e.stroke }));
      defs.append(m);
    };
    const a = { x1: 0, y1: 0, x2: w, y2: 0, stroke: e.stroke || '#000', 'stroke-width': sw, 'stroke-opacity': e.op };
    const da = dashArr(e.dash, sw);
    if (da) Object.assign(a, { 'stroke-dasharray': da, 'stroke-linecap': e.dash === 'dot' ? 'round' : 'butt' });
    if (e.ah && e.ah !== 'none') { marker(e.ah, id + 'a', true); a['marker-start'] = `url(#${id}a)`; }
    if (e.at && e.at !== 'none') { marker(e.at, id + 'b', false); a['marker-end'] = `url(#${id}b)`; }
    el.append(defs, svg('line', a), svg('line', { x1: 0, y1: 0, x2: w, y2: 0, stroke: 'transparent', 'stroke-width': 18, 'pointer-events': 'stroke' }));
    return el;
  }

  // ---------- text ----------
  function runStyle(r, e) {
    const s = {};
    if (r.b != null) s.fontWeight = r.b ? '700' : '400';
    if (r.i != null) s.fontStyle = r.i ? 'italic' : 'normal';
    const dec = [];
    if (r.u ?? e.ts.u) dec.push('underline');
    if (r.s ?? e.ts.s) dec.push('line-through');
    if ((r.u != null || r.s != null) ) s.textDecoration = dec.join(' ') || 'none';
    if (r.c) s.color = r.c;
    if (r.hl) s.backgroundColor = r.hl;
    if (r.fs) s.fontSize = r.fs + 'px';
    if (r.ff) s.fontFamily = `"${r.ff}", sans-serif`;
    return s;
  }
  function paraNode(e, p) {
    const d = h('div', { class: 'p' });
    if (p.bu) d.dataset.bu = p.bu;
    if (p.lv) d.dataset.lv = p.lv;
    Object.assign(d.style, { textAlign: p.al || e.al, lineHeight: p.ls || '', marginTop: p.sb ? p.sb + 'px' : '' });
    if (p.lv) d.style.setProperty('--lv', p.lv);
    for (const r of p.runs) {
      if (!r.t) continue;
      const span = h(r.link ? 'a' : 'span', { style: runStyle(r, e) }, r.t);
      if (r.link) { span.href = r.link; span.target = '_blank'; span.rel = 'noopener noreferrer'; span.style.color = r.c || '#1c7ed6'; span.style.textDecoration = 'underline'; }
      d.append(span);
    }
    if (!d.firstChild) d.append(document.createElement('br'));
    return d;
  }
  function textLayer(e) {
    const t = h('div', { class: 'txt' });
    const b = e.ts;
    Object.assign(t.style, { padding: e.pad + 'px', fontFamily: `"${b.ff}", sans-serif`, fontSize: b.fs + 'px', color: b.c, fontWeight: b.b ? '700' : '400', fontStyle: b.i ? 'italic' : 'normal', textDecoration: [b.u && 'underline', b.s && 'line-through'].filter(Boolean).join(' ') || 'none' });
    for (const p of e.paras) t.append(paraNode(e, p));
    if (e.ph && PROMPT[e.ph] && !e.paras.some((p) => p.runs.some((r) => r.t))) { t.classList.add('empty'); t.dataset.prompt = PROMPT[e.ph]; }
    return t;
  }

  // ---------- table ----------
  function tableNode(e) {
    const t = h('table', { class: 'tbl' });
    t.style.cssText = `width:${e.cols.reduce((a, b) => a + b, 0)}px;font-family:"${e.ts.ff}",sans-serif;font-size:${e.ts.fs}px;color:${e.ts.c}`;
    t.append(h('colgroup', {}, e.cols.map((w) => h('col', { style: { width: w + 'px' } }))));
    const bandCol = mix(e.bc, '#ffffff', 0.9), tint = rgba(e.bc, 0.12);
    e.rows.forEach((r, ri) => {
      const hdr = e.hdr && ri === 0;
      const tr = h('tr', { style: { height: r.h + 'px' } });
      r.cells.forEach((c, ci) => {
        const fill = c.fill || (hdr ? e.ac : e.band && (ri - (e.hdr ? 1 : 0)) % 2 === 1 ? tint : null);
        const ink = c.c || (hdr ? (isDark(e.ac) ? '#ffffff' : '#111111') : null);
        const td = h('td', { 'data-r': ri, 'data-c': ci, style: { border: `1px solid ${e.bc}`, textAlign: c.al, background: fill || '', color: ink || '', fontWeight: (c.b ?? hdr) ? '700' : '400' } }, c.t);
        tr.append(td);
      });
      t.append(tr);
    });
    return t;
  }
  function measureTable(node, e) {
    const trs = node.querySelectorAll('tr');
    trs.forEach((tr, i) => { if (e.rows[i]) e.rows[i].h = Math.max(e.rows[i].h, Math.round(tr.getBoundingClientRect().height / (node.closest('.stage') ? S.ed.scale : 1))); });
    e.h = e.rows.reduce((a, r) => a + r.h, 0);
  }

  // ---------- elements ----------
  function imageNode(e, assets) {
    const clip = h('div', { class: 'imgclip', style: { borderRadius: e.mask === 'ellipse' ? '50%' : e.rad + 'px' } });
    const c = e.crop, iw = e.w / (1 - c.l - c.r), ih = e.h / (1 - c.t - c.b), f = e.flt;
    const img = h('img', { src: assets[e.asset] || '', alt: e.alt || '', draggable: false });
    Object.assign(img.style, { width: iw + 'px', height: ih + 'px', left: -c.l * iw + 'px', top: -c.t * ih + 'px', opacity: e.op });
    const fl = [f.br !== 1 && `brightness(${f.br})`, f.co !== 1 && `contrast(${f.co})`, f.gr && `grayscale(${f.gr})`, f.sa !== 1 && `saturate(${f.sa})`, f.bl && `blur(${f.bl}px)`].filter(Boolean);
    if (fl.length) img.style.filter = fl.join(' ');
    if (e.fx || e.fy) clip.style.transform = `scale(${e.fx ? -1 : 1},${e.fy ? -1 : 1})`;
    if (e.sw > 0 && e.stroke) clip.style.boxShadow = `inset 0 0 0 ${e.sw}px ${e.stroke}`;
    clip.append(img);
    return clip;
  }

  function el(e, doc, assets) {
    const id = 'r' + ++ctxN;
    const d = h('div', { class: 'el t-' + e.type, 'data-id': e.id });
    if (e.name || e.alt) d.setAttribute('aria-label', e.alt || e.name);
    Object.assign(d.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px', transform: e.rot ? `rotate(${e.rot}deg)` : '' });
    if (e.shadow) d.style.filter = `drop-shadow(${e.shadow.x}px ${e.shadow.y}px ${e.shadow.b / 2}px ${rgba(e.shadow.c, e.shadow.o)})`;
    if (e.lock) d.classList.add('locked');
    switch (e.type) {
      case 'image': d.append(imageNode(e, assets)); break;
      case 'table': d.append(tableNode(e)); d.style.height = 'auto'; break;
      case 'chart': d.append(S.charts.render(e, doc)); break;
      case 'group': {
        const inner = h('div', { class: 'kids', style: { width: e.cw + 'px', height: e.ch + 'px', transform: `scale(${e.w / e.cw},${e.h / e.ch})` } });
        e.kids.forEach((k) => inner.append(el(k, doc, assets)));
        d.append(inner);
        break;
      }
      case 'line': d.append(lineLayer(e, id)); break;
      default: {
        d.append(shapeLayer(e, id));
        d.style.alignItems = { top: 'flex-start', middle: 'center', bottom: 'flex-end' }[e.va];
        d.append(textLayer(e));
      }
    }
    return d;
  }

  function bgCss(bg, assets) {
    if (bg.img && assets[bg.img]) return `center/cover no-repeat url(${assets[bg.img]})`;
    if (bg.g) return `linear-gradient(${(bg.a ?? 90) + 90}deg,${bg.g[0]},${bg.g[1]})`;
    return bg.c;
  }

  function slide(doc, s, assets, opts = {}) {
    const d = h('div', { class: 'slide' });
    d.style.background = bgCss(s.bg, assets);
    s.els.forEach((e) => d.append(el(e, doc, assets)));
    const t = S.model.themeOf(doc), ink = mix(s.bg.g ? s.bg.g[0] : s.bg.c, t.text, 0.55);
    if (doc.footer && opts.index != null) {
      const f = { fontFamily: t.bf, fontSize: '14px', color: ink };
      if (doc.footer.text) d.append(h('div', { class: 'foot', style: { ...f, left: '40px', bottom: '14px' } }, doc.footer.text));
      if (doc.footer.num) d.append(h('div', { class: 'foot', style: { ...f, right: '40px', bottom: '14px' } }, String(opts.index + 1)));
    }
    return d;
  }

  S.render = { slide, el, scalePath, measureTable, textLayer, paraNode, bgCss, W, H };
})(window.S);
