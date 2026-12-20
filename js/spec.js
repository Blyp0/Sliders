// Declarative deck builder, designed for programmatic authors (LLMs, scripts).
// A compact JSON "spec" becomes a full Sliders document; lint() and fit() check and repair the result using real layout measurements.
// Full schema: docs/SPEC.md
(function (S) {
  const M = S.model, { uid } = S;
  const NAMED = { white: '#ffffff', black: '#000000' };
  const ANIMS = ['fade', 'fly', 'zoom', 'wipe', 'spin', 'bounce', 'pulse'];
  const TRANS = ['none', 'fade', 'push', 'wipe', 'zoom', 'flip', 'cube'];
  const LAYOUT_KEYS = M.LAYOUTS.map((l) => l[0]);

  function builder(spec) {
    const warn = [];
    const doc = { title: String(spec.title || 'Untitled presentation').slice(0, 200), theme: M.THEMES[spec.theme] ? spec.theme : 'Light', footer: { num: false, text: '' }, slides: [] };
    if (spec.theme && !M.THEMES[spec.theme]) warn.push(`unknown theme "${spec.theme}"; using Light. Themes: ${Object.keys(M.THEMES).join(', ')}`);
    if (spec.footer) doc.footer = { num: !!spec.footer.num, text: String(spec.footer.text || '') };
    const t = M.themeOf(doc), A = t.acc;
    const assets = {};
    const W = (m) => warn.push(m);

    // ----- citations: spec.sources + [@key] markers + slide/element "cite" + optional References slides -----
    const sources = spec.sources && typeof spec.sources === 'object' && !Array.isArray(spec.sources) ? spec.sources : {};
    const nums = new Map(); // key -> citation number, in order of first use
    const CITE = /\[@([\w.:-]+)\]/g;
    const cn = (k) => {
      if (!sources[k]) { W(`unknown source "${k}"; add it to "sources"`); return null; }
      if (!nums.has(k)) nums.set(k, nums.size + 1);
      return nums.get(k);
    };
    const str = (v) => (v == null ? '' : String(v).trim());
    const lic = (r) => (r.license ? ` ${str(r.license)}.` : '');
    // short form for the slide footnote; full form for the References slide
    const citeShort = (r) => `${[str(r.author) || str(r.publisher), str(r.title)].filter(Boolean).join(', ')}${r.year ? ` (${str(r.year)})` : ''}${r.license ? `, ${str(r.license)}` : ''}`;
    const citeFull = (r) => {
      const who = str(r.author) || str(r.publisher), yr = r.year ? ` (${str(r.year)}).` : '';
      const pub = r.publisher && str(r.publisher) !== who ? ` ${str(r.publisher)}.` : '';
      const acc = r.accessed ? ` Accessed ${str(r.accessed)}.` : '';
      return `${who ? who + '.' : ''}${yr} ${str(r.title)}.${pub}${lic(r)}${/^https?:/i.test(str(r.url)) ? ` [${str(r.url)}](${str(r.url)})` : ''}${acc}`.replace(/\s+/g, ' ').trim();
    };
    const keysOf = (sl) => {
      const ks = [...(Array.isArray(sl.cite) ? sl.cite : sl.cite ? [sl.cite] : [])];
      for (const e of sl.elements || []) if (e && e.cite) ks.push(...(Array.isArray(e.cite) ? e.cite : [e.cite]));
      for (const m of JSON.stringify(sl).matchAll(CITE)) ks.push(m[1]);
      return [...new Set(ks)].filter((k) => cn(k));
    };

    const color = (c, fallback = null) => {
      if (c == null) return fallback;
      if (typeof c !== 'string') return fallback;
      const m = /^accent([1-6])$/.exec(c);
      if (m) return A[m[1] - 1];
      if (c === 'bg') return t.bg;
      if (c === 'text') return t.text;
      if (c === 'muted') return S.mix(t.bg, t.text, 0.6);
      if (c === 'transparent' || c === 'none') return null;
      if (NAMED[c]) return NAMED[c];
      if (S.hexOk(c)) return c.toLowerCase();
      W(`unknown colour "${c}" (use #rrggbb, accent1-6, bg, text, muted, white, black)`);
      return fallback;
    };
    const fill = (f, fb = null) => {
      if (f && typeof f === 'object' && Array.isArray(f.gradient)) return { g: [color(f.gradient[0], '#888888'), color(f.gradient[1], '#444444')], a: +f.angle || 90 };
      return color(f, fb);
    };
    const font = (f) => (f === 'head' ? t.hf : f === 'body' || !f ? t.bf : String(f));

    // ----- inline markdown: **bold** *italic* [text](url) -----
    function runs(s) {
      const out = [], re = /\*\*(.+?)\*\*|\*(.+?)\*|\[([^\]]+)\]\((https?:[^)\s]+)\)/g;
      let last = 0, m;
      while ((m = re.exec(s))) {
        if (m.index > last) out.push({ t: s.slice(last, m.index) });
        if (m[1] != null) out.push({ t: m[1], b: true });
        else if (m[2] != null) out.push({ t: m[2], i: true });
        else out.push({ t: m[3], link: m[4], u: true });
        last = re.lastIndex;
      }
      if (last < s.length) out.push({ t: s.slice(last) });
      return out;
    }
    function paras(text) {
      const lines = Array.isArray(text) ? text : String(text == null ? '' : text).split('\n');
      return lines.map((raw) => {
        const line = String(raw).replace(CITE, (_, k) => { const n = cn(k); return n ? `[${n}]` : '[?]'; });
        let m = /^(\s*)([-*\u2022])\s+(.*)$/.exec(line), bu = null, body = line, lv = 0;
        if (m) { bu = 'dot'; body = m[3]; lv = Math.min(4, Math.floor(m[1].length / 2)); }
        else if ((m = /^(\s*)\d+[.)]\s+(.*)$/.exec(line))) { bu = 'num'; body = m[2]; lv = Math.min(4, Math.floor(m[1].length / 2)); }
        return M.mkPara('', { bu, lv, runs: runs(body) });
      });
    }

    // ----- element builders -----
    function styleText(e, o) {
      if (o.size) e.ts.fs = +o.size;
      if (o.color) e.ts.c = color(o.color, e.ts.c);
      if (o.bold != null) e.ts.b = !!o.bold;
      if (o.italic != null) e.ts.i = !!o.italic;
      if (o.font) e.ts.ff = font(o.font);
      if (o.align) { e.al = o.align; }
      if (o.valign) e.va = o.valign === 'center' ? 'middle' : o.valign;
      if (o.lineHeight) e.paras.forEach((p) => (p.ls = +o.lineHeight));
    }
    function box(o, def) { return { x: +o.x, y: +o.y, w: +o.w, h: +o.h, ...def }; }
    function decorate(e, o) {
      if (o.name) e.name = String(o.name).slice(0, 100);
      if (o.alt) e.alt = String(o.alt).slice(0, 500);
      if (o.opacity != null) e.op = Math.min(1, Math.max(0.02, +o.opacity));
      if (o.rotate) e.rot = +o.rotate;
      if (o.shadow) e.shadow = o.shadow === true ? { x: 0, y: 6, b: 18, c: '#000000', o: 0.3 } : o.shadow;
      if (o.animate) {
        const a = typeof o.animate === 'string' ? { k: o.animate } : o.animate;
        if (!ANIMS.includes(a.k)) W(`unknown animation "${a.k}" (use ${ANIMS.join(', ')})`);
        else e.anim = { k: a.k, trig: a.trigger || 'click', d: a.duration || 500, dl: a.delay || 0, dir: a.dir || 'l', out: !!a.exit };
      }
      return e;
    }
    const mkText = (o, b) => {
      const e = M.mk(doc, 'text', { ...b, autoh: false, va: 'top', pad: o.pad != null ? +o.pad : 0 });
      e.paras = paras(o.text);
      Object.assign(e.ts, { fs: 24, c: t.text, ff: t.bf });
      if (o.role === 'heading') Object.assign(e.ts, { fs: 40, b: true, ff: t.hf });
      if (o.fill) e.fill = fill(o.fill);
      styleText(e, o);
      return e;
    };
    const mkShape = (o, b) => {
      const key = o.shape || 'rect';
      if (!S.shapes.byKey[key]) { W(`unknown shape "${key}"; using rect. Shapes: ${S.shapes.list.map((s) => s.k).join(', ')}`); }
      const f = fill(o.fill, A[0]);
      const e = M.mk(doc, 'shape', { ...b, shape: S.shapes.byKey[key] ? key : 'rect', fill: f, stroke: color(o.stroke, null), sw: o.strokeWidth != null ? +o.strokeWidth : o.stroke ? 2 : 0, pad: 8 });
      if (o.radius != null) e.adj = Math.min(1, Math.max(0, +o.radius));
      e.paras = o.text ? paras(o.text) : [M.mkPara('')];
      const base = f && typeof f === 'string' ? f : f && f.g ? f.g[0] : t.bg;
      Object.assign(e.ts, { fs: 24, b: true, ff: t.hf, c: S.isDark(base) ? '#ffffff' : '#111111' });
      e.al = 'center'; e.va = 'middle';
      styleText(e, o);
      return e;
    };
    const mkLine = (o) => {
      const x1 = +o.x, y1 = +o.y, x2 = o.x2 != null ? +o.x2 : x1 + (+o.w || 200), y2 = o.y2 != null ? +o.y2 : y1 + (+o.h || 0);
      const len = Math.max(1, Math.hypot(x2 - x1, y2 - y1)), ang = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
      const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2;
      const e = M.mk(doc, 'line', { x: cx - len / 2, y: cy, w: len, h: 0, rot: Math.round(ang * 100) / 100, stroke: color(o.color || o.stroke, t.text), sw: o.width != null ? +o.width : 3, dash: o.dash || 'solid' });
      if (o.arrow) { e.at = 'arrow'; if (o.arrow === 'both') e.ah = 'arrow'; }
      return e;
    };
    const mkChart = (o, b) => {
      const kinds = ['column', 'bar', 'line', 'area', 'pie', 'donut', 'scatter'];
      const kind = kinds.includes(o.kind) ? o.kind : 'column';
      if (o.kind && !kinds.includes(o.kind)) W(`unknown chart kind "${o.kind}"; using column. Kinds: ${kinds.join(', ')}`);
      const e = M.mk(doc, 'chart', { ...b, ck: kind, title: o.title || '' });
      const series = Array.isArray(o.series) ? o.series : [{ name: 'Series', values: o.values || [] }];
      e.series = series.map((s, i) => ({ n: String(s.name || 'Series ' + (i + 1)), v: (s.values || []).map(Number), c: color(s.color, A[i % A.length]) }));
      e.cats = (o.categories || e.series[0].v.map((_, i) => String(i + 1))).map(String);
      e.labels = !!o.labels; e.stack = !!o.stacked;
      e.legend = o.legend != null ? !!o.legend : e.series.length > 1 || kind === 'pie' || kind === 'donut';
      return e;
    };
    const mkTable = (o, b) => {
      const rows = (o.rows || []).map((r) => r.map((c) => String(c == null ? '' : c)));
      if (!rows.length) { W('table with no rows skipped'); return null; }
      const ncol = Math.max(...rows.map((r) => r.length)), fs = +o.size || (rows.length > 7 || ncol > 5 ? 14 : 18);
      const cw = Array.isArray(o.colWidths) && o.colWidths.length === ncol ? o.colWidths.map(Number) : Array(ncol).fill(b.w / ncol);
      const scale = b.w / cw.reduce((a, c) => a + c, 0), cols = cw.map((c) => Math.round(c * scale));
      const rh = Math.round(fs * 1.35 + 18);
      const e = M.mk(doc, 'table', { ...b, ac: color(o.accent, A[0]), bc: color(o.border, S.mix(t.bg, t.text, 0.2)) });
      e.cols = cols;
      e.rows = rows.map((r) => ({ h: rh, cells: Array.from({ length: ncol }, (_, j) => ({ t: r[j] || '', al: o.align && o.align[j] ? o.align[j] : j && /^[\s$€£+\-\d.,%kKmMbB]+$/.test(r[j] || '') ? 'right' : 'left', fill: null, b: null, c: null })) }));
      e.ts.fs = fs; e.h = rh * rows.length;
      return e;
    };
    async function mkImage(o, b) {
      const src = String(o.src || '');
      if (!/^data:image\/(png|jpeg|gif|webp|svg\+xml);base64,/.test(src)) {
        W(`image src must be a data: URL (the CLI converts file paths and http(s) URLs for you); skipped "${src.slice(0, 40)}"`);
        return null;
      }
      const dim = await new Promise((res) => { const im = new Image(); im.onload = () => res([im.naturalWidth || 800, im.naturalHeight || 600]); im.onerror = () => res(null); im.src = src; });
      if (!dim) { W('image could not be decoded; skipped'); return null; }
      const id = uid();
      assets[id] = src;
      const e = M.mk(doc, 'image', { ...b, asset: id });
      const ar = dim[0] / dim[1], bar = b.w / b.h;
      if (o.fit === 'cover') {
        e.crop = { l: 0, t: 0, r: 0, b: 0 };
        if (ar > bar) { const k = (1 - bar / ar) / 2; e.crop.l = e.crop.r = k; } else { const k = (1 - ar / bar) / 2; e.crop.t = e.crop.b = k; }
      } else if (ar > bar) { const nh = b.w / ar; e.y = b.y + (b.h - nh) / 2; e.h = nh; } else { const nw = b.h * ar; e.x = b.x + (b.w - nw) / 2; e.w = nw; }
      if (o.mask === 'circle') { e.mask = 'ellipse'; }
      else if (o.rounded) e.rad = +o.rounded;
      if (!o.alt) W(`image on slide ${doc.slides.length + 1} has no alt text`);
      return e;
    }

    // ----- slides -----
    function area(sl, s, reserve = 0) {
      const a = area0(sl, s);
      return { ...a, h: a.h - reserve };
    }
    function area0(sl, s) {
      const hasTitle = s.els.some((e) => e.ph === 'title' && e.y < 200 && M.plainOf(e).trim());
      if (sl.layout === 'blank' || !hasTitle) return { x: 60, y: sl.layout === 'blank' ? 50 : 60, w: 840, h: sl.layout === 'blank' ? 440 : 420 };
      return { x: 60, y: 140, w: 840, h: 350 };
    }
    async function build(sl, idx) {
      const layout = LAYOUT_KEYS.includes(sl.layout) ? sl.layout : sl.layout ? (W(`slide ${idx + 1}: unknown layout "${sl.layout}"; using blank. Layouts: ${LAYOUT_KEYS.join(', ')}`), 'blank') : sl.title ? (sl.body || sl.left ? 'content' : 'titleonly') : 'blank';
      const s = M.newSlide(doc, layout); s.layout = layout;
      const set = (ph, text, o = {}) => {
        const e = s.els.find((x) => x.ph === ph);
        if (!e) { if (text != null) W(`slide ${idx + 1}: layout "${layout}" has no "${ph}" placeholder; ignored`); return; }
        if (text == null) return;
        e.paras = paras(text);
        if (o.size) e.ts.fs = o.size;
        if (o.color) e.ts.c = color(o.color, e.ts.c);
      };
      set('title', sl.title, { size: sl.titleSize, color: sl.titleColor });
      set('sub', sl.subtitle);
      set('body', layout === 'two' ? sl.left : sl.body, { size: sl.bodySize });
      set('body2', sl.right);
      if (layout === 'caption' && sl.caption != null) set('body', sl.caption);
      // drop untouched placeholders so no empty boxes or "Click to add" prompts remain
      s.els = s.els.filter((e) => !(e.ph && ['title', 'sub', 'body', 'body2'].includes(e.ph) && !M.plainOf(e).trim()));
      if (sl.background) {
        const bg = sl.background;
        if (bg && typeof bg === 'object' && Array.isArray(bg.gradient)) s.bg = { c: color(bg.gradient[0], t.bg), g: [color(bg.gradient[0], t.bg), color(bg.gradient[1], t.bg)], a: +bg.angle || 135 };
        else s.bg = { c: color(bg, t.bg) };
      }
      s.notes = sl.notes ? String(sl.notes).slice(0, 20000) : '';
      if (sl.transition) {
        const tr = typeof sl.transition === 'string' ? { k: sl.transition } : sl.transition;
        if (!TRANS.includes(tr.k)) W(`slide ${idx + 1}: unknown transition "${tr.k}" (use ${TRANS.join(', ')})`);
        else s.trans = { k: tr.k, d: tr.duration || 500 };
      }
      s.hidden = !!sl.hidden;
      // elements: explicit boxes are honoured; the rest flow into columns inside the free area
      const items = Array.isArray(sl.elements) ? sl.elements : [];
      const free = items.filter((o) => o.x == null && o.y == null && o.w == null && o.h == null && o.type !== 'line');
      const cites = keysOf(sl), fnH = cites.length > 2 ? 36 : 24;
      const ar = area(sl, s, cites.length ? fnH - 10 : 0), gap = 24;
      const weights = Array.isArray(sl.columns) && sl.columns.length === free.length ? sl.columns.map(Number) : free.map(() => 1);
      const tw = weights.reduce((a, c) => a + c, 0), avail = ar.w - gap * (free.length - 1);
      let cx = ar.x;
      const slot = new Map();
      free.forEach((o, i) => { const w = (avail * weights[i]) / tw; slot.set(o, { x: Math.round(cx), y: ar.y, w: Math.round(w), h: ar.h }); cx += w + gap; });
      for (const o of items) {
        const type = o.type;
        const b = slot.get(o) || box(o, {});
        if (type !== 'line' && !slot.has(o) && ![b.x, b.y, b.w, b.h].every(Number.isFinite)) { W(`slide ${idx + 1}: ${type} needs x,y,w,h (or omit all four to flow)`); continue; }
        let e = null;
        if (type === 'text') e = mkText(o, b);
        else if (type === 'shape') e = mkShape(o, b);
        else if (type === 'line') { if (![o.x, o.y].every((v) => Number.isFinite(+v))) { W(`slide ${idx + 1}: line needs x,y`); continue; } e = mkLine(o); }
        else if (type === 'chart') e = mkChart(o, b);
        else if (type === 'table') e = mkTable(o, b);
        else if (type === 'image') e = await mkImage(o, b);
        else W(`slide ${idx + 1}: unknown element type "${type}" (text, shape, line, image, chart, table)`);
        if (e) s.els.push(decorate(e, o));
      }
      if (cites.length) {
        const o = { text: cites.map((k) => `[${nums.get(k)}] ${citeShort(sources[k])}`).join('   '), size: 12, color: 'muted', name: 'Sources' };
        const fn = decorate(mkText(o, { x: 60, y: 506 - fnH, w: 840, h: fnH }), o);
        s.els.push(fn);
      }
      doc.slides.push(s);
    }
    // References slides for everything cited, in citation order
    // `at` is the slide index to insert at (default: the end)
    async function references(ref, at = doc.slides.length) {
      if (!nums.size) { W('"references" requested but nothing is cited'); return; }
      const first = doc.slides.length;
      const lines = [...nums].map(([k, n]) => `[${n}] ${citeFull(sources[k])}`);
      const per = Math.max(2, +(ref && ref.perSlide) || 5), pages = Math.ceil(lines.length / per), title = (ref && ref.title) || 'References';
      for (let i = 0; i < pages; i++) await build({ layout: 'content', title: pages > 1 ? `${title} (${i + 1}/${pages})` : title, body: lines.slice(i * per, (i + 1) * per), bodySize: 16 }, doc.slides.length);
      doc.slides.splice(at, 0, ...doc.slides.splice(first));
    }
    const unused = () => { for (const k of Object.keys(sources)) if (!nums.has(k)) W(`source "${k}" is never cited`); };
    return { doc, assets, warn, build, references, unused, W };
  }

  // ----- measuring -----
  function withHost(doc, assets, fn) {
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-20000px;top:0;width:960px;pointer-events:none';
    document.body.append(host);
    try { return fn(host, (s, i) => { const n = S.render.slide(doc, s, assets, { index: i }); host.append(n); return n; }); } finally { host.remove(); }
  }
  function overflowOf(node, e) {
    const el = node.querySelector(`[data-id="${e.id}"]`);
    if (!el) return null;
    if (e.type === 'table') return { bottom: el.offsetTop + el.offsetHeight, over: el.offsetTop + el.offsetHeight - (540 - 8), right: el.offsetLeft + el.offsetWidth };
    if (!e.paras || !M.plainOf(e).trim()) return null;
    const txt = el.querySelector('.txt');
    if (!txt) return null;
    const cs = getComputedStyle(el), inner = el.clientHeight - parseFloat(cs.paddingTop || 0) - parseFloat(cs.paddingBottom || 0);
    return { over: txt.offsetHeight - inner, need: txt.offsetHeight };
  }

  // Shrink text/tables that overflow their box. Returns the list of adjustments.
  function fit(doc, assets) {
    const log = [];
    withHost(doc, assets, (host, add) => {
      doc.slides.forEach((s, i) => {
        for (let pass = 0; pass < 14; pass++) {
          host.replaceChildren();
          const node = add(s, i);
          let changed = false;
          M.walk(s.els, (e) => {
            const o = overflowOf(node, e);
            if (!o || o.over <= 1) return;
            if (e.type === 'table') { if (e.ts.fs > 11) { e.ts.fs = Math.max(11, Math.round(e.ts.fs * 0.92)); e.rows.forEach((r) => (r.h = Math.max(22, Math.round(r.h * 0.9)))); e.h = e.rows.reduce((a, r) => a + r.h, 0); changed = true; log.push({ slide: i + 1, id: e.id, fix: `table font -> ${e.ts.fs}` }); } return; }
            const min = e.ph === 'title' ? 24 : 12;
            if (e.ts.fs > min) {
              const k = 0.92;
              e.ts.fs = Math.max(min, Math.round(e.ts.fs * k));
              e.paras.forEach((p) => p.runs.forEach((r) => { if (r.fs) r.fs = Math.max(min, Math.round(r.fs * k)); }));
              changed = true; log.push({ slide: i + 1, id: e.id, fix: `font -> ${e.ts.fs}` });
            }
          });
          if (!changed) break;
        }
      });
    });
    return log;
  }

  // Report problems a human reviewer would catch.
  function lint(doc, assets) {
    const out = [], add = (slide, severity, code, msg, id) => out.push({ slide, severity, code, msg, ...(id ? { id } : {}) });
    withHost(doc, assets, (host, addSlide) => {
      doc.slides.forEach((s, i) => {
        host.replaceChildren();
        const node = addSlide(s, i), n = i + 1;
        if (!s.hidden && !s.els.some((e) => e.ph === 'title' && M.plainOf(e).trim()) && s.layout !== 'blank' ) add(n, 'warn', 'no-title', 'Slide has no title');
        const words = s.els.reduce((a, e) => a + (e.paras ? M.plainOf(e).split(/\s+/).filter(Boolean).length : 0), 0);
        if (words > 90) add(n, 'warn', 'dense', `${words} words on one slide; consider splitting`);
        if (!s.els.length) add(n, 'warn', 'empty', 'Slide has no content');
        const boxes = [];
        M.walk(s.els, (e) => {
          const el = node.querySelector(`[data-id="${e.id}"]`);
          if (!el) return;
          const r = { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight };
          if (e.type !== 'line' && (r.x < -2 || r.y < -2 || r.x + r.w > 962 || r.y + r.h > 542) && !e.rot) add(n, 'error', 'off-slide', `${e.type}${e.name ? ' "' + e.name + '"' : ''} extends past the slide edge (x ${Math.round(r.x)}, y ${Math.round(r.y)}, w ${Math.round(r.w)}, h ${Math.round(r.h)})`, e.id);
          const o = overflowOf(node, e);
          if (o && o.over > 1) add(n, 'error', 'overflow', `${e.type} content is ${Math.round(o.over)}px taller than its box; shorten text or enlarge the box`, e.id);
          if (e.paras && M.plainOf(e).trim()) {
            const bg = e.fill && typeof e.fill === 'string' ? e.fill : e.fill && e.fill.g ? S.mix(e.fill.g[0], e.fill.g[1], 0.5) : s.bg.g ? S.mix(s.bg.g[0], s.bg.g[1], 0.5) : s.bg.c;
            const lum = (hex) => { const v = S.hexToRgb(hex).map((c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
            const c = e.ts.c && S.hexOk(e.ts.c) && S.hexOk(bg) ? (Math.max(lum(e.ts.c), lum(bg)) + 0.05) / (Math.min(lum(e.ts.c), lum(bg)) + 0.05) : 21;
            if (c < 4.5) add(n, 'warn', 'contrast', `text contrast ${c.toFixed(1)}:1 (need 4.5:1)`, e.id);
            const sizes = [e.ts.fs, ...e.paras.flatMap((p) => p.runs.map((r) => r.fs).filter(Boolean))];
            if (Math.min(...sizes) < 14 && e.type !== 'table' && e.name !== 'Sources') add(n, 'warn', 'small-text', `text as small as ${Math.min(...sizes)}px; aim for 18px or more`, e.id);
          }
          if (e.type === 'image' && !(e.alt || '').trim()) add(n, 'warn', 'alt-missing', 'image has no alt text', e.id);
          if (e.type === 'chart' && !e.title && !(e.alt || '').trim()) add(n, 'warn', 'chart-untitled', 'chart has no title or alt text', e.id);
          if (e.ph !== 'bar' && e.type !== 'line' && !e.ph) boxes.push({ id: e.id, ...r, type: e.type, bg: e.type === 'shape' && !M.plainOf(e).trim() });
          if (e.ph && ['title', 'sub', 'body', 'body2'].includes(e.ph)) boxes.push({ id: e.id, ...r, type: e.type });
        });
        for (let a = 0; a < boxes.length; a++) for (let b = a + 1; b < boxes.length; b++) {
          const p = boxes[a], q = boxes[b];
          if (p.bg || q.bg) continue; // decorative shapes may sit behind content
          const iw = Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x), ih = Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y);
          if (iw > 4 && ih > 4 && (iw * ih) / Math.min(p.w * p.h, q.w * q.h) > 0.15) add(n, 'warn', 'overlap', `${p.type} and ${q.type} overlap by ${Math.round(((iw * ih) / Math.min(p.w * p.h, q.w * q.h)) * 100)}%`, p.id);
        }
      });
    });
    return out;
  }

  // Text outline with geometry: lets an author "see" a deck without rendering it.
  function outline(doc) {
    return doc.slides.map((s, i) => {
      const lines = [`Slide ${i + 1}${s.layout ? ' [' + s.layout + ']' : ''}${s.hidden ? ' (hidden)' : ''}${s.trans && s.trans.k !== 'none' ? ' transition:' + s.trans.k : ''}`];
      M.walk(s.els, (e) => {
        const g = `@${Math.round(e.x)},${Math.round(e.y)} ${Math.round(e.w)}x${Math.round(e.h)}`;
        const txt = e.paras ? M.plainOf(e).replace(/\n/g, ' | ').slice(0, 110) : '';
        const extra = e.type === 'chart' ? ` ${e.ck} "${e.title || ''}" ${e.cats.length} cats x ${e.series.length} series` : e.type === 'table' ? ` ${e.rows.length}x${e.cols.length}` : e.type === 'shape' ? ' ' + e.shape : '';
        lines.push(`  - ${e.type}${e.ph ? '(' + e.ph + ')' : ''}${extra} ${g}${txt ? ' "' + txt + '"' : ''}${e.anim ? ' anim:' + e.anim.k : ''}`);
      });
      if (s.notes) lines.push('  notes: ' + s.notes.slice(0, 100).replace(/\n/g, ' '));
      return lines.join('\n');
    }).join('\n');
  }

  S.spec = {
    // Build a document from a spec. Returns { doc, assets, warnings, fixes, issues }. Does not touch the editor.
    async build(spec, opts = {}) {
      if (!spec || typeof spec !== 'object' || !Array.isArray(spec.slides) || !spec.slides.length) throw new Error('spec needs a non-empty "slides" array');
      if (spec.slides.length > 300) throw new Error('too many slides (max 300)');
      const b = builder(spec);
      // a slide like { "references": true } marks where the References slides go; they are built last so numbering covers every citation
      let at = -1, refOpts = spec.references;
      for (let i = 0; i < spec.slides.length; i++) {
        const sl = spec.slides[i] || {};
        if (sl.references) { if (at < 0) { at = b.doc.slides.length; refOpts = sl.references; } continue; }
        await b.build(sl, i);
      }
      b.unused();
      if (refOpts) await b.references(refOpts, at < 0 ? undefined : at);
      const fixes = opts.fit === false ? [] : fit(b.doc, b.assets);
      const issues = lint(b.doc, b.assets);
      return { doc: b.doc, assets: b.assets, warnings: b.warn, fixes, issues };
    },
    // Build and open in the editor.
    async open(spec, opts) {
      const r = await S.spec.build(spec, opts);
      S.files.open(r.doc, r.assets);
      return r;
    },
    lint, fit, outline,
    schema: { layouts: LAYOUT_KEYS, themes: Object.keys(M.THEMES), shapes: S.shapes.list.map((s) => s.k), animations: ANIMS, transitions: TRANS, charts: ['column', 'bar', 'line', 'area', 'pie', 'donut', 'scatter'], source: { fields: ['author', 'title', 'year', 'publisher', 'url', 'accessed', 'license'], inline: '[@key]' } },
  };
})(window.S);
