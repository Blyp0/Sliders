// Document model v2: themes, layouts, element factories, rich text helpers, sanitising loader.
(function (S) {
  const { uid, clamp, hexOk, clone } = S;
  const W = 960, H = 540;

  const FONTS = ['Arial', 'Helvetica', 'Georgia', 'Times New Roman', 'Palatino', 'Garamond', 'Courier New', 'Verdana', 'Tahoma', 'Trebuchet MS', 'Impact', 'Comic Sans MS', 'Futura', 'Avenir', 'Gill Sans', 'Optima', 'Menlo', 'Lucida Grande'];
  // bg/text/accents drive the colour palette; hf/bf are heading/body fonts.
  const THEMES = {
    Light: { bg: '#ffffff', text: '#1f2430', acc: ['#4f6df5', '#e8590c', '#2f9e44', '#f59f00', '#7048e8', '#0c8599'], hf: 'Arial', bf: 'Arial' },
    Dark: { bg: '#14161c', text: '#f2f3f7', acc: ['#7aa2ff', '#ff922b', '#51cf66', '#ffd43b', '#b197fc', '#3bc9db'], hf: 'Arial', bf: 'Arial' },
    Midnight: { bg: '#0b1b3a', text: '#eef3ff', acc: ['#ffb347', '#4dabf7', '#69db7c', '#ff8787', '#da77f2', '#63e6be'], hf: 'Georgia', bf: 'Arial' },
    Sunrise: { bg: '#fff4e6', text: '#3a2418', acc: ['#e8590c', '#d6336c', '#f59f00', '#5c940d', '#1971c2', '#6741d9'], hf: 'Georgia', bf: 'Verdana' },
    Forest: { bg: '#10241b', text: '#e6f4ea', acc: ['#51cf66', '#ffd43b', '#4dabf7', '#ff8787', '#b197fc', '#38d9a9'], hf: 'Trebuchet MS', bf: 'Trebuchet MS' },
    Paper: { bg: '#faf7f0', text: '#2b2b2b', acc: ['#c92a2a', '#364fc7', '#2b8a3e', '#e67700', '#862e9c', '#0b7285'], hf: 'Palatino', bf: 'Palatino' },
    Mono: { bg: '#ffffff', text: '#111111', acc: ['#111111', '#495057', '#868e96', '#adb5bd', '#e03131', '#1971c2'], hf: 'Courier New', bf: 'Courier New' },
    Ocean: { bg: '#e7f5ff', text: '#0b2540', acc: ['#1971c2', '#0c8599', '#5f3dc4', '#e8590c', '#2f9e44', '#c2255c'], hf: 'Verdana', bf: 'Verdana' },
    Neon: { bg: '#0d0221', text: '#f5f0ff', acc: ['#ff2a6d', '#05d9e8', '#d1f7ff', '#ffe66d', '#7d5fff', '#00ff9f'], hf: 'Impact', bf: 'Arial' },
    Slate: { bg: '#f1f3f5', text: '#212529', acc: ['#364fc7', '#e8590c', '#2b8a3e', '#c2255c', '#f08c00', '#0b7285'], hf: 'Helvetica', bf: 'Helvetica' },
  };
  const themeOf = (doc) => (doc.theme === 'Custom' && doc.ct ? doc.ct : THEMES[doc.theme] || THEMES.Light);
  const palette = (doc) => { const t = themeOf(doc); return [t.bg, t.text, ...t.acc]; };

  // ---------- rich text ----------
  // paras: [{ al, bu:null|'dot'|'num', lv, ls, sb, runs:[{ t, b,i,u,s, c, fs, ff, hl, link }] }]
  const mkRun = (t, o) => Object.assign({ t }, o);
  const mkPara = (t = '', o = {}) => Object.assign({ al: null, bu: null, lv: 0, ls: null, sb: 0, runs: t ? [{ t }] : [] }, o);
  const fromPlain = (s) => String(s || '').split('\n').map((l) => mkPara(l));
  const toPlain = (paras) => (paras || []).map((p) => p.runs.map((r) => r.t).join('')).join('\n');

  // ---------- element factory ----------
  function ts(doc, role) {
    const t = themeOf(doc);
    return { fs: 24, ff: role === 'head' ? t.hf : t.bf, c: t.text, b: false, i: false, u: false, s: false };
  }
  const BASE = () => ({ id: uid(), x: 100, y: 100, w: 200, h: 120, rot: 0, fx: false, fy: false, lock: false, name: '', alt: '', op: 1, shadow: null, anim: null });

  function mk(doc, type, o = {}) {
    const t = themeOf(doc);
    const e = BASE();
    e.type = type;
    if (type === 'text' || type === 'shape' || type === 'line') {
      Object.assign(e, {
        shape: 'rect', adj: null, fill: null, stroke: null, sw: 0, dash: 'solid', paras: [mkPara('')], ts: ts(doc),
        va: type === 'shape' ? 'middle' : 'top', al: type === 'shape' ? 'center' : 'left', pad: 8, autoh: type === 'text',
      });
      if (type === 'shape') { e.fill = t.acc[0]; e.ts.c = S.isDark(t.acc[0]) ? '#ffffff' : '#111111'; }
      if (type === 'line') Object.assign(e, { w: 300, h: 0, stroke: t.text, sw: 4, ah: 'none', at: 'none', paras: [] });
    } else if (type === 'image') {
      Object.assign(e, { asset: null, crop: { l: 0, t: 0, r: 0, b: 0 }, mask: 'rect', rad: 0, stroke: null, sw: 0, dash: 'solid', flt: { br: 1, co: 1, gr: 0, sa: 1, bl: 0 } });
    } else if (type === 'table') {
      Object.assign(e, { w: 600, h: 200, hdr: true, band: true, bc: S.mix(t.bg, t.text, 0.25), ac: t.acc[0], ts: Object.assign(ts(doc), { fs: 18 }), cols: [200, 200, 200], rows: [] });
      for (let r = 0; r < 3; r++) e.rows.push({ h: 50, cells: [0, 1, 2].map((c) => ({ t: r === 0 ? 'Header ' + (c + 1) : '', al: 'left', fill: null, b: null, c: null })) });
    } else if (type === 'chart') {
      Object.assign(e, { w: 520, h: 330, ck: 'column', title: 'Chart title', legend: true, grid: true, labels: false, stack: false, ts: Object.assign(ts(doc), { fs: 14 }),
        cats: ['Q1', 'Q2', 'Q3', 'Q4'], series: [{ n: 'Series A', v: [4, 6, 5, 8], c: t.acc[0] }, { n: 'Series B', v: [3, 4, 7, 6], c: t.acc[1] }] });
    } else if (type === 'group') {
      Object.assign(e, { kids: [], cw: 1, ch: 1 });
    }
    return Object.assign(e, o);
  }

  // ---------- layouts ----------
  // Placeholders carry `ph` so a layout change can re-seat existing text.
  function layoutEls(doc, kind) {
    const t = themeOf(doc);
    const T = (ph, o, text) => {
      const e = mk(doc, 'text', Object.assign({ ph, autoh: false, ts: ts(doc, ph === 'title' || ph === 'sub' ? 'head' : 'body') }, o));
      e.paras = fromPlain('');
      e.paras.forEach((q) => (q.runs = []));
      return e;
    };
    const sz = (e, fs, b) => { e.ts.fs = fs; e.ts.b = !!b; return e; };
    switch (kind) {
      case 'title': return [
        Object.assign(sz(T('title', { x: 60, y: 150, w: 840, h: 130, va: 'bottom', al: 'center' }, 'Presentation title'), 56, true)),
        Object.assign(sz(T('sub', { x: 60, y: 300, w: 840, h: 70, al: 'center' }, 'Subtitle'), 26), { }),
      ].map((e, i) => (i === 1 && (e.ts.c = t.acc[0]), e));
      case 'content': return [
        sz(T('title', { x: 60, y: 36, w: 840, h: 84, va: 'middle' }, 'Slide title'), 40, true),
        Object.assign(sz(T('body', { x: 60, y: 140, w: 840, h: 350 }, 'First point\nSecond point\nThird point'), 26), { }),
      ].map((e) => (e.ph === 'body' && e.paras.forEach((p) => (p.bu = 'dot')), e));
      case 'two': return [
        sz(T('title', { x: 60, y: 36, w: 840, h: 84, va: 'middle' }, 'Slide title'), 40, true),
        sz(T('body', { x: 60, y: 140, w: 405, h: 350 }, 'Left column\nPoint\nPoint'), 24),
        sz(T('body2', { x: 495, y: 140, w: 405, h: 350 }, 'Right column\nPoint\nPoint'), 24),
      ].map((e) => (e.ph !== 'title' && e.paras.forEach((p) => (p.bu = 'dot')), e));
      case 'titleonly': return [sz(T('title', { x: 60, y: 36, w: 840, h: 84, va: 'middle' }, 'Slide title'), 40, true)];
      case 'section': return [
        mk(doc, 'shape', { ph: 'bar', x: 68, y: 214, w: 120, h: 8, fill: t.acc[0], paras: [] }),
        sz(T('title', { x: 60, y: 236, w: 840, h: 110 }, 'Section title'), 48, true),
      ];
      case 'quote': return [
        sz(T('title', { x: 120, y: 120, w: 720, h: 220, va: 'middle', al: 'center' }, '\u201CA memorable quote goes here.\u201D'), 40),
        T('sub', { x: 120, y: 360, w: 720, h: 50, al: 'center', ts: Object.assign(ts(doc), { fs: 22, c: t.acc[0] }) }, '\u2014 Author'),
      ];
      case 'caption': return [
        mk(doc, 'shape', { ph: 'media', x: 60, y: 60, w: 500, h: 420, fill: S.mix(t.bg, t.text, 0.1), paras: fromPlain('Image'), ts: Object.assign(ts(doc), { c: S.mix(t.bg, t.text, 0.5) }) }),
        sz(T('title', { x: 600, y: 120, w: 300, h: 120, va: 'bottom' }, 'Caption title'), 32, true),
        sz(T('body', { x: 600, y: 250, w: 300, h: 200 }, 'Describe the image here.'), 20),
      ];
      default: return [];
    }
  }
  const LAYOUTS = [['title', 'Title'], ['content', 'Title + content'], ['two', 'Two columns'], ['titleonly', 'Title only'], ['section', 'Section header'], ['quote', 'Quote'], ['caption', 'Image + caption'], ['blank', 'Blank']];

  const newSlide = (doc, kind = 'blank') => ({ id: uid(), bg: { c: themeOf(doc).bg }, notes: '', trans: { k: 'none', d: 500 }, hidden: false, els: layoutEls(doc, kind) });
  function newDoc() {
    const doc = { title: 'Untitled presentation', theme: 'Light', footer: { num: false, text: '' }, slides: [] };
    doc.slides.push(newSlide(doc, 'title'));
    return doc;
  }

  // Re-seat placeholder text on a new layout, keeping user content.
  function applyLayout(doc, slide, kind) {
    const fresh = layoutEls(doc, kind);
    const used = new Set();
    const keep = [];
    for (const e of slide.els) {
      const m = e.ph && fresh.find((f) => f.ph === e.ph && !used.has(f.id));
      if (m) { used.add(m.id); Object.assign(e, { x: m.x, y: m.y, w: m.w, h: m.h, va: m.va, al: m.al }); keep.push(e); }
      else if (e.ph === 'bar' || e.ph === 'media') { /* decoration of the old layout: drop when empty of user text */ if (S.model.plainOf(e).trim() && e.ph === 'media') keep.push(e); }
      else keep.push(e);
    }
    const add = fresh.filter((f) => !used.has(f.id) && !keep.some((e) => e.ph && e.ph === f.ph));
    slide.els = [...keep.filter((e) => e.ph !== 'bar' || kind === 'section'), ...add];
    slide.layout = kind;
  }

  const plainOf = (e) => (e.paras ? toPlain(e.paras) : e.rows ? e.rows.map((r) => r.cells.map((c) => c.t).join('\t')).join('\n') : e.kids ? e.kids.map(plainOf).join('\n') : e.title || '');

  // ---------- sanitising loader (also migrates v1 files) ----------
  const TYPES = ['text', 'shape', 'line', 'image', 'table', 'chart', 'group'];
  const num = (v, d) => (v !== null && v !== '' && Number.isFinite(+v) ? +v : d);
  const col = (v, d = null) => (hexOk(v) ? v.toLowerCase() : d);
  const str = (v, d = '', max = 50000) => (typeof v === 'string' ? v.slice(0, max) : d);
  const oneOf = (v, arr, d) => (arr.includes(v) ? v : d);
  const fillOf = (f) => {
    if (hexOk(f)) return f.toLowerCase();
    if (f && typeof f === 'object' && Array.isArray(f.g) && hexOk(f.g[0]) && hexOk(f.g[1])) return { g: [f.g[0].toLowerCase(), f.g[1].toLowerCase()], a: num(f.a, 90) };
    return null;
  };
  const shadowOf = (s) => (s && typeof s === 'object' ? { x: num(s.x, 0), y: num(s.y, 4), b: clamp(num(s.b, 8), 0, 100), c: col(s.c, '#000000'), o: clamp(num(s.o, 0.35), 0, 1) } : null);
  const animOf = (a) => (a && typeof a === 'object' && a.k ? { k: str(a.k, 'fade', 20), trig: oneOf(a.trig, ['click', 'with', 'after'], 'click'), d: clamp(num(a.d, 500), 50, 5000), dl: clamp(num(a.dl, 0), 0, 10000), dir: oneOf(a.dir, ['l', 'r', 't', 'b'], 'l'), out: !!a.out } : null);

  function normText(o, d) {
    const base = ts(d);
    const t = o.ts || {};
    return { fs: clamp(num(t.fs, base.fs), 4, 600), ff: str(t.ff, base.ff, 60) || base.ff, c: col(t.c, base.c), b: !!t.b, i: !!t.i, u: !!t.u, s: !!t.s };
  }
  function normParas(raw) {
    if (!Array.isArray(raw)) return [mkPara('')];
    const out = raw.slice(0, 2000).map((p) => {
      const q = mkPara('', { al: oneOf(p.al, ['left', 'center', 'right', 'justify'], null), bu: oneOf(p.bu, ['dot', 'num'], null), lv: clamp(num(p.lv, 0), 0, 5), ls: p.ls == null ? null : clamp(num(p.ls, 1.2), 0.6, 4), sb: clamp(num(p.sb, 0), 0, 200) });
      q.runs = (Array.isArray(p.runs) ? p.runs : []).slice(0, 2000).map((r) => {
        const x = { t: str(r.t, '', 20000) };
        for (const k of ['b', 'i', 'u', 's']) if (r[k] === true || r[k] === false) x[k] = r[k];
        if (hexOk(r.c)) x.c = r.c.toLowerCase();
        if (hexOk(r.hl)) x.hl = r.hl.toLowerCase();
        if (r.fs != null) x.fs = clamp(num(r.fs, 24), 4, 600);
        if (typeof r.ff === 'string') x.ff = r.ff.slice(0, 60);
        if (typeof r.link === 'string' && /^(https?:|mailto:)/i.test(r.link)) x.link = r.link.slice(0, 500);
        return x;
      });
      return q;
    });
    return out.length ? out : [mkPara('')];
  }

  function normEl(o, d, assetOf, depth = 0) {
    if (!o || typeof o !== 'object') return null;
    let type = o.type;
    // v1 migration
    let shape = o.shape;
    if (['rect', 'round', 'ellipse', 'triangle', 'arrow'].includes(type)) { shape = { arrow: 'arrowR' }[type] || type; type = 'shape'; }
    if (!TYPES.includes(type) || (type === 'group' && depth > 4)) return null;
    const e = mk(d, type);
    Object.assign(e, {
      id: ident(o.id), x: num(o.x, 100), y: num(o.y, 100), w: Math.max(type === 'line' ? 1 : 1, num(o.w, e.w)), h: Math.max(0, num(o.h, e.h)), rot: num(o.rot, 0),
      fx: !!o.fx, fy: !!o.fy, lock: !!o.lock, name: str(o.name, '', 100), alt: str(o.alt, '', 500), op: clamp(num(o.op, 1), 0.02, 1),
      shadow: shadowOf(o.shadow), anim: animOf(o.anim),
    });
    if (typeof o.ph === 'string') e.ph = o.ph.slice(0, 12);
    if (type === 'line') e.h = 0;
    else e.h = Math.max(1, e.h);
    if (type === 'text' || type === 'shape' || type === 'line') {
      e.shape = S.shapes.byKey[shape] ? shape : 'rect';
      e.adj = o.adj == null ? null : clamp(num(o.adj, 0.5), 0, 1);
      e.fill = 'fill' in o ? fillOf(o.fill) : e.fill;
      e.stroke = 'stroke' in o ? col(o.stroke, null) : e.stroke;
      e.sw = clamp(num(o.sw, e.sw), 0, 60);
      e.dash = oneOf(o.dash, ['solid', 'dash', 'dot'], 'solid');
      e.va = oneOf(o.va, ['top', 'middle', 'bottom'], e.va);
      e.al = oneOf(o.al, ['left', 'center', 'right', 'justify'], e.al);
      e.pad = clamp(num(o.pad, 8), 0, 100);
      e.autoh = 'autoh' in o ? !!o.autoh : e.autoh;
      if (o.paras) e.paras = normParas(o.paras);
      else if (typeof o.text === 'string') {
        // v1: single style per box, plain text; colours lived on the element
        e.paras = fromPlain(o.text.replace(/^• /gm, ''));
        if (/^• /m.test(o.text)) e.paras.forEach((p) => (p.bu = 'dot'));
        e.ts = { fs: clamp(num(o.fs, 24), 4, 600), ff: FONTS.includes(o.ff) ? o.ff : 'Arial', c: col(o.color, e.ts.c), b: !!o.b, i: !!o.i, u: !!o.u, s: false };
        e.al = oneOf(o.al, ['left', 'center', 'right'], e.al);
      }
      if (o.ts) e.ts = normText(o, d);
      if (type === 'line') { e.ah = oneOf(o.ah, ['none', 'arrow', 'dot', 'open'], 'none'); e.at = oneOf(o.at, ['none', 'arrow', 'dot', 'open'], 'none'); }
    } else if (type === 'image') {
      e.asset = assetOf(o.asset);
      if (!e.asset) return null;
      const c = o.crop || {};
      e.crop = { l: clamp(num(c.l, 0), 0, 0.95), t: clamp(num(c.t, 0), 0, 0.95), r: clamp(num(c.r, 0), 0, 0.95), b: clamp(num(c.b, 0), 0, 0.95) };
      e.mask = oneOf(o.mask, ['rect', 'ellipse'], 'rect');
      e.rad = clamp(num(o.rad, 0), 0, 500);
      e.stroke = col(o.stroke, null); e.sw = clamp(num(o.sw, 0), 0, 60); e.dash = oneOf(o.dash, ['solid', 'dash', 'dot'], 'solid');
      const f = o.flt || {};
      e.flt = { br: clamp(num(f.br, 1), 0, 3), co: clamp(num(f.co, 1), 0, 3), gr: clamp(num(f.gr, 0), 0, 1), sa: clamp(num(f.sa, 1), 0, 3), bl: clamp(num(f.bl, 0), 0, 20) };
    } else if (type === 'table') {
      const rows = (Array.isArray(o.rows) ? o.rows : []).slice(0, 60);
      const nc = clamp(Array.isArray(o.cols) ? o.cols.length : 0, 1, 20);
      if (!rows.length) return null;
      e.cols = Array.from({ length: nc }, (_, i) => clamp(num(o.cols[i], 100), 20, 2000));
      e.rows = rows.map((r) => ({ h: clamp(num(r.h, 40), 16, 800), cells: Array.from({ length: nc }, (_, i) => {
        const c = (r.cells && r.cells[i]) || {};
        return { t: str(c.t, '', 5000), al: oneOf(c.al, ['left', 'center', 'right'], 'left'), fill: col(c.fill, null), b: c.b == null ? null : !!c.b, c: col(c.c, null) };
      }) }));
      e.hdr = o.hdr !== false; e.band = o.band !== false; e.bc = col(o.bc, e.bc); e.ac = col(o.ac, e.ac);
      e.ts = normText(o, d);
      e.w = e.cols.reduce((a, b) => a + b, 0);
      e.h = e.rows.reduce((a, r) => a + r.h, 0);
    } else if (type === 'chart') {
      e.ck = oneOf(o.ck, ['column', 'bar', 'line', 'area', 'pie', 'donut', 'scatter'], 'column');
      e.title = str(o.title, '', 200); e.legend = o.legend !== false; e.grid = o.grid !== false; e.labels = !!o.labels; e.stack = !!o.stack;
      e.cats = (Array.isArray(o.cats) ? o.cats : []).slice(0, 60).map((c) => str(String(c), '', 80));
      const pal = themeOf(d).acc;
      e.series = (Array.isArray(o.series) ? o.series : []).slice(0, 12).map((s, i) => ({ n: str(s.n, 'Series ' + (i + 1), 80), c: col(s.c, pal[i % pal.length]), v: e.cats.map((_, j) => num(s.v && s.v[j], 0)) }));
      if (!e.series.length) return null;
      e.ts = normText(o, d);
    } else if (type === 'group') {
      e.kids = (Array.isArray(o.kids) ? o.kids : []).map((k) => normEl(k, d, assetOf, depth + 1)).filter(Boolean);
      if (!e.kids.length) return null;
      e.cw = Math.max(1, num(o.cw, e.w)); e.ch = Math.max(1, num(o.ch, e.h));
    }
    return e;
  }

  // raw = { format, version, doc, assets }  ->  { doc, assets }   (throws on garbage)
  let KEEP = false;
  const ident = (v) => (KEEP && typeof v === 'string' && /^[\w-]{3,40}$/.test(v) ? v : uid());
  function normalize(raw, opts) {
    KEEP = !!(opts && opts.keepIds);
    try { return normalizeInner(raw); } finally { KEEP = false; }
  }
  function normalizeInner(raw) {
    const rd = raw && raw.doc;
    if (!rd || !Array.isArray(rd.slides) || !rd.slides.length) throw new Error('Not a Sliders file');
    const src = raw.assets && typeof raw.assets === 'object' ? raw.assets : {};
    const map = {}, keep = {};
    const assetOf = (old) => {
      if (typeof old !== 'string' || !(old in src) || !/^data:image\/(png|jpeg|gif|webp|svg\+xml);base64,/.test(src[old])) return null;
      if (!map[old]) { map[old] = KEEP ? old : uid(); keep[map[old]] = src[old]; }
      return map[old];
    };
    const ct = rd.theme === 'Custom' && rd.ct && hexOk(rd.ct.bg) && hexOk(rd.ct.text) && Array.isArray(rd.ct.acc) && rd.ct.acc.length >= 6 && rd.ct.acc.every(hexOk)
      ? { bg: rd.ct.bg.toLowerCase(), text: rd.ct.text.toLowerCase(), acc: rd.ct.acc.slice(0, 6).map((c) => c.toLowerCase()), hf: str(rd.ct.hf, 'Arial', 60), bf: str(rd.ct.bf, 'Arial', 60) } : null;
    const d = { title: str(rd.title, 'Untitled presentation', 200), theme: ct ? 'Custom' : THEMES[rd.theme] ? rd.theme : 'Light', ...(ct ? { ct } : {}), footer: { num: !!(rd.footer && rd.footer.num), text: str(rd.footer && rd.footer.text, '', 200) }, slides: [] };
    d.slides = rd.slides.slice(0, 1000).map((s) => {
      const bg = s.bg && typeof s.bg === 'object' ? s.bg : { c: s.bg };
      const nb = { c: col(bg.c, themeOf(d).bg) };
      const g = fillOf(bg.g ? { g: bg.g, a: bg.a } : null);
      if (g) nb.g = g.g, nb.a = g.a;
      if (bg.img) { const a = assetOf(bg.img); if (a) nb.img = a; }
      const tr = s.trans || {};
      return {
        id: ident(s.id), bg: nb, notes: str(s.notes, ''), hidden: !!s.hidden, layout: s.layout ? str(s.layout, '', 12) : undefined,
        trans: { k: oneOf(tr.k, ['none', 'fade', 'push', 'wipe', 'zoom', 'flip', 'cube'], 'none'), d: clamp(num(tr.d, 500), 100, 3000) },
        els: (Array.isArray(s.els) ? s.els : []).slice(0, 2000).map((e) => normEl(e, d, assetOf)).filter(Boolean),
      };
    });
    return { doc: d, assets: keep };
  }

  // Deep helpers
  const walk = (els, fn) => els.forEach((e) => { fn(e); if (e.kids) walk(e.kids, fn); });
  const remapIds = (e) => { e.id = uid(); if (e.kids) e.kids.forEach(remapIds); return e; };

  // Validators for data arriving from collaborators (ids are preserved so edits can be matched up).
  const keepOpts = { keepIds: true };
  const metaOf = (d) => ({ title: d.title, theme: d.theme, ...(d.ct ? { ct: d.ct } : {}), footer: d.footer });
  function sanitizeSlide(slide, d, assets) { return normalize({ doc: { ...metaOf(d), slides: [slide] }, assets }, keepOpts).doc.slides[0]; }
  function sanitizeEl(el, d, assets) { const t = sanitizeSlide({ id: 'x00', els: [el] }, d, assets); return t.els[0] || null; }
  function sanitizeMeta(rd) { const n = normalize({ doc: { ...rd, slides: [{}] }, assets: {} }, keepOpts).doc; delete n.slides; return n; }
  function sanitizeDoc(raw) { return normalize(raw, keepOpts); }

  S.model = { sanitizeSlide, sanitizeEl, sanitizeMeta, sanitizeDoc, W, H, FONTS, THEMES, LAYOUTS, themeOf, palette, mk, mkPara, mkRun, fromPlain, toPlain, plainOf, ts, newSlide, newDoc, layoutEls, applyLayout, normalize, walk, remapIds };
})(window.S);
