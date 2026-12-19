(function () {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const W = 960, H = 540;
  const FONTS = ['Arial', 'Georgia', 'Times New Roman', 'Courier New', 'Verdana', 'Trebuchet MS', 'Impact'];
  const THEMES = {
    Light: { bg: '#ffffff', text: '#1f2430', accent: '#4f6df5' },
    Dark: { bg: '#14161c', text: '#f2f3f7', accent: '#7aa2ff' },
    Midnight: { bg: '#0b1b3a', text: '#eef3ff', accent: '#ffb347' },
    Sunrise: { bg: '#fff4e6', text: '#3a2418', accent: '#e8590c' },
    Forest: { bg: '#10241b', text: '#e6f4ea', accent: '#51cf66' },
  };
  const TYPES = ['text', 'rect', 'round', 'ellipse', 'triangle', 'arrow', 'line', 'image'];
  const TEXTY = ['text', 'rect', 'round', 'ellipse', 'triangle', 'arrow'];
  const STORE = 'sliders:autosave';

  let doc, assets, cur = 0, sel = [], editing = null, scale = 1;
  let hist = [], hi = -1, clip = [], clipMarker = '', gesture = null, slidesFocus = false;

  const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-3);
  const th = () => THEMES[doc.theme] || THEMES.Light;
  const slide = () => doc.slides[cur];
  const find = (id) => slide().els.find((e) => e.id === id);
  const selEls = () => sel.map(find).filter(Boolean);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  // ---------- model ----------
  function mk(type, o = {}) {
    const t = th();
    const shape = type !== 'text' && type !== 'image';
    const line = type === 'line';
    return Object.assign({
      id: uid(), type, x: 100, y: 100, w: line ? 300 : 200, h: line ? 12 : 120, rot: 0,
      fill: shape && !line ? t.accent : null, stroke: line ? t.text : null, sw: line ? 4 : 0, op: 1,
      text: '', fs: 24, ff: 'Arial', color: shape ? '#ffffff' : t.text, b: false, i: false, u: false,
      al: shape ? 'center' : 'left', va: shape ? 'middle' : 'top',
    }, o);
  }

  function layoutEls(kind) {
    const t = th();
    const T = (o) => mk('text', o);
    if (kind === 'title') return [
      T({ x: 60, y: 160, w: 840, h: 120, text: 'Presentation title', fs: 54, b: true, al: 'center', va: 'bottom' }),
      T({ x: 60, y: 300, w: 840, h: 60, text: 'Subtitle', fs: 26, al: 'center', color: t.accent }),
    ];
    if (kind === 'content') return [
      T({ x: 60, y: 36, w: 840, h: 84, text: 'Slide title', fs: 40, b: true, va: 'middle' }),
      T({ x: 60, y: 140, w: 840, h: 350, text: '• First point\n• Second point\n• Third point', fs: 26 }),
    ];
    if (kind === 'section') return [
      mk('rect', { x: 68, y: 214, w: 120, h: 8 }),
      T({ x: 60, y: 236, w: 840, h: 110, text: 'Section title', fs: 48, b: true }),
    ];
    return [];
  }

  const newSlide = (kind) => ({ id: uid(), bg: th().bg, notes: '', els: layoutEls(kind) });
  const newDoc = () => {
    doc = { title: 'Untitled presentation', theme: 'Light', slides: [] };
    assets = {};
    doc.slides.push(newSlide('title'));
    cur = 0; sel = []; hist = []; hi = -1;
  };

  // Validate and sanitize a parsed file; ids are regenerated so they are always selector-safe.
  function normalize(raw) {
    if (!raw || !Array.isArray(raw.doc && raw.doc.slides) || !raw.doc.slides.length) throw new Error('Not a Sliders file');
    const num = (v, d) => (Number.isFinite(+v) && v !== null && v !== '' ? +v : d);
    const col = (v, d) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : d);
    const str = (v, d, max = 20000) => (typeof v === 'string' ? v.slice(0, max) : d);
    const map = {};
    const keep = {};
    const srcAssets = raw.assets && typeof raw.assets === 'object' ? raw.assets : {};
    const aid = (old) => {
      if (!(old in srcAssets) || !/^data:image\/(png|jpeg|gif);base64,/.test(srcAssets[old])) return null;
      if (!map[old]) { map[old] = uid(); keep[map[old]] = srcAssets[old]; }
      return map[old];
    };
    const d = {
      title: str(raw.doc.title, 'Untitled presentation', 200),
      theme: THEMES[raw.doc.theme] ? raw.doc.theme : 'Light',
      slides: raw.doc.slides.slice(0, 500).map((s) => ({
        id: uid(), bg: col(s.bg, '#ffffff'), notes: str(s.notes, ''),
        els: (Array.isArray(s.els) ? s.els : []).slice(0, 1000).map((e) => {
          if (!e || !TYPES.includes(e.type)) return null;
          const base = mk(e.type);
          const o = {
            id: uid(), type: e.type,
            x: num(e.x, base.x), y: num(e.y, base.y), w: Math.max(1, num(e.w, base.w)), h: Math.max(1, num(e.h, base.h)),
            rot: num(e.rot, 0), fill: col(e.fill, null), stroke: col(e.stroke, null), sw: clamp(num(e.sw, 0), 0, 50),
            op: clamp(num(e.op, 1), 0.05, 1), text: str(e.text, ''), fs: clamp(num(e.fs, 24), 6, 400),
            ff: FONTS.includes(e.ff) ? e.ff : 'Arial', color: col(e.color, '#000000'),
            b: !!e.b, i: !!e.i, u: !!e.u,
            al: ['left', 'center', 'right'].includes(e.al) ? e.al : 'left',
            va: ['top', 'middle', 'bottom'].includes(e.va) ? e.va : 'top',
          };
          if (e.type === 'image') { o.asset = aid(e.asset); if (!o.asset) return null; }
          return o;
        }).filter(Boolean),
      })),
    };
    return { doc: d, assets: keep };
  }

  function usedAssets() {
    const out = {};
    for (const s of doc.slides) for (const e of s.els) if (e.asset && assets[e.asset]) out[e.asset] = assets[e.asset];
    return out;
  }
  const serialize = () => JSON.stringify({ format: 'sliders', version: 1, doc, assets: usedAssets() });

  // ---------- history + autosave ----------
  let saveTimer = 0;
  function autosave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try { localStorage.setItem(STORE, serialize()); }
      catch { toast('Autosave failed (storage full). Use Save to keep a file.'); }
    }, 400);
  }
  function commit() {
    const s = JSON.stringify(doc);
    if (s !== hist[hi]) {
      hist = hist.slice(0, hi + 1);
      hist.push(s);
      if (hist.length > 200) hist.shift();
      hi = hist.length - 1;
      autosave();
    }
    refreshThumb(cur);
    updateUndo();
  }
  function restore(s) {
    doc = JSON.parse(s);
    cur = clamp(cur, 0, doc.slides.length - 1);
    sel = sel.filter((id) => find(id));
    editing = null;
    renderAll();
    autosave();
  }
  const undo = () => { if (hi > 0) { hi--; restore(hist[hi]); } };
  const redo = () => { if (hi < hist.length - 1) { hi++; restore(hist[hi]); } };
  function updateUndo() { $('#btn-undo').disabled = hi <= 0; $('#btn-redo').disabled = hi >= hist.length - 1; }

  // ---------- rendering ----------
  const SVGNS = 'http://www.w3.org/2000/svg';
  function rgba(hex, op) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${op})`;
  }

  function elNode(e) {
    const d = document.createElement('div');
    d.dataset.id = e.id;
    d.className = 'el ' + (e.type === 'text' ? 'text' : e.type === 'image' ? 'image' : 'shape');
    Object.assign(d.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px', transform: e.rot ? `rotate(${e.rot}deg)` : '' });
    if (e.type === 'image') {
      const img = new Image();
      img.src = assets[e.asset] || '';
      img.draggable = false;
      img.alt = '';
      d.append(img);
      return d;
    }
    const fill = e.fill ? rgba(e.fill, e.op) : 'none';
    const stroke = e.sw > 0 && e.stroke ? rgba(e.stroke, e.op) : 'none';
    if (e.type === 'text' || e.type === 'rect' || e.type === 'round' || e.type === 'ellipse') {
      if (e.fill) d.style.background = fill;
      if (e.sw > 0 && e.stroke) d.style.border = `${e.sw}px solid ${stroke}`;
      if (e.type === 'round') d.style.borderRadius = Math.min(e.w, e.h) * 0.16667 + 'px';
      if (e.type === 'ellipse') d.style.borderRadius = '50%';
    } else {
      const svg = document.createElementNS(SVGNS, 'svg');
      svg.setAttribute('viewBox', '0 0 100 100');
      svg.setAttribute('preserveAspectRatio', 'none');
      let shape;
      if (e.type === 'line') {
        shape = document.createElementNS(SVGNS, 'line');
        shape.setAttribute('x1', 0); shape.setAttribute('x2', 100); shape.setAttribute('y1', 50); shape.setAttribute('y2', 50);
        shape.setAttribute('stroke', e.stroke ? rgba(e.stroke, e.op) : 'none');
        shape.setAttribute('stroke-width', Math.max(e.sw, 1));
      } else {
        shape = document.createElementNS(SVGNS, 'polygon');
        const hx = ((e.w - 0.5 * Math.min(e.w, e.h)) / e.w) * 100; // matches PowerPoint rightArrow defaults
        shape.setAttribute('points', e.type === 'triangle' ? '50,0 100,100 0,100' : `0,25 ${hx},25 ${hx},0 100,50 ${hx},100 ${hx},75 0,75`);
        shape.setAttribute('fill', fill);
        shape.setAttribute('stroke', stroke);
        shape.setAttribute('stroke-width', e.sw);
        shape.setAttribute('stroke-linejoin', 'miter');
      }
      shape.setAttribute('vector-effect', 'non-scaling-stroke');
      svg.append(shape);
      d.append(svg);
      if (e.type === 'line') return d;
    }
    const t = document.createElement('div');
    t.className = 'txt';
    t.textContent = e.text;
    Object.assign(t.style, {
      fontFamily: `"${e.ff}", sans-serif`, fontSize: e.fs + 'px', color: e.color, fontWeight: e.b ? '700' : '400',
      fontStyle: e.i ? 'italic' : 'normal', textDecoration: e.u ? 'underline' : 'none', textAlign: e.al,
    });
    d.style.alignItems = { top: 'flex-start', middle: 'center', bottom: 'flex-end' }[e.va];
    d.append(t);
    return d;
  }

  function slideNode(s) {
    const d = document.createElement('div');
    d.className = 'slide';
    d.style.background = s.bg;
    d.append(...s.els.map(elNode));
    return d;
  }

  const stage = $('#stage'), wrap = $('#stage-wrap'), scaler = $('#stage-scaler'), list = $('#slide-list');
  const nodeOf = (id) => stage.querySelector(`.el[data-id="${id}"]`);

  function renderStage() {
    stage.style.background = slide().bg;
    stage.replaceChildren(...slide().els.map(elNode));
    sel.forEach((id) => nodeOf(id)?.classList.add('sel'));
    drawSel();
  }
  function refreshEl(e) {
    const n = nodeOf(e.id);
    if (n) n.replaceWith(elNode(e));
  }

  function refreshThumb(i) {
    const row = list.children[i];
    if (!row) return renderSlideList();
    const t = $('.thumb', row);
    t.replaceChildren(slideNode(doc.slides[i]));
  }

  function renderSlideList() {
    list.replaceChildren();
    doc.slides.forEach((s, i) => {
      const row = document.createElement('div');
      row.className = 'thumb-row';
      row.draggable = true;
      row.dataset.i = i;
      const num = document.createElement('div');
      num.className = 'thumb-num';
      num.textContent = i + 1;
      const t = document.createElement('div');
      t.className = 'thumb' + (i === cur ? ' sel' : '');
      t.append(slideNode(s));
      row.append(num, t);
      list.append(row);
    });
    $('.thumb.sel', list)?.scrollIntoView({ block: 'nearest' });
  }

  function renderAll() {
    renderSlideList();
    renderStage();
    $('#notes').value = slide().notes;
    syncProps();
    updateUndo();
  }

  function fit() {
    const r = wrap.getBoundingClientRect();
    scale = Math.max(0.1, Math.min((r.width - 48) / W, (r.height - 48) / H));
    scaler.style.transform = `scale(${scale})`;
    scaler.style.left = (r.width - W * scale) / 2 + 'px';
    scaler.style.top = (r.height - H * scale) / 2 + 'px';
    drawSel();
  }

  // ---------- selection overlay ----------
  const HANDLES = { nw: [0, 0], n: [50, 0], ne: [100, 0], e: [100, 50], se: [100, 100], s: [50, 100], sw: [0, 100], w: [0, 50] };
  function drawSel() {
    $$('.sel-box', stage).forEach((n) => n.remove());
    $$('.el.sel', stage).forEach((n) => n.classList.remove('sel'));
    sel.forEach((id) => nodeOf(id)?.classList.add('sel'));
    if (editing) return;
    stage.style.setProperty('--inv', 1 / scale);
    const els = selEls();
    for (const e of els) {
      const b = document.createElement('div');
      b.className = 'sel-box' + (els.length > 1 ? ' multi' : '');
      Object.assign(b.style, { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: e.h + 'px', transform: e.rot ? `rotate(${e.rot}deg)` : '' });
      if (els.length === 1) {
        for (const [k, [px, py]] of Object.entries(HANDLES)) {
          const h = document.createElement('div');
          h.className = 'handle'; h.dataset.h = k;
          h.style.left = px + '%'; h.style.top = py + '%';
          b.append(h);
        }
        const stem = document.createElement('div');
        stem.className = 'rot-stem';
        stem.style.cssText = 'left:50%;top:calc(-28px * var(--inv));height:calc(28px * var(--inv))';
        const r = document.createElement('div');
        r.className = 'handle'; r.dataset.h = 'rot';
        r.style.left = '50%'; r.style.top = 'calc(-28px * var(--inv))';
        b.append(stem, r);
      }
      stage.append(b);
    }
  }

  function select(ids, additive) {
    sel = additive ? [...new Set([...sel, ...ids])] : ids;
    drawSel();
    syncProps();
  }

  // ---------- stage interaction ----------
  const toSlide = (ev) => {
    const r = stage.getBoundingClientRect();
    return { x: (ev.clientX - r.left) / scale, y: (ev.clientY - r.top) / scale };
  };

  wrap.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    if (editing) {
      if (ev.target.closest('.el.editing')) return;
      stopEdit();
    }
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    const handle = ev.target.closest('.handle');
    const node = ev.target.closest('.el');
    const p = toSlide(ev);
    if (handle && sel.length === 1) {
      const e = find(sel[0]);
      gesture = { kind: handle.dataset.h === 'rot' ? 'rotate' : 'resize', h: handle.dataset.h, p0: p, o: { ...e }, e };
    } else if (node && stage.contains(node)) {
      const id = node.dataset.id;
      if (ev.shiftKey) select(sel.includes(id) ? sel.filter((s) => s !== id) : [...sel, id]);
      else if (!sel.includes(id)) select([id]);
      if (!sel.length) return;
      gesture = { kind: 'move', p0: p, o: new Map(selEls().map((e) => [e.id, { x: e.x, y: e.y }])), moved: false };
    } else {
      select([]);
      return;
    }
    ev.preventDefault();
  });

  window.addEventListener('pointermove', (ev) => {
    if (!gesture) return;
    const p = toSlide(ev);
    const dx = p.x - gesture.p0.x, dy = p.y - gesture.p0.y;
    if (gesture.kind === 'move') {
      if (!gesture.moved && Math.hypot(dx, dy) * scale < 3) return;
      gesture.moved = true;
      for (const e of selEls()) { const o = gesture.o.get(e.id); e.x = Math.round(o.x + dx); e.y = Math.round(o.y + dy); }
    } else if (gesture.kind === 'rotate') {
      const e = gesture.e, cx = e.x + e.w / 2, cy = e.y + e.h / 2;
      let a = (Math.atan2(p.y - cy, p.x - cx) * 180) / Math.PI + 90;
      if (ev.shiftKey) a = Math.round(a / 15) * 15;
      e.rot = Math.round(((a % 360) + 360) % 360);
    } else {
      resizeBy(gesture, dx, dy, ev.shiftKey);
    }
    selEls().forEach(refreshEl);
    drawSel();
    syncGeo();
  });

  window.addEventListener('pointerup', () => {
    if (!gesture) return;
    const g = gesture;
    gesture = null;
    if (g.kind !== 'move' || g.moved) commit();
  });

  function resizeBy(g, dx, dy, shift) {
    const o = g.o, e = g.e, th0 = (o.rot * Math.PI) / 180;
    const cos = Math.cos(th0), sin = Math.sin(th0);
    const lx = dx * cos + dy * sin, ly = -dx * sin + dy * cos; // delta in the element's own axes
    const hx = g.h.includes('e') ? 1 : g.h.includes('w') ? -1 : 0;
    const hy = g.h.includes('s') ? 1 : g.h.includes('n') ? -1 : 0;
    let w = Math.max(10, o.w + hx * lx), h = Math.max(10, o.h + hy * ly);
    if (hx && hy && (shift || o.type === 'image')) {
      const k = Math.max(w / o.w, h / o.h);
      w = o.w * k; h = o.h * k;
    }
    const cdx = (hx * (w - o.w)) / 2, cdy = (hy * (h - o.h)) / 2;
    const cx = o.x + o.w / 2 + cdx * cos - cdy * sin, cy = o.y + o.h / 2 + cdx * sin + cdy * cos;
    e.w = Math.round(w); e.h = Math.round(h);
    e.x = Math.round(cx - e.w / 2); e.y = Math.round(cy - e.h / 2);
  }

  stage.addEventListener('dblclick', (ev) => {
    const n = ev.target.closest('.el');
    if (n) startEdit(n.dataset.id);
  });

  function startEdit(id) {
    const e = find(id);
    if (!e || !TEXTY.includes(e.type)) return;
    select([id]);
    const n = nodeOf(id);
    const t = $('.txt', n);
    editing = id;
    drawSel();
    n.classList.add('editing');
    try { t.contentEditable = 'plaintext-only'; } catch { t.contentEditable = 'true'; }
    t.focus();
    const r = document.createRange();
    r.selectNodeContents(t);
    const s = getSelection();
    s.removeAllRanges(); s.addRange(r);
    t.addEventListener('blur', stopEdit, { once: true });
  }
  function stopEdit() {
    if (!editing) return;
    const id = editing;
    editing = null;
    const t = $(`.el[data-id="${id}"] .txt`, stage);
    const e = find(id);
    if (t && e) e.text = t.innerText.replace(/\n$/, '');
    renderStage();
    commit();
  }

  // ---------- slide ops ----------
  function gotoSlide(i) {
    if (editing) stopEdit();
    cur = clamp(i, 0, doc.slides.length - 1);
    sel = [];
    renderAll();
  }
  function addSlide(kind) {
    doc.slides.splice(cur + 1, 0, newSlide(kind));
    cur++; sel = [];
    renderAll(); commit();
  }
  function dupSlide() {
    const c = JSON.parse(JSON.stringify(slide()));
    c.id = uid(); c.els.forEach((e) => (e.id = uid()));
    doc.slides.splice(cur + 1, 0, c);
    cur++; sel = [];
    renderAll(); commit();
  }
  function delSlide() {
    if (doc.slides.length === 1) { doc.slides[0] = newSlide('blank'); }
    else { doc.slides.splice(cur, 1); cur = Math.min(cur, doc.slides.length - 1); }
    sel = [];
    renderAll(); commit();
  }
  function moveSlide(from, to) {
    if (from === to) return;
    const [s] = doc.slides.splice(from, 1);
    doc.slides.splice(to, 0, s);
    cur = to;
    renderAll(); commit();
  }

  list.addEventListener('click', (ev) => {
    const row = ev.target.closest('.thumb-row');
    if (row) gotoSlide(+row.dataset.i);
  });
  let dragFrom = -1;
  list.addEventListener('dragstart', (ev) => {
    const row = ev.target.closest('.thumb-row');
    if (!row) return;
    dragFrom = +row.dataset.i;
    ev.dataTransfer.effectAllowed = 'move';
    ev.dataTransfer.setData('text/plain', 'slide');
  });
  list.addEventListener('dragover', (ev) => {
    if (dragFrom < 0) return;
    ev.preventDefault();
    $$('.drop-before', list).forEach((n) => n.classList.remove('drop-before'));
    $('.thumb', ev.target.closest('.thumb-row') || list)?.classList.add('drop-before');
  });
  list.addEventListener('drop', (ev) => {
    if (dragFrom < 0) return;
    ev.preventDefault();
    const row = ev.target.closest('.thumb-row');
    let to = row ? +row.dataset.i : doc.slides.length - 1;
    const from = dragFrom;
    dragFrom = -1;
    moveSlide(from, to);
  });
  list.addEventListener('dragend', () => { dragFrom = -1; $$('.drop-before', list).forEach((n) => n.classList.remove('drop-before')); });

  // ---------- element ops ----------
  function addEl(type) {
    if (editing) stopEdit();
    const e = mk(type);
    if (type === 'text') Object.assign(e, { w: 360, h: 80, text: 'Text' });
    if (type === 'arrow') Object.assign(e, { w: 240, h: 120 });
    e.x = Math.round((W - e.w) / 2); e.y = Math.round((H - e.h) / 2);
    slide().els.push(e);
    sel = [e.id];
    renderStage(); syncProps(); commit();
    if (type === 'text') startEdit(e.id);
  }

  function readDataUrl(file) {
    return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
  }
  function loadImg(url) {
    return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
  }
  async function addImage(file) {
    try {
      let url = await readDataUrl(file);
      const img = await loadImg(url);
      const native = /^data:image\/(png|jpeg|gif);base64,/.test(url);
      if (!native || img.naturalWidth > 1920) {
        const k = Math.min(1, 1920 / img.naturalWidth);
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        url = c.toDataURL(file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png', 0.92);
      }
      const id = uid();
      assets[id] = url;
      const k = Math.min(600 / img.naturalWidth, 380 / img.naturalHeight, 1);
      const w = Math.round(img.naturalWidth * k), h = Math.round(img.naturalHeight * k);
      const e = mk('image', { asset: id, w, h, x: Math.round((W - w) / 2), y: Math.round((H - h) / 2) });
      slide().els.push(e);
      sel = [e.id];
      renderStage(); syncProps(); commit();
    } catch { toast('Could not read that image.'); }
  }

  function removeSel() {
    if (!sel.length) return;
    slide().els = slide().els.filter((e) => !sel.includes(e.id));
    sel = [];
    renderStage(); syncProps(); commit();
  }
  function duplicateSel() {
    const copies = selEls().map((e) => ({ ...e, id: uid(), x: e.x + 20, y: e.y + 20 }));
    slide().els.push(...copies);
    sel = copies.map((e) => e.id);
    renderStage(); syncProps(); commit();
  }
  function copySel() {
    if (!sel.length) return;
    clip = selEls().map((e) => ({ ...e }));
    clipMarker = 'sliders:' + uid();
    navigator.clipboard?.writeText(clipMarker).catch(() => {});
  }
  function pasteClip() {
    const copies = clip.map((e) => ({ ...e, id: uid(), x: e.x + 20, y: e.y + 20 }));
    clip = clip.map((e) => ({ ...e, x: e.x + 20, y: e.y + 20 }));
    slide().els.push(...copies);
    sel = copies.map((e) => e.id);
    renderStage(); syncProps(); commit();
  }
  function reorder(how) {
    const els = slide().els, set = new Set(sel);
    const picked = els.filter((e) => set.has(e.id)), rest = els.filter((e) => !set.has(e.id));
    if (how === 'front') slide().els = [...rest, ...picked];
    else if (how === 'bottom') slide().els = [...picked, ...rest];
    else {
      const out = [...els];
      if (how === 'fwd') for (let i = out.length - 2; i >= 0; i--) { if (set.has(out[i].id) && !set.has(out[i + 1].id)) [out[i], out[i + 1]] = [out[i + 1], out[i]]; }
      else for (let i = 1; i < out.length; i++) { if (set.has(out[i].id) && !set.has(out[i - 1].id)) [out[i], out[i - 1]] = [out[i - 1], out[i]]; }
      slide().els = out;
    }
    renderStage(); commit();
  }
  function alignSel(how) {
    for (const e of selEls()) {
      if (how === 'l') e.x = 0;
      if (how === 'ch') e.x = Math.round((W - e.w) / 2);
      if (how === 'r') e.x = W - e.w;
      if (how === 't') e.y = 0;
      if (how === 'cv') e.y = Math.round((H - e.h) / 2);
      if (how === 'b') e.y = H - e.h;
    }
    renderStage(); syncGeo(); commit();
  }

  // ---------- properties panel ----------
  const FIELDS = [['p-fs', 'fs', Number], ['p-color', 'color'], ['p-ff', 'ff'], ['p-fill', 'fill'], ['p-stroke', 'stroke'],
    ['p-sw', 'sw', Number], ['p-op', 'op', Number], ['p-x', 'x', Number], ['p-y', 'y', Number], ['p-w', 'w', Number], ['p-h', 'h', Number], ['p-rot', 'rot', Number]];

  function setProp(k, v) {
    if (typeof v === 'number' && !Number.isFinite(v)) return;
    if (k === 'w' || k === 'h') v = Math.max(1, v);
    if (k === 'fs') v = clamp(v, 6, 400);
    if (k === 'sw') v = clamp(v, 0, 50);
    for (const e of selEls()) {
      e[k] = v;
      if (k === 'sw' && v > 0 && !e.stroke) e.stroke = th().text;
      if (k === 'fill') e.fill = v;
      refreshEl(e);
    }
    drawSel();
  }
  function applyLive(k, v) { setProp(k, v); }

  function syncGeo() {
    const e = selEls()[0];
    if (!e || sel.length !== 1) return;
    for (const k of ['x', 'y', 'w', 'h', 'rot']) { const i = $('#p-' + k); if (document.activeElement !== i) i.value = Math.round(e[k]); }
  }

  function syncProps() {
    const els = selEls(), e = els[0];
    $('#p-bg').value = slide().bg;
    $('#p-theme').value = doc.theme;
    const show = (id, on) => $('#' + id).classList.toggle('hidden', !on);
    show('g-text', els.some((x) => TEXTY.includes(x.type)));
    show('g-shape', els.some((x) => x.type !== 'image'));
    show('g-geo', els.length === 1);
    show('g-arrange', els.length > 0);
    if (!e) return;
    const set = (id, v) => { const i = $('#' + id); if (document.activeElement !== i) i.value = v; };
    set('p-ff', e.ff); set('p-fs', e.fs); set('p-color', e.color);
    set('p-fill', e.fill || '#ffffff'); $('#p-nofill').checked = !e.fill;
    set('p-stroke', e.stroke || th().text); set('p-sw', e.sw); set('p-op', e.op);
    $('#p-b').classList.toggle('active', e.b); $('#p-i').classList.toggle('active', e.i); $('#p-u').classList.toggle('active', e.u);
    $$('[data-al]').forEach((b) => b.classList.toggle('active', b.dataset.al === e.al));
    $$('[data-va]').forEach((b) => b.classList.toggle('active', b.dataset.va === e.va));
    syncGeo();
  }

  function initProps() {
    $('#p-ff').replaceChildren(...FONTS.map((f) => new Option(f, f)));
    $('#p-theme').replaceChildren(...Object.keys(THEMES).map((t) => new Option(t, t)));
    for (const [id, key, parse = (v) => v] of FIELDS) {
      const el = $('#' + id);
      el.addEventListener('input', () => {
        if (el.value === '' && el.type === 'number') return;
        if (key === 'fill') $('#p-nofill').checked = false;
        applyLive(key, parse(el.value));
        if (['x', 'y', 'w', 'h', 'rot'].includes(key)) drawSel();
      });
      el.addEventListener('change', () => { commit(); syncProps(); });
    }
    $('#p-nofill').addEventListener('change', (ev) => {
      setProp('fill', ev.target.checked ? null : $('#p-fill').value);
      commit();
    });
    const toggle = (key) => { const on = !(selEls()[0] || {})[key]; setProp(key, on); commit(); syncProps(); };
    $('#p-b').onclick = () => toggle('b'); $('#p-i').onclick = () => toggle('i'); $('#p-u').onclick = () => toggle('u');
    $$('[data-al]').forEach((b) => (b.onclick = () => { setProp('al', b.dataset.al); commit(); syncProps(); }));
    $$('[data-va]').forEach((b) => (b.onclick = () => { setProp('va', b.dataset.va); commit(); syncProps(); }));
    $$('[data-z]').forEach((b) => (b.onclick = () => reorder(b.dataset.z)));
    $$('[data-aln]').forEach((b) => (b.onclick = () => alignSel(b.dataset.aln)));
    $('#p-dup').onclick = duplicateSel;
    $('#p-del').onclick = removeSel;

    $('#p-bg').addEventListener('input', (ev) => { slide().bg = ev.target.value; stage.style.background = slide().bg; });
    $('#p-bg').addEventListener('change', commit);
    $('#p-theme').addEventListener('change', (ev) => { doc.theme = ev.target.value; commit(); });
    $('#btn-apply-theme').onclick = applyTheme;
    $('#notes').addEventListener('input', (ev) => { slide().notes = ev.target.value; });
    $('#notes').addEventListener('change', commit);
  }

  function applyTheme() {
    const t = th();
    const texts = new Set(Object.values(THEMES).map((x) => x.text)), accents = new Set(Object.values(THEMES).map((x) => x.accent));
    for (const s of doc.slides) {
      s.bg = t.bg;
      for (const e of s.els) {
        if (texts.has(e.color) && e.type === 'text') e.color = t.text;
        if (e.fill && accents.has(e.fill)) e.fill = t.accent;
        if (e.stroke && texts.has(e.stroke)) e.stroke = t.text;
      }
    }
    renderAll(); commit();
  }

  // ---------- files ----------
  const fileName = (ext) => (doc.title.replace(/[^\w\- ]+/g, '').trim() || 'presentation') + ext;
  function download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  const saveFile = () => download(new Blob([serialize()], { type: 'application/json' }), fileName('.sliders.json'));
  function exportPptx() {
    try {
      const bytes = Pptx.buildPptx({ title: doc.title, slides: doc.slides }, usedAssets());
      download(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' }), fileName('.pptx'));
    } catch (err) { toast('PPTX export failed: ' + err.message); }
  }
  function exportPdf() {
    if (editing) stopEdit();
    const root = $('#print-root');
    root.replaceChildren(...doc.slides.map(slideNode));
    window.addEventListener('afterprint', () => root.replaceChildren(), { once: true });
    toast('Choose "Save as PDF" as the destination in the print dialog.');
    setTimeout(() => window.print(), 300);
  }
  async function openFile(file) {
    try {
      const n = normalize(JSON.parse(await file.text()));
      doc = n.doc; assets = n.assets; cur = 0; sel = []; hist = []; hi = -1;
      $('#title').value = doc.title;
      renderAll(); commit();
    } catch (err) { toast('Could not open file: ' + err.message); }
  }

  // ---------- present ----------
  const pres = $('#present');
  let pi = 0, blanked = false;
  function drawPresent() {
    const ps = $('#present-slide');
    ps.replaceChildren(blanked ? document.createElement('div') : slideNode(doc.slides[pi]));
    const k = Math.min(innerWidth / W, innerHeight / H);
    ps.style.transform = `scale(${k})`;
    ps.style.left = (innerWidth - W * k) / 2 + 'px';
    ps.style.top = (innerHeight - H * k) / 2 + 'px';
    $('#present-count').textContent = `${pi + 1} / ${doc.slides.length}`;
  }
  function startPresent(from) {
    if (editing) stopEdit();
    pi = from; blanked = false;
    pres.classList.remove('hidden');
    drawPresent();
    pres.focus();
    pres.requestFullscreen?.().catch(() => {});
  }
  function endPresent() {
    if (pres.classList.contains('hidden')) return;
    pres.classList.add('hidden');
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    gotoSlide(pi);
  }
  const step = (d) => { pi = clamp(pi + d, 0, doc.slides.length - 1); blanked = false; drawPresent(); };
  pres.addEventListener('click', (ev) => step(ev.clientX < innerWidth / 3 ? -1 : 1));
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) endPresent(); });
  window.addEventListener('resize', () => { if (!pres.classList.contains('hidden')) drawPresent(); });

  // ---------- keyboard ----------
  const typing = () => { const a = document.activeElement; return !!a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)); };

  document.addEventListener('keydown', (ev) => {
    const mod = ev.ctrlKey || ev.metaKey, k = ev.key.toLowerCase();
    if (!pres.classList.contains('hidden')) {
      if (['arrowright', 'arrowdown', 'pagedown', ' ', 'enter', 'n'].includes(k)) step(1);
      else if (['arrowleft', 'arrowup', 'pageup', 'backspace', 'p'].includes(k)) step(-1);
      else if (k === 'home') { pi = 0; drawPresent(); }
      else if (k === 'end') { pi = doc.slides.length - 1; drawPresent(); }
      else if (k === 'b' || k === '.') { blanked = !blanked; drawPresent(); }
      else if (k === 'escape') endPresent();
      else return;
      ev.preventDefault();
      return;
    }
    if (mod && k === 's') { ev.preventDefault(); saveFile(); return; }
    if (mod && k === 'o') { ev.preventDefault(); $('#file-open').click(); return; }
    if (k === 'f5' || (mod && ev.shiftKey && k === 'enter')) { ev.preventDefault(); startPresent(k === 'f5' && !ev.shiftKey ? cur : 0); return; }
    if (editing) { if (k === 'escape') document.activeElement.blur(); return; }
    if (typing()) return;
    if (mod && k === 'z') { ev.preventDefault(); ev.shiftKey ? redo() : undo(); }
    else if (mod && k === 'y') { ev.preventDefault(); redo(); }
    else if (mod && k === 'a') { ev.preventDefault(); select(slide().els.map((e) => e.id)); }
    else if (mod && k === 'c') copySel();
    else if (mod && k === 'x') { copySel(); removeSel(); }
    else if (mod && k === 'd') { ev.preventDefault(); sel.length ? duplicateSel() : dupSlide(); }
    else if (mod && ['b', 'i', 'u'].includes(k) && sel.length) { ev.preventDefault(); $('#p-' + k).click(); }
    else if (k === 'delete' || k === 'backspace') {
      ev.preventDefault();
      if (sel.length) removeSel(); else if (slidesFocus) delSlide();
    } else if (k === 'enter' && sel.length === 1) { ev.preventDefault(); startEdit(sel[0]); }
    else if (k === 'escape') select([]);
    else if (k.startsWith('arrow')) {
      ev.preventDefault();
      const d = ev.shiftKey ? 10 : 1;
      if (sel.length) {
        for (const e of selEls()) {
          if (k === 'arrowleft') e.x -= d; if (k === 'arrowright') e.x += d;
          if (k === 'arrowup') e.y -= d; if (k === 'arrowdown') e.y += d;
        }
        selEls().forEach(refreshEl); drawSel(); syncGeo();
        clearTimeout(nudgeTimer); nudgeTimer = setTimeout(commit, 300);
      } else gotoSlide(cur + (k === 'arrowleft' || k === 'arrowup' ? -1 : 1));
    } else if (k === 'pagedown') gotoSlide(cur + 1);
    else if (k === 'pageup') gotoSlide(cur - 1);
  });
  let nudgeTimer = 0;

  document.addEventListener('pointerdown', (ev) => { slidesFocus = !!ev.target.closest('#slides-panel'); }, true);

  document.addEventListener('paste', async (ev) => {
    if (editing || typing()) return;
    const cd = ev.clipboardData;
    const text = cd.getData('text/plain');
    const img = [...cd.files].find((f) => f.type.startsWith('image/'));
    ev.preventDefault();
    if (clip.length && text === clipMarker) pasteClip();
    else if (img) await addImage(img);
    else if (text.trim()) {
      const e = mk('text', { w: 360, h: 80, text: text.slice(0, 5000) });
      e.x = Math.round((W - e.w) / 2); e.y = Math.round((H - e.h) / 2);
      slide().els.push(e);
      sel = [e.id];
      renderStage(); syncProps(); commit();
    }
  });

  wrap.addEventListener('dragover', (ev) => { if ([...ev.dataTransfer.types].includes('Files')) ev.preventDefault(); });
  wrap.addEventListener('drop', async (ev) => {
    const f = [...ev.dataTransfer.files].find((x) => x.type.startsWith('image/'));
    if (!f) return;
    ev.preventDefault();
    await addImage(f);
  });

  // ---------- chrome ----------
  let toastTimer = 0;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.add('hidden'), 3500);
  }

  function init() {
    let loaded = false;
    try {
      const raw = localStorage.getItem(STORE);
      if (raw) { const n = normalize(JSON.parse(raw)); doc = n.doc; assets = n.assets; cur = 0; sel = []; loaded = true; }
    } catch { /* corrupt autosave: start fresh */ }
    if (!loaded) newDoc();
    initProps();
    $('#title').value = doc.title;
    $('#title').addEventListener('input', (ev) => { doc.title = ev.target.value; autosave(); });
    $('#title').addEventListener('change', commit);
    $$('[data-add]').forEach((b) => (b.onclick = () => addEl(b.dataset.add)));
    $('#btn-image').onclick = () => $('#file-image').click();
    $('#file-image').onchange = (ev) => { const f = ev.target.files[0]; ev.target.value = ''; if (f) addImage(f); };
    $('#btn-undo').onclick = undo;
    $('#btn-redo').onclick = redo;
    $('#btn-add-slide').onclick = () => addSlide($('#layout-select').value);
    $('#btn-new').onclick = () => {
      if (hist.length > 1 && !confirm('Start a new presentation? The current one is only kept if you saved it to a file.')) return;
      newDoc(); $('#title').value = doc.title; renderAll(); commit();
    };
    $('#btn-open').onclick = () => $('#file-open').click();
    $('#file-open').onchange = (ev) => { const f = ev.target.files[0]; ev.target.value = ''; if (f) openFile(f); };
    $('#btn-save').onclick = saveFile;
    $('#btn-pptx').onclick = exportPptx;
    $('#btn-pdf').onclick = exportPdf;
    $('#btn-present').onclick = () => startPresent(cur);
    new ResizeObserver(fit).observe(wrap);
    renderAll();
    fit();
    commit();
  }

  init();
})();
