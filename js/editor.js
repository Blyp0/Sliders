// Editor core: state, history, selection, gestures (move/resize/rotate/marquee/draw), snapping, element + slide operations.
(function (S) {
  const { $, $$, h, uid, clamp, clone, bus, toast } = S;
  const { W, H } = S.model;
  const ed = (S.ed = {
    doc: null, assets: {}, cur: 0, slideSel: new Set([0]), sel: [], scale: 1, zoom: 'fit', tool: null,
    snap: true, grid: false, editing: null, clip: null, hist: [], hi: -1, histBytes: 0,
  });
  let stage, wrap, scaler, list, overlay, gesture = null;

  ed.slide = () => ed.doc.slides[ed.cur];
  ed.find = (id) => ed.slide().els.find((e) => e.id === id);
  ed.selEls = () => ed.sel.map(ed.find).filter(Boolean);
  ed.nodeOf = (id) => stage.querySelector(`.slide > .el[data-id="${id}"]`);
  ed.theme = () => S.model.themeOf(ed.doc);
  const mk = (type, o) => S.model.mk(ed.doc, type, o);

  // ---------- history ----------
  ed.commit = function () {
    const s = JSON.stringify(ed.doc);
    if (s !== ed.hist[ed.hi]) {
      ed.hist = ed.hist.slice(0, ed.hi + 1);
      ed.hist.push(s);
      ed.hi = ed.hist.length - 1;
      let total = ed.hist.reduce((a, x) => a + x.length, 0);
      while ((ed.hist.length > 150 || total > 80e6) && ed.hist.length > 2) { total -= ed.hist.shift().length; ed.hi--; }
      bus.emit('changed');
    }
    ed.refreshThumb(ed.cur);
    bus.emit('history');
  };
  ed.restore = (s) => {
    ed.doc = JSON.parse(s);
    ed.cur = clamp(ed.cur, 0, ed.doc.slides.length - 1);
    ed.slideSel = new Set([...ed.slideSel].filter((i) => i < ed.doc.slides.length));
    if (!ed.slideSel.size) ed.slideSel.add(ed.cur);
    ed.sel = ed.sel.filter((id) => ed.find(id));
    ed.editing = null;
    ed.renderAll();
    bus.emit('changed');
  };
  ed.canUndo = () => ed.hi > 0;
  ed.canRedo = () => ed.hi < ed.hist.length - 1;
  ed.undo = () => { S.rich.finish(); if (ed.hi > 0) { ed.hi--; ed.restore(ed.hist[ed.hi]); } };
  ed.redo = () => { S.rich.finish(); if (ed.hi < ed.hist.length - 1) { ed.hi++; ed.restore(ed.hist[ed.hi]); } };
  ed.reset = (doc, assets) => {
    ed.doc = doc; ed.assets = assets; ed.cur = 0; ed.slideSel = new Set([0]); ed.sel = []; ed.hist = []; ed.hi = -1; ed.editing = null;
    ed.renderAll();
    ed.commit();
  };

  // ---------- geometry ----------
  const rad = (d) => (d * Math.PI) / 180;
  function bbox(e) {
    const c = Math.cos(rad(e.rot)), s = Math.sin(rad(e.rot)), cx = e.x + e.w / 2, cy = e.y + e.h / 2;
    const xs = [], ys = [];
    for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const px = (dx * e.w) / 2, py = (dy * e.h) / 2;
      xs.push(cx + px * c - py * s); ys.push(cy + px * s + py * c);
    }
    const l = Math.min(...xs), r = Math.max(...xs), t = Math.min(...ys), b = Math.max(...ys);
    return { l, r, t, b, cx: (l + r) / 2, cy: (t + b) / 2, w: r - l, h: b - t };
  }
  const unionBox = (els) => {
    const bs = els.map(bbox), l = Math.min(...bs.map((b) => b.l)), r = Math.max(...bs.map((b) => b.r)), t = Math.min(...bs.map((b) => b.t)), b = Math.max(...bs.map((b) => b.b));
    return { l, r, t, b, cx: (l + r) / 2, cy: (t + b) / 2, w: r - l, h: b - t };
  };
  ed.bbox = bbox; ed.unionBox = unionBox;

  // ---------- rendering ----------
  ed.renderStage = function () {
    const s = ed.slide();
    const node = S.render.slide(ed.doc, s, ed.assets, { index: ed.cur });
    overlay = h('div', { class: 'overlay' });
    stage.replaceChildren(node, overlay);
    ed.postFit(s.els);
    ed.drawSel();
    bus.emit('drawn');
  };
  ed.refreshEl = function (e) {
    const old = ed.nodeOf(e.id);
    if (!old) return;
    const n = S.render.el(e, ed.doc, ed.assets);
    old.replaceWith(n);
    ed.postFit([e]);
  };
  // Elements whose size depends on content: auto-height text and tables.
  ed.postFit = function (els) {
    for (const e of els) {
      const n = ed.nodeOf(e.id);
      if (!n) continue;
      if (e.type === 'table') {
        const t = n.firstChild;
        const rows = [...t.rows];
        rows.forEach((tr, i) => { const hh = Math.round(tr.offsetHeight); if (e.rows[i] && hh > e.rows[i].h) e.rows[i].h = hh; });
        e.h = e.rows.reduce((a, r) => a + r.h, 0);
        n.style.height = e.h + 'px';
      } else if (e.autoh && (e.type === 'text')) {
        const t = n.querySelector('.txt');
        if (t && !ed.editing) { const nh = Math.max(16, Math.round(t.offsetHeight)); if (nh !== e.h) { e.h = nh; n.style.height = nh + 'px'; const sv = n.querySelector('.shape-svg'); if (sv) { sv.setAttribute('height', nh); sv.setAttribute('viewBox', `0 0 ${e.w} ${nh}`); } } }
      }
    }
  };

  ed.refreshThumb = function (i) {
    const row = list.children[i];
    if (!row || !ed.doc.slides[i]) return ed.renderSlideList();
    $('.thumb', row).replaceChildren(S.render.slide(ed.doc, ed.doc.slides[i], ed.assets, { index: i }));
  };
  ed.renderSlideList = function () {
    list.replaceChildren();
    ed.doc.slides.forEach((s, i) => {
      const t = h('div', { class: 'thumb' + (ed.slideSel.has(i) ? ' sel' : '') + (i === ed.cur ? ' cur' : '') + (s.hidden ? ' hidden-slide' : ''), role: 'option', 'aria-label': 'Slide ' + (i + 1) });
      t.append(S.render.slide(ed.doc, s, ed.assets, { index: i }));
      list.append(h('div', { class: 'thumb-row', draggable: true, 'data-i': i }, h('div', { class: 'thumb-num' }, i + 1), t, s.trans.k !== 'none' ? h('div', { class: 'thumb-flag', title: 'Transition: ' + s.trans.k }, '\u25B6') : null));
    });
    $('.thumb.cur', list)?.scrollIntoView({ block: 'nearest' });
    $('#slide-count') && ($('#slide-count').textContent = ed.doc.slides.length + ' slides');
  };
  ed.renderAll = function () {
    ed.renderSlideList();
    ed.renderStage();
    $('#notes').value = ed.slide().notes;
    bus.emit('sel');
    bus.emit('history');
  };

  ed.isBusy = () => !!gesture || !!ed.editing || !!(S.cells && S.cells.active);
  ed.stageEl = () => stage;
  ed.toSlide = (ev) => toSlide(ev);

  ed.fit = function () {
    const r = wrap.getBoundingClientRect();
    ed.scale = ed.zoom === 'fit' ? Math.max(0.1, Math.min((r.width - 56) / W, (r.height - 56) / H)) : ed.zoom;
    scaler.style.width = W * ed.scale + 'px';
    scaler.style.height = H * ed.scale + 'px';
    stage.style.transform = `scale(${ed.scale})`;
    $('#zoom-label') && ($('#zoom-label').textContent = Math.round(ed.scale * 100) + '%');
    ed.drawSel();
  };
  ed.setZoom = (z) => { ed.zoom = z; ed.fit(); };

  // ---------- selection overlay ----------
  const HANDLES = { nw: [0, 0], n: [50, 0], ne: [100, 0], e: [100, 50], se: [100, 100], s: [50, 100], sw: [0, 100], w: [0, 50] };
  ed.drawSel = function () {
    if (!overlay || !overlay.isConnected) overlay = $('.overlay', stage);
    if (!overlay) return;
    overlay.replaceChildren();
    stage.style.setProperty('--inv', 1 / ed.scale);
    $$('.el.sel', stage).forEach((n) => n.classList.remove('sel'));
    ed.sel.forEach((id) => ed.nodeOf(id)?.classList.add('sel'));
    if (ed.grid) stage.classList.add('grid'); else stage.classList.remove('grid');
    if (ed.editing) return;
    const els = ed.selEls();
    if (!els.length) return;
    const addHandles = (box, hs, rot) => {
      for (const k of hs) {
        const [px, py] = HANDLES[k];
        box.append(h('div', { class: 'handle', 'data-h': k, style: { left: px + '%', top: py + '%' } }));
      }
      if (rot) box.append(h('div', { class: 'rot-stem' }), h('div', { class: 'handle', 'data-h': 'rot' }));
    };
    for (const e of els) {
      const box = h('div', { class: 'sel-box' + (ed.cropping === e.id ? ' cropping' : '') + (els.length > 1 ? ' multi' : '') + (e.lock ? ' locked' : ''), style: { left: e.x + 'px', top: e.y + 'px', width: e.w + 'px', height: Math.max(e.h, 0) + 'px', transform: e.rot ? `rotate(${e.rot}deg)` : '' } });
      if (els.length === 1 && !e.lock) {
        const hs = e.type === 'line' ? ['e', 'w'] : e.type === 'table' ? ['e', 'w'] : Object.keys(HANDLES);
        addHandles(box, hs, true);
      }
      overlay.append(box);
    }
    if (els.length > 1 && !els.some((e) => e.lock)) {
      const b = unionBox(els);
      const box = h('div', { class: 'sel-box union', style: { left: b.l + 'px', top: b.t + 'px', width: b.w + 'px', height: b.h + 'px' } });
      addHandles(box, ['nw', 'ne', 'se', 'sw'], false);
      overlay.append(box);
    }
  };

  ed.select = function (ids, additive) {
    if (ed.cropping && !(ids.length === 1 && ids[0] === ed.cropping)) ed.cropping = null;
    if (ed.editing && !ids.includes(ed.editing)) S.rich.finish();
    ed.sel = additive ? [...new Set([...ed.sel, ...ids])] : ids;
    ed.drawSel();
    bus.emit('sel');
  };

  // ---------- pointer gestures ----------
  const toSlide = (ev) => { const r = stage.getBoundingClientRect(); return { x: (ev.clientX - r.left) / ed.scale, y: (ev.clientY - r.top) / ed.scale }; };

  function candidates(ignore) {
    const xs = [0, W / 2, W], ys = [0, H / 2, H];
    for (const e of ed.slide().els) {
      if (ignore.includes(e.id)) continue;
      const b = bbox(e);
      xs.push(b.l, b.cx, b.r); ys.push(b.t, b.cy, b.b);
    }
    return { xs, ys };
  }
  function snapAxis(mine, cands, th) {
    let best = null;
    for (const m of mine) for (const c of cands) { const d = c - m; if (Math.abs(d) <= th && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, at: c }; }
    return best;
  }
  function guide(kind, at) {
    overlay.append(h('div', { class: 'guide ' + kind, style: kind === 'v' ? { left: at + 'px' } : { top: at + 'px' } }));
  }

  // Table column/row borders: grab within 5px of a cell edge on the selected table.
  function tableEdge(ev) {
    const td = ev.target.closest && ev.target.closest('.slide > .t-table td');
    if (!td) return null;
    const id = td.closest('.el').dataset.id;
    if (ed.editing || S.cells.active) return null;
    const r = td.getBoundingClientRect(), tol = 5;
    if (r.right - ev.clientX <= tol) return { id, axis: 'c', i: +td.dataset.c };
    if (ev.clientX - r.left <= tol && +td.dataset.c > 0) return { id, axis: 'c', i: +td.dataset.c - 1 };
    if (r.bottom - ev.clientY <= tol) return { id, axis: 'r', i: +td.dataset.r };
    return null;
  }

  function startDraw(p, tool) {
    const type = tool.type, isLine = type === 'line' || type === 'arrow';
    const e = mk(type === 'text' ? 'text' : isLine ? 'line' : 'shape', { x: p.x, y: p.y, w: 1, h: isLine ? 0 : 1 });
    if (tool.shape) e.shape = tool.shape;
    if (type === 'arrow') { e.at = 'arrow'; }
    if (type === 'text') { e.paras = [S.model.mkPara('')]; }
    ed.slide().els.push(e);
    ed.sel = [e.id];
    gesture = { kind: 'draw', p0: p, e, tool, dragged: false, isLine };
    ed.renderStage();
  }

  function bindStage() {
    wrap.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0 && ev.button !== 2) return;
      if (ev.button === 2) return;
      if (ed.editing) {
        if (ev.target.closest('.el.editing')) return;
        S.rich.finish();
      }
      if (S.cells.active && !ev.target.closest('.cell-editing')) S.cells.finish();
      if (document.activeElement && document.activeElement !== document.body && !ev.target.closest('input,select,textarea')) document.activeElement.blur();
      const p = toSlide(ev);
      if (ed.tool) { startDraw(p, ed.tool); ev.preventDefault(); return; }
      const handle = ev.target.closest('.handle');
      const node = ev.target.closest('.slide > .el');
      const edge = !handle && tableEdge(ev);
      if (edge) {
        const e = ed.find(edge.id);
        if (!ed.sel.includes(e.id)) ed.select([e.id]);
        gesture = { kind: 'tbl', e, axis: edge.axis, i: edge.i, p0: p, cols: [...e.cols], rows: e.rows.map((r) => r.h) };
        ev.preventDefault(); return;
      }
      if (handle) {
        const els = ed.selEls();
        const union = handle.closest('.union');
        if (union) gesture = { kind: 'scale', h: handle.dataset.h, p0: p, box: unionBox(els), o: els.map((e) => ({ e, x: e.x, y: e.y, w: e.w, h: e.h, cols: e.cols && [...e.cols] })) };
        else {
          const e = els[0];
          gesture = { kind: handle.dataset.h === 'rot' ? 'rotate' : 'resize', h: handle.dataset.h, p0: p, e, o: clone({ x: e.x, y: e.y, w: e.w, h: e.h, rot: e.rot, cols: e.cols, rows: e.rows, type: e.type, crop: e.crop }) };
        }
      } else if (node) {
        const id = node.dataset.id;
        if (ev.shiftKey) ed.select(ed.sel.includes(id) ? ed.sel.filter((s) => s !== id) : [...ed.sel, id]);
        else if (!ed.sel.includes(id)) ed.select([id]);
        if (!ed.sel.length) return;
        if (ev.altKey && !ed.selEls().some((e) => e.lock)) ed.duplicateSel(0);
        const els = ed.selEls();
        if (els.some((e) => e.lock)) { ev.preventDefault(); return; }
        gesture = { kind: 'move', p0: p, o: new Map(els.map((e) => [e.id, { x: e.x, y: e.y }])), box: unionBox(els), moved: false, ids: els.map((e) => e.id), cands: null };
      } else {
        if (!ev.shiftKey) ed.select([]);
        gesture = { kind: 'marquee', p0: p, base: ev.shiftKey ? [...ed.sel] : [] };
      }
      ev.preventDefault();
    });

    window.addEventListener('pointermove', (ev) => {
      if (!gesture) return;
      const p = toSlide(ev);
      let dx = p.x - gesture.p0.x, dy = p.y - gesture.p0.y;
      const g = gesture;
      const guides = [];
      const th = 6 / ed.scale, snapOn = ed.snap && !ev.altKey;
      if (g.kind === 'move') {
        if (!g.moved && Math.hypot(dx, dy) * ed.scale < 3) return;
        g.moved = true;
        if (ev.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
        const b = g.box;
        if (snapOn) {
          g.cands = g.cands || candidates(g.ids);
          const sx = snapAxis([b.l + dx, b.cx + dx, b.r + dx], g.cands.xs, th), sy = snapAxis([b.t + dy, b.cy + dy, b.b + dy], g.cands.ys, th);
          if (sx) { dx += sx.d; guides.push(['v', sx.at]); }
          if (sy) { dy += sy.d; guides.push(['h', sy.at]); }
        } else if (ed.grid) { dx = Math.round((b.l + dx) / 10) * 10 - b.l; dy = Math.round((b.t + dy) / 10) * 10 - b.t; }
        for (const e of ed.selEls()) { const o = g.o.get(e.id); e.x = Math.round(o.x + dx); e.y = Math.round(o.y + dy); }
        ed.selEls().forEach(moveNode);
      } else if (g.kind === 'tbl') {
        const e = g.e, k = 1;
        if (g.axis === 'c') {
          const d = clamp(dx, 20 - g.cols[g.i], g.cols[g.i + 1] != null ? g.cols[g.i + 1] - 20 : 1e4);
          e.cols[g.i] = Math.round(g.cols[g.i] + d);
          if (g.cols[g.i + 1] != null) e.cols[g.i + 1] = Math.round(g.cols[g.i + 1] - d);
          e.w = e.cols.reduce((a, b) => a + b, 0);
        } else { e.rows[g.i].h = Math.max(16, Math.round(g.rows[g.i] + dy)); e.h = e.rows.reduce((a, r) => a + r.h, 0); }
        ed.refreshEl(e);
      } else if (g.kind === 'rotate') {
        const e = g.e, cx = e.x + e.w / 2, cy = e.y + e.h / 2;
        let a = (Math.atan2(p.y - cy, p.x - cx) * 180) / Math.PI + 90;
        if (ev.shiftKey) a = Math.round(a / 15) * 15;
        e.rot = Math.round(((a % 360) + 360) % 360);
        moveNode(e);
      } else if (g.kind === 'resize') {
        resizeBy(g, dx, dy, ev.shiftKey, snapOn, th, guides);
        ed.refreshEl(g.e);
      } else if (g.kind === 'scale') {
        scaleSel(g, dx, dy);
        ed.selEls().forEach((e) => ed.refreshEl(e));
      } else if (g.kind === 'draw') {
        if (Math.hypot(dx, dy) * ed.scale > 4) g.dragged = true;
        if (!g.dragged) return;
        const e = g.e;
        let w = Math.abs(dx), hh = Math.abs(dy);
        if (ev.shiftKey && !g.isLine) { const m = Math.max(w, hh); w = hh = m; }
        if (g.isLine) {
          const len = Math.hypot(dx, dy), ang = (Math.atan2(dy, dx) * 180) / Math.PI;
          e.w = Math.max(1, Math.round(len)); e.h = 0; e.rot = Math.round(ev.shiftKey ? Math.round(ang / 15) * 15 : ang);
          const a = ev.shiftKey ? rad(e.rot) : Math.atan2(dy, dx);
          e.x = Math.round(g.p0.x + (Math.cos(a) * e.w) / 2 - e.w / 2); e.y = Math.round(g.p0.y + (Math.sin(a) * e.w) / 2);
        } else {
          e.w = Math.max(1, Math.round(w)); e.h = Math.max(1, Math.round(hh));
          e.x = Math.round(dx < 0 ? g.p0.x - e.w : g.p0.x); e.y = Math.round(dy < 0 ? g.p0.y - e.h : g.p0.y);
        }
        e.autoh = e.type === 'text' ? false : e.autoh;
        ed.refreshEl(e);
      } else if (g.kind === 'marquee') {
        const x0 = Math.min(g.p0.x, p.x), y0 = Math.min(g.p0.y, p.y), x1 = Math.max(g.p0.x, p.x), y1 = Math.max(g.p0.y, p.y);
        let m = overlay.querySelector('.marquee');
        if (!m) overlay.append((m = h('div', { class: 'marquee' })));
        Object.assign(m.style, { left: x0 + 'px', top: y0 + 'px', width: x1 - x0 + 'px', height: y1 - y0 + 'px' });
        const hit = ed.slide().els.filter((e) => { const b = bbox(e); return b.l < x1 && b.r > x0 && b.t < y1 && b.b > y0; }).map((e) => e.id);
        const ids = [...new Set([...g.base, ...hit])];
        if (ids.join() !== ed.sel.join()) { ed.sel = ids; $$('.el.sel', stage).forEach((n) => n.classList.remove('sel')); ids.forEach((id) => ed.nodeOf(id)?.classList.add('sel')); bus.emit('sel'); }
        return;
      }
      ed.drawSel();
      guides.forEach(([k, a]) => guide(k, a));
      bus.emit('geo');
    });

    window.addEventListener('pointerup', () => {
      if (!gesture) return;
      const g = gesture;
      gesture = null;
      if (g.kind === 'marquee') { ed.drawSel(); bus.emit('sel'); return; }
      if (g.kind === 'draw') {
        const e = g.e;
        if (!g.dragged) {
          if (g.isLine) Object.assign(e, { w: 300, h: 0 });
          else if (g.tool.type === 'text') Object.assign(e, { w: 360, h: 60 });
          else Object.assign(e, { w: 200, h: 140 });
          e.x = Math.round(g.p0.x - (e.type === 'line' ? 150 : e.w / 2)); e.y = Math.round(g.p0.y - (e.type === 'line' ? 0 : e.h / 2));
        }
        if (e.type === 'text') e.autoh = true;
        ed.tool = null; wrap.classList.remove('drawing'); bus.emit('tool');
        ed.renderStage(); ed.commit(); bus.emit('sel');
        if (e.type === 'text') S.rich.start(e.id);
        return;
      }
      if (g.kind === 'move' && !g.moved) return;
      if (g.kind === 'tbl') { ed.renderStage(); ed.commit(); return; }
      if (g.kind === 'resize' && g.e.type === 'group') bakeGroup(g.e);
      if (g.kind === 'scale') g.o.forEach((o) => o.e.type === 'group' && bakeGroup(o.e));
      ed.renderStage(); ed.commit(); bus.emit('geo');
    });
  }

  function moveNode(e) {
    const n = ed.nodeOf(e.id);
    if (!n) return;
    n.style.left = e.x + 'px'; n.style.top = e.y + 'px';
    n.style.transform = e.rot ? `rotate(${e.rot}deg)` : '';
  }

  function resizeBy(g, dx, dy, shift, snapOn, th, guides) {
    const o = g.o, e = g.e, a = rad(o.rot), cos = Math.cos(a), sin = Math.sin(a);
    const lx = dx * cos + dy * sin, ly = -dx * sin + dy * cos;
    const hx = g.h.includes('e') ? 1 : g.h.includes('w') ? -1 : 0, hy = g.h.includes('s') ? 1 : g.h.includes('n') ? -1 : 0;
    let w = Math.max(8, o.w + hx * lx), hh = e.type === 'line' ? 0 : Math.max(8, o.h + hy * ly);
    const cropping = ed.cropping === e.id && e.type === 'image';
    if (cropping) {
      // Crop: move the frame edge while the picture stays put.
      const fw = o.w / (1 - o.crop.l - o.crop.r), fh = o.h / (1 - o.crop.t - o.crop.b), c = { ...o.crop };
      if (hx > 0) c.r = clamp(o.crop.r - lx / fw, 0, 0.95 - c.l); else if (hx < 0) c.l = clamp(o.crop.l + lx / fw, 0, 0.95 - c.r);
      if (hy > 0) c.b = clamp(o.crop.b - ly / fh, 0, 0.95 - c.t); else if (hy < 0) c.t = clamp(o.crop.t + ly / fh, 0, 0.95 - c.b);
      w = fw * (1 - c.l - c.r); hh = fh * (1 - c.t - c.b); e.crop = c;
    }
    if (!cropping && hx && hy && (shift || e.type === 'image' || e.type === 'group')) { const k = Math.max(w / o.w, hh / o.h); w = o.w * k; hh = o.h * k; }
    if (!cropping && o.rot === 0 && snapOn && e.type !== 'line') {
      g.cands = g.cands || candidates([e.id]);
      if (hx) { const edge = hx > 0 ? o.x + w : o.x + o.w - w; const s = snapAxis([edge], g.cands.xs, th); if (s) { w += hx * s.d; guides.push(['v', s.at]); } }
      if (hy) { const edge = hy > 0 ? o.y + hh : o.y + o.h - hh; const s = snapAxis([edge], g.cands.ys, th); if (s) { hh += hy * s.d; guides.push(['h', s.at]); } }
    }
    const cdx = (hx * (w - o.w)) / 2, cdy = (hy * (hh - o.h)) / 2;
    const cx = o.x + o.w / 2 + cdx * cos - cdy * sin, cy = o.y + o.h / 2 + cdx * sin + cdy * cos;
    e.w = Math.round(w); e.h = Math.round(hh);
    e.x = Math.round(cx - e.w / 2); e.y = Math.round(cy - e.h / 2);
    if (e.type === 'text' && hy) e.autoh = false;
    if (e.type === 'table') {
      const k = e.w / o.w;
      e.cols = o.cols.map((c) => Math.max(20, Math.round(c * k)));
      e.w = e.cols.reduce((a, b) => a + b, 0);
    }
  }
  function scaleSel(g, dx, dy) {
    const b = g.box, hx = g.h.includes('e') ? 1 : -1, hy = g.h.includes('s') ? 1 : -1;
    let kx = Math.max(0.05, (b.w + hx * dx) / b.w), ky = Math.max(0.05, (b.h + hy * dy) / b.h);
    const k = Math.max(kx, ky); kx = ky = k; // keep proportions
    const ax = hx > 0 ? b.l : b.r, ay = hy > 0 ? b.t : b.b;
    for (const o of g.o) {
      const e = o.e;
      e.x = Math.round(ax + (o.x - ax) * kx); e.y = Math.round(ay + (o.y - ay) * ky);
      e.w = Math.max(2, Math.round(o.w * kx)); e.h = e.type === 'line' ? 0 : Math.max(2, Math.round(o.h * ky));
      if (e.type === 'table') { e.cols = o.cols.map((c) => Math.max(20, Math.round(c * kx))); e.w = e.cols.reduce((a, c) => a + c, 0); }
    }
  }
  // Fold a group's resize into its children so nested sizes stay meaningful.
  function bakeGroup(g) {
    const kx = g.w / g.cw, ky = g.h / g.ch;
    if (Math.abs(kx - 1) < 1e-6 && Math.abs(ky - 1) < 1e-6) return;
    const scale = (k) => {
      k.x = Math.round(k.x * kx); k.y = Math.round(k.y * ky); k.w = Math.max(1, Math.round(k.w * kx)); k.h = k.type === 'line' ? 0 : Math.max(1, Math.round(k.h * ky));
      if (k.type === 'table') { k.cols = k.cols.map((c) => Math.round(c * kx)); k.w = k.cols.reduce((a, c) => a + c, 0); }
      if (k.type === 'group') { k.cw = k.w; k.ch = k.h; }
    };
    g.kids.forEach(scale);
    g.cw = g.w; g.ch = g.h;
  }

  // ---------- element operations ----------
  ed.addEl = function (e, { edit = false } = {}) {
    S.rich.finish();
    ed.slide().els.push(e);
    ed.sel = [e.id];
    ed.renderStage(); ed.commit(); bus.emit('sel');
    if (edit) S.rich.start(e.id);
    return e;
  };
  ed.center = (e) => { e.x = Math.round((W - e.w) / 2); e.y = Math.round((H - e.h) / 2); return e; };
  ed.insertShape = (shape) => ed.addEl(ed.center(mk('shape', { shape, w: 200, h: 140 })));
  ed.insertText = () => ed.addEl(ed.center(mk('text', { w: 360, h: 60, y: 200 })), { edit: true });
  ed.insertTable = (rows = 3, cols = 3) => {
    const t = mk('table');
    t.cols = Array(cols).fill(Math.round(660 / cols));
    t.rows = Array.from({ length: rows }, (_, r) => ({ h: 44, cells: Array.from({ length: cols }, (_, c) => ({ t: r === 0 ? 'Header ' + (c + 1) : '', al: 'left', fill: null, b: null, c: null })) }));
    t.w = t.cols.reduce((a, b) => a + b, 0); t.h = 44 * rows;
    return ed.addEl(ed.center(t));
  };
  ed.insertChart = (ck = 'column') => ed.addEl(ed.center(mk('chart', { ck })));

  ed.removeSel = function () {
    if (!ed.sel.length) return;
    const set = new Set(ed.sel);
    ed.slide().els = ed.slide().els.filter((e) => !set.has(e.id));
    ed.sel = [];
    ed.renderStage(); ed.commit(); bus.emit('sel');
  };
  ed.duplicateSel = function (off = 20) {
    const copies = ed.selEls().map((e) => S.model.remapIds(Object.assign(clone(e), { x: e.x + off, y: e.y + off })));
    ed.slide().els.push(...copies);
    ed.sel = copies.map((e) => e.id);
    ed.renderStage(); if (off) ed.commit(); bus.emit('sel');
  };
  ed.mutate = function (fn, { commit = true, render = true } = {}) {
    const els = ed.selEls();
    if (!els.length) return;
    els.forEach(fn);
    if (render) els.forEach((e) => ed.refreshEl(e));
    ed.drawSel();
    if (commit) ed.commit();
    bus.emit('geo');
  };
  ed.reorder = function (how) {
    const els = ed.slide().els, set = new Set(ed.sel);
    const picked = els.filter((e) => set.has(e.id)), rest = els.filter((e) => !set.has(e.id));
    if (how === 'front') ed.slide().els = [...rest, ...picked];
    else if (how === 'bottom') ed.slide().els = [...picked, ...rest];
    else {
      const out = [...els];
      if (how === 'fwd') for (let i = out.length - 2; i >= 0; i--) { if (set.has(out[i].id) && !set.has(out[i + 1].id)) [out[i], out[i + 1]] = [out[i + 1], out[i]]; }
      else for (let i = 1; i < out.length; i++) { if (set.has(out[i].id) && !set.has(out[i - 1].id)) [out[i], out[i - 1]] = [out[i - 1], out[i]]; }
      ed.slide().els = out;
    }
    ed.renderStage(); ed.commit();
  };
  ed.align = function (how) {
    const els = ed.selEls();
    if (!els.length) return;
    const ref = els.length > 1 ? unionBox(els) : { l: 0, r: W, t: 0, b: H, cx: W / 2, cy: H / 2 };
    for (const e of els) {
      const b = bbox(e);
      let dx = 0, dy = 0;
      if (how === 'l') dx = ref.l - b.l; if (how === 'ch') dx = ref.cx - b.cx; if (how === 'r') dx = ref.r - b.r;
      if (how === 't') dy = ref.t - b.t; if (how === 'cv') dy = ref.cy - b.cy; if (how === 'b') dy = ref.b - b.b;
      e.x = Math.round(e.x + dx); e.y = Math.round(e.y + dy);
    }
    ed.renderStage(); ed.commit(); bus.emit('geo');
  };
  ed.distribute = function (axis) {
    const els = ed.selEls();
    if (els.length < 3) return toast('Select three or more objects to distribute.');
    const k = axis === 'h' ? ['l', 'w', 'x'] : ['t', 'h', 'y'];
    const items = els.map((e) => ({ e, b: bbox(e) })).sort((a, b) => a.b[k[0]] - b.b[k[0]]);
    const total = items[items.length - 1].b[k[0]] + items[items.length - 1].b[k[1]] - items[0].b[k[0]];
    const gap = (total - items.reduce((s, i) => s + i.b[k[1]], 0)) / (items.length - 1);
    let pos = items[0].b[k[0]];
    for (const it of items) { it.e[k[2]] = Math.round(it.e[k[2]] + (pos - it.b[k[0]])); pos += it.b[k[1]] + gap; }
    ed.renderStage(); ed.commit();
  };
  ed.group = function () {
    const els = ed.selEls();
    if (els.length < 2) return;
    const b = unionBox(els);
    const set = new Set(els.map((e) => e.id));
    const kids = els.map((e) => Object.assign(clone(e), { x: Math.round(e.x - b.l), y: Math.round(e.y - b.t) }));
    const g = mk('group', { x: Math.round(b.l), y: Math.round(b.t), w: Math.round(b.w), h: Math.round(b.h), kids, cw: Math.round(b.w), ch: Math.round(b.h) });
    const first = ed.slide().els.findIndex((e) => set.has(e.id));
    ed.slide().els = ed.slide().els.filter((e) => !set.has(e.id));
    ed.slide().els.splice(Math.min(first, ed.slide().els.length), 0, g);
    ed.sel = [g.id];
    ed.renderStage(); ed.commit(); bus.emit('sel');
  };
  ed.ungroup = function () {
    const groups = ed.selEls().filter((e) => e.type === 'group');
    if (!groups.length) return;
    const out = [];
    for (const g of groups) {
      bakeGroup(g);
      const a = rad(g.rot), cos = Math.cos(a), sin = Math.sin(a), gcx = g.x + g.w / 2, gcy = g.y + g.h / 2;
      for (const k of g.kids) {
        const lx = k.x + k.w / 2 - g.w / 2, ly = k.y + k.h / 2 - g.h / 2;
        const cx = gcx + lx * cos - ly * sin, cy = gcy + lx * sin + ly * cos;
        k.x = Math.round(cx - k.w / 2); k.y = Math.round(cy - k.h / 2); k.rot = ((k.rot + g.rot) % 360 + 360) % 360;
        out.push(k);
      }
    }
    const ids = new Set(groups.map((g) => g.id));
    const idx = ed.slide().els.findIndex((e) => ids.has(e.id));
    ed.slide().els = ed.slide().els.filter((e) => !ids.has(e.id));
    ed.slide().els.splice(Math.max(0, idx), 0, ...out);
    ed.sel = out.map((e) => e.id);
    ed.renderStage(); ed.commit(); bus.emit('sel');
  };
  ed.flip = (axis) => ed.mutate((e) => { if (axis === 'h') e.fx = !e.fx; else e.fy = !e.fy; });
  ed.toggleLock = () => { const on = !ed.selEls().every((e) => e.lock); ed.mutate((e) => { e.lock = on; }); };

  // ---------- clipboard ----------
  const CLIP = 'sliders-clip:';
  ed.copySel = function (cut) {
    const els = ed.selEls();
    if (!els.length) return false;
    const used = {};
    S.model.walk(els, (e) => { if (e.asset && ed.assets[e.asset]) used[e.asset] = ed.assets[e.asset]; });
    ed.clip = { els: clone(els), assets: used };
    const payload = CLIP + JSON.stringify(ed.clip);
    ed.clipText = payload.length < 4e6 ? payload : CLIP + 'local';
    navigator.clipboard?.writeText(ed.clipText).catch(() => {});
    if (cut) ed.removeSel();
    toast(cut ? 'Cut' : 'Copied', 900);
    return true;
  };
  ed.pasteClip = function (payload) {
    const clip = payload || ed.clip;
    if (!clip) return;
    const idMap = {};
    for (const [k, v] of Object.entries(clip.assets || {})) { if (/^data:image\//.test(v)) { idMap[k] = uid(); ed.assets[idMap[k]] = v; } }
    const copies = clone(clip.els).map((e) => S.model.remapIds(e));
    S.model.walk(copies, (e) => { if (e.asset) e.asset = idMap[e.asset] || e.asset; });
    const exists = copies.some((c) => ed.slide().els.some((e) => Math.abs(e.x - c.x) < 3 && Math.abs(e.y - c.y) < 3 && e.type === c.type));
    if (exists) copies.forEach((c) => { c.x += 20; c.y += 20; });
    ed.slide().els.push(...copies);
    ed.sel = copies.map((e) => e.id);
    ed.renderStage(); ed.commit(); bus.emit('sel');
  };
  ed.onPaste = async function (ev) {
    if (ed.editing || S.cells.active) return;
    const a = document.activeElement;
    if (a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) return;
    const cd = ev.clipboardData;
    const text = cd.getData('text/plain');
    const img = [...cd.files].find((f) => f.type.startsWith('image/'));
    ev.preventDefault();
    if (text.startsWith(CLIP)) {
      if (text === CLIP + 'local') return ed.pasteClip();
      try { return ed.pasteClip(JSON.parse(text.slice(CLIP.length))); } catch { return ed.pasteClip(); }
    }
    if (img) return ed.addImageFile(img);
    if (/^https?:\/\/\S+\.(png|jpe?g|gif|webp|svg)(\?\S*)?$/i.test(text.trim())) return ed.addImageUrl(text.trim());
    if (text.includes('\t') && text.includes('\n')) { // spreadsheet cells -> table
      const rows = text.replace(/\r/g, '').trim().split('\n').map((r) => r.split('\t'));
      const t = ed.insertTable(rows.length, Math.max(...rows.map((r) => r.length)));
      rows.forEach((r, i) => r.forEach((c, j) => { t.rows[i].cells[j].t = c; }));
      ed.renderStage(); ed.commit();
      return;
    }
    if (text.trim()) {
      const e = mk('text', { w: 540, h: 60, paras: S.model.fromPlain(text.slice(0, 8000)) });
      ed.addEl(ed.center(e));
    }
  };

  // ---------- images ----------
  const readUrl = (f) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });
  const loadImg = (u) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = u; });
  ed.prepareImage = async function (file) {
    let url = await readUrl(file);
    if (/^data:image\/svg\+xml/.test(url)) {
      const img = await loadImg(url);
      return { url, w: img.naturalWidth || 400, h: img.naturalHeight || 300 };
    }
    const img = await loadImg(url);
    const native = /^data:image\/(png|jpeg|gif);base64,/.test(url);
    if (!native || img.naturalWidth > 2400) {
      const k = Math.min(1, 2400 / img.naturalWidth);
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      url = c.toDataURL(file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png', 0.92);
    }
    return { url, w: img.naturalWidth, h: img.naturalHeight };
  };
  ed.addImageFile = async function (file, opts = {}) {
    try {
      const { url, w, h: hh } = await ed.prepareImage(file);
      return ed.placeImage(url, w, hh, opts);
    } catch { toast('Could not read that image.'); }
  };
  ed.placeImage = function (url, nw, nh, { replace } = {}) {
    const id = uid();
    ed.assets[id] = url;
    const target = replace && ed.selEls()[0];
    if (target && target.type === 'image') { target.asset = id; ed.renderStage(); ed.commit(); return target; }
    const k = Math.min(640 / nw, 400 / nh, 1);
    const e = mk('image', { asset: id, w: Math.round(nw * k), h: Math.round(nh * k) });
    return ed.addEl(ed.center(e));
  };
  ed.addImageUrl = async function (url) {
    try {
      const r = await fetch(url);
      const b = await r.blob();
      await ed.addImageFile(new File([b], 'image', { type: b.type }));
    } catch { toast('Could not load that image (the site may block downloads). Save it and drop the file instead.'); }
  };

  // ---------- slide operations ----------
  ed.gotoSlide = function (i, { keepSel = false } = {}) {
    S.rich.finish();
    ed.cur = clamp(i, 0, ed.doc.slides.length - 1);
    if (!keepSel) ed.slideSel = new Set([ed.cur]);
    ed.sel = [];
    ed.renderAll();
  };
  const selIdx = () => [...ed.slideSel].sort((a, b) => a - b);
  ed.addSlide = function (kind = 'content') {
    const s = S.model.newSlide(ed.doc, kind);
    s.layout = kind;
    ed.doc.slides.splice(ed.cur + 1, 0, s);
    ed.cur++; ed.slideSel = new Set([ed.cur]); ed.sel = [];
    ed.renderAll(); ed.commit();
  };
  ed.dupSlides = function () {
    const idx = selIdx(), copies = idx.map((i) => { const c = clone(ed.doc.slides[i]); c.id = uid(); c.els.forEach(S.model.remapIds); return c; });
    const at = idx[idx.length - 1] + 1;
    ed.doc.slides.splice(at, 0, ...copies);
    ed.cur = at; ed.slideSel = new Set(copies.map((_, k) => at + k)); ed.sel = [];
    ed.renderAll(); ed.commit();
  };
  ed.delSlides = function () {
    const idx = new Set(selIdx());
    if (idx.size >= ed.doc.slides.length) { ed.doc.slides = [S.model.newSlide(ed.doc, 'blank')]; ed.cur = 0; }
    else { ed.doc.slides = ed.doc.slides.filter((_, i) => !idx.has(i)); ed.cur = Math.min(ed.cur, ed.doc.slides.length - 1); }
    ed.slideSel = new Set([ed.cur]); ed.sel = [];
    ed.renderAll(); ed.commit();
  };
  ed.moveSlides = function (to) { // to = insertion index in the original array
    const idx = selIdx(), moving = idx.map((i) => ed.doc.slides[i]);
    const before = idx.filter((i) => i < to).length;
    const rest = ed.doc.slides.filter((_, i) => !idx.includes(i));
    const at = clamp(to - before, 0, rest.length);
    rest.splice(at, 0, ...moving);
    ed.doc.slides = rest;
    ed.cur = at; ed.slideSel = new Set(moving.map((_, k) => at + k));
    ed.renderAll(); ed.commit();
  };
  ed.shiftSlide = (d) => { const idx = selIdx(); const to = d < 0 ? idx[0] - 1 : idx[idx.length - 1] + 2; if (to < 0 || to > ed.doc.slides.length) return; ed.moveSlides(to); };
  ed.toggleHidden = () => { const on = !selIdx().every((i) => ed.doc.slides[i].hidden); selIdx().forEach((i) => (ed.doc.slides[i].hidden = on)); ed.renderSlideList(); ed.commit(); };

  function bindSlideList() {
    list.addEventListener('click', (ev) => {
      const row = ev.target.closest('.thumb-row');
      if (!row) return;
      const i = +row.dataset.i;
      if (ev.shiftKey) {
        const [a, b] = [Math.min(ed.cur, i), Math.max(ed.cur, i)];
        ed.slideSel = new Set(Array.from({ length: b - a + 1 }, (_, k) => a + k));
        ed.renderSlideList(); return;
      }
      if (ev.metaKey || ev.ctrlKey) {
        ed.slideSel.has(i) && ed.slideSel.size > 1 ? ed.slideSel.delete(i) : ed.slideSel.add(i);
        ed.renderSlideList(); return;
      }
      ed.gotoSlide(i);
    });
    list.addEventListener('contextmenu', (ev) => {
      const row = ev.target.closest('.thumb-row');
      if (!row) return;
      ev.preventDefault();
      const i = +row.dataset.i;
      if (!ed.slideSel.has(i)) ed.gotoSlide(i);
      S.ui.contextMenu(ev.clientX, ev.clientY, S.ui.slideMenu());
    });
    let from = -1;
    list.addEventListener('dragstart', (ev) => {
      const row = ev.target.closest('.thumb-row');
      if (!row) return;
      from = +row.dataset.i;
      if (!ed.slideSel.has(from)) { ed.slideSel = new Set([from]); ed.cur = from; }
      ev.dataTransfer.effectAllowed = 'move';
      ev.dataTransfer.setData('text/plain', 'slide');
    });
    list.addEventListener('dragover', (ev) => {
      if (from < 0) return;
      ev.preventDefault();
      $$('.drop-before,.drop-after', list).forEach((n) => n.classList.remove('drop-before', 'drop-after'));
      const row = ev.target.closest('.thumb-row');
      if (!row) return;
      const r = row.getBoundingClientRect();
      row.classList.add(ev.clientY < r.top + r.height / 2 ? 'drop-before' : 'drop-after');
    });
    list.addEventListener('drop', (ev) => {
      if (from < 0) return;
      ev.preventDefault();
      const row = ev.target.closest('.thumb-row');
      let to = ed.doc.slides.length;
      if (row) { const r = row.getBoundingClientRect(); to = +row.dataset.i + (ev.clientY < r.top + r.height / 2 ? 0 : 1); }
      from = -1;
      ed.moveSlides(to);
    });
    list.addEventListener('dragend', () => { from = -1; $$('.drop-before,.drop-after', list).forEach((n) => n.classList.remove('drop-before', 'drop-after')); });
  }

  ed.setTool = function (tool) {
    ed.tool = tool;
    wrap.classList.toggle('drawing', !!tool);
    bus.emit('tool');
  };

  ed.init = function () {
    stage = $('#stage'); wrap = $('#stage-wrap'); scaler = $('#stage-scaler'); list = $('#slide-list');
    bindStage();
    bindSlideList();
    stage.addEventListener('dblclick', (ev) => {
      const n = ev.target.closest('.slide > .el');
      if (!n) return;
      const e = ed.find(n.dataset.id);
      if (!e || e.lock) return;
      if (e.type === 'table') S.cells.start(e, ev.target.closest('td'));
      else if (e.type === 'chart') S.ui.chartDialog(e);
      else if (e.type === 'image') { ed.cropping = ed.cropping === e.id ? null : e.id; ed.drawSel(); toast(ed.cropping ? 'Crop: drag the handles. Press Esc or click away when done.' : 'Crop off', 1800); }
      else if (e.type === 'text' || e.type === 'shape') S.rich.start(e.id);
    });
    wrap.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      const n = ev.target.closest('.slide > .el');
      if (n && !ed.sel.includes(n.dataset.id)) ed.select([n.dataset.id]);
      if (!n) ed.select([]);
      S.ui.contextMenu(ev.clientX, ev.clientY, S.ui.elementMenu());
    });
    wrap.addEventListener('mousemove', (ev) => {
      if (gesture || ed.tool) return;
      const t = tableEdge(ev);
      wrap.style.cursor = t ? (t.axis === 'c' ? 'col-resize' : 'row-resize') : '';
    });
    new ResizeObserver(() => ed.fit()).observe(wrap);
    document.addEventListener('paste', ed.onPaste);
    wrap.addEventListener('dragover', (ev) => { if ([...ev.dataTransfer.types].includes('Files')) ev.preventDefault(); });
    wrap.addEventListener('drop', async (ev) => {
      const f = [...ev.dataTransfer.files].find((x) => x.type.startsWith('image/'));
      if (!f) return;
      ev.preventDefault();
      await ed.addImageFile(f);
    });
    wrap.addEventListener('wheel', (ev) => {
      if (!(ev.ctrlKey || ev.metaKey)) return;
      ev.preventDefault();
      ed.zoom = clamp((ed.zoom === 'fit' ? ed.scale : ed.zoom) * (ev.deltaY < 0 ? 1.1 : 0.9), 0.2, 4);
      ed.fit();
    }, { passive: false });
    $('#notes').addEventListener('input', (ev) => { ed.slide().notes = ev.target.value; });
    $('#notes').addEventListener('change', ed.commit);
  };
  Object.assign(ed, { moveNode, bakeGroup });
})(window.S);
