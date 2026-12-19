// Presenter: fullscreen playback with slide transitions, object animations, laser pointer, pen, blank screen,
// and a synchronised presenter window (notes, next slide, timer) via BroadcastChannel.
(function (S) {
  const { $, $$, h, clamp, toast } = S;
  const { W, H } = S.model;
  const P = (S.present = {});
  const pres = () => $('#present');
  let st = null; // playback state
  let chan = null;

  P.active = () => !!st;

  // ---------- animation helpers ----------
  const stepsOf = (slide) => {
    const steps = [];
    for (const e of slide.els) {
      if (!e.anim) continue;
      const a = e.anim;
      if (a.trig === 'click' || !steps.length) steps.push([]);
      const cur = steps[steps.length - 1];
      let delay = a.dl;
      if (a.trig === 'after' && cur.length) delay += Math.max(...cur.map((x) => x.delay + x.e.anim.d));
      cur.push({ e, delay });
    }
    return steps;
  };
  const DIST = 360;
  function keyframes(e) {
    const a = e.anim, from = { l: [-DIST, 0], r: [DIST, 0], t: [0, -DIST], b: [0, DIST] }[a.dir] || [0, 0];
    let k;
    switch (a.k) {
      case 'fly': k = [{ transform: `translate(${from[0]}px,${from[1]}px)`, opacity: 0 }, { transform: 'translate(0,0)', opacity: 1 }]; break;
      case 'zoom': k = [{ transform: 'scale(0.2)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }]; break;
      case 'wipe': { const c = { l: ['0 100% 0 0'], r: ['0 0 0 100%'], t: ['0 0 100% 0'], b: ['100% 0 0 0'] }[a.dir][0]; k = [{ clipPath: `inset(${c})` }, { clipPath: 'inset(0 0 0 0)' }]; break; }
      case 'spin': k = [{ transform: 'rotate(-270deg) scale(0.2)', opacity: 0 }, { transform: 'rotate(0) scale(1)', opacity: 1 }]; break;
      case 'bounce': k = [{ transform: 'translateY(-300px)', opacity: 0, offset: 0 }, { transform: 'translateY(0)', opacity: 1, offset: 0.5 }, { transform: 'translateY(-60px)', offset: 0.7 }, { transform: 'translateY(0)', offset: 0.85 }, { transform: 'translateY(-15px)', offset: 0.93 }, { transform: 'translateY(0)', offset: 1 }]; break;
      case 'pulse': return [{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }];
      default: k = [{ opacity: 0 }, { opacity: 1 }];
    }
    return a.out ? [...k].reverse() : k;
  }
  const nodeFor = (root, e) => root.querySelector(`.el[data-id="${e.id}"]`);
  function applyState(root, slide, done) { // done = number of completed steps
    const steps = stepsOf(slide);
    for (const e of slide.els) if (e.anim) { const n = nodeFor(root, e); if (n) n.style.visibility = e.anim.k === 'pulse' ? '' : e.anim.out ? '' : 'hidden'; }
    steps.slice(0, done).forEach((s) => s.forEach(({ e }) => { const n = nodeFor(root, e); if (n && e.anim.k !== 'pulse') n.style.visibility = e.anim.out ? 'hidden' : ''; }));
  }
  function playStep(root, step) {
    for (const { e, delay } of step) {
      const n = nodeFor(root, e);
      if (!n) continue;
      const a = e.anim;
      n.style.visibility = '';
      const anim = n.animate(keyframes(e), { duration: a.d, delay, easing: a.k === 'bounce' ? 'linear' : 'ease-out', fill: 'both', composite: 'add' });
      if (a.out && a.k !== 'pulse') anim.onfinish = () => { n.style.visibility = 'hidden'; anim.cancel(); };
      else anim.onfinish = () => anim.cancel();
      if (!a.out) anim.addEventListener('cancel', () => {});
    }
  }

  // ---------- slide transitions ----------
  function transition(kind, dur, oldN, newN, done) {
    const o = { duration: dur, easing: 'ease-in-out', fill: 'both' };
    const stageEl = $('#present-slide');
    const fin = () => { oldN && oldN.remove(); done && done(); };
    if (!oldN || kind === 'none') return fin();
    stageEl.style.perspective = '1600px';
    let a1, a2;
    if (kind === 'fade') a2 = newN.animate([{ opacity: 0 }, { opacity: 1 }], o);
    else if (kind === 'push') { a1 = oldN.animate([{ transform: 'translateX(0)' }, { transform: `translateX(${-W}px)` }], o); a2 = newN.animate([{ transform: `translateX(${W}px)` }, { transform: 'translateX(0)' }], o); }
    else if (kind === 'wipe') a2 = newN.animate([{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], o);
    else if (kind === 'zoom') { a1 = oldN.animate([{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(1.4)', opacity: 0 }], o); a2 = newN.animate([{ transform: 'scale(0.6)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], o); }
    else if (kind === 'flip') { oldN.style.backfaceVisibility = newN.style.backfaceVisibility = 'hidden'; a1 = oldN.animate([{ transform: 'rotateY(0)' }, { transform: 'rotateY(-180deg)' }], o); a2 = newN.animate([{ transform: 'rotateY(180deg)' }, { transform: 'rotateY(0)' }], o); }
    else if (kind === 'cube') { oldN.style.transformOrigin = `100% 50%`; newN.style.transformOrigin = `0% 50%`; a1 = oldN.animate([{ transform: 'translateX(0) rotateY(0)' }, { transform: `translateX(${-W}px) rotateY(-90deg)` }], o); a2 = newN.animate([{ transform: `translateX(${W}px) rotateY(90deg)` }, { transform: 'translateX(0) rotateY(0)' }], o); }
    (a2 || a1).onfinish = () => { stageEl.style.perspective = ''; fin(); };
  }

  // ---------- playback ----------
  const visibleIdx = () => S.ed.doc.slides.map((s, i) => (s.hidden ? -1 : i)).filter((i) => i >= 0);
  function layout() {
    const ps = $('#present-slide');
    const k = Math.min(innerWidth / W, innerHeight / H);
    Object.assign(ps.style, { width: W + 'px', height: H + 'px', transform: `scale(${k})`, left: (innerWidth - W * k) / 2 + 'px', top: (innerHeight - H * k) / 2 + 'px' });
    const ink = $('#present-ink');
    if (ink.width !== innerWidth) { ink.width = innerWidth; ink.height = innerHeight; }
  }
  function show(i, { step = 0, animate = true, dir = 1 } = {}) {
    const doc = S.ed.doc, slide = doc.slides[i];
    const ps = $('#present-slide');
    const node = S.render.slide(doc, slide, S.ed.assets, { index: i });
    node.classList.add('layer');
    node.querySelectorAll('a').forEach((a) => (a.style.pointerEvents = 'auto'));
    const old = ps.querySelector('.layer');
    ps.append(node);
    applyState(node, slide, step);
    const prev = st.i;
    st.i = i; st.step = step; st.steps = stepsOf(slide);
    clearInk();
    st.blank = null; $('#present-blank')?.remove();
    layout();
    transition(animate && prev !== i ? (dir > 0 ? slide.trans.k : S.ed.doc.slides[prev] ? S.ed.doc.slides[prev].trans.k : 'none') : 'none', slide.trans.d, old, null);
    if (old && !(animate && prev !== i && slide.trans.k !== 'none')) old.remove();
    hud();
    broadcast();
  }
  function hud() {
    const vis = visibleIdx();
    $('#present-hud').textContent = `${vis.indexOf(st.i) + 1} / ${vis.length}`;
  }
  function next() {
    if (!st) return;
    if (st.step < st.steps.length) { playStep($('#present-slide .layer:last-child'), st.steps[st.step]); st.step++; broadcast(); return; }
    const vis = visibleIdx(), at = vis.indexOf(st.i);
    if (st.preview || at === vis.length - 1) return P.exit();
    show(vis[at + 1], { dir: 1 });
  }
  function back() {
    if (!st) return;
    if (st.step > 0) { const n = $('#present-slide .layer:last-child'); applyState(n, S.ed.doc.slides[st.i], st.step - 1); n.getAnimations({ subtree: true }).forEach((a) => a.cancel()); st.step--; broadcast(); return; }
    const vis = visibleIdx(), at = vis.indexOf(st.i);
    if (at > 0) { const j = vis[at - 1]; show(j, { step: stepsOf(S.ed.doc.slides[j]).length, dir: -1 }); }
  }
  function goto(i) { const vis = visibleIdx(); show(vis.includes(i) ? i : vis[0], { dir: i >= st.i ? 1 : -1 }); }

  function setBlank(color) {
    $('#present-blank')?.remove();
    if (st.blank === color) { st.blank = null; return; }
    st.blank = color;
    $('#present').append(h('div', { id: 'present-blank', class: 'present-blank', style: { background: color } }));
  }

  // ---------- ink / laser ----------
  let ink = null, laser = null;
  function clearInk() { const c = $('#present-ink'); c.getContext('2d').clearRect(0, 0, c.width, c.height); }
  function bindInk() {
    const c = $('#present-ink');
    let drawing = false;
    c.addEventListener('pointerdown', (ev) => { if (!st || !st.pen) return; drawing = true; const g = c.getContext('2d'); g.strokeStyle = '#ff2d55'; g.lineWidth = 4; g.lineCap = 'round'; g.beginPath(); g.moveTo(ev.clientX, ev.clientY); ev.stopPropagation(); });
    c.addEventListener('pointermove', (ev) => { if (!drawing) return; const g = c.getContext('2d'); g.lineTo(ev.clientX, ev.clientY); g.stroke(); });
    window.addEventListener('pointerup', () => { drawing = false; });
    pres().addEventListener('pointermove', (ev) => {
      if (!st) return;
      pres().classList.remove('idle');
      clearTimeout(st.idleT); st.idleT = setTimeout(() => pres() && pres().classList.add('idle'), 2200);
      if (st.laser) { if (!laser) { laser = h('div', { class: 'laser' }); pres().append(laser); } laser.style.transform = `translate(${ev.clientX}px,${ev.clientY}px)`; laser.style.display = ''; }
    });
  }

  // ---------- presenter window sync ----------
  function broadcast() {
    if (chan && st) chan.postMessage({ t: 'state', i: st.i, step: st.step, steps: st.steps.length });
  }
  function openPresenterWindow() {
    const id = Math.random().toString(36).slice(2);
    chan = new BroadcastChannel('sliders-' + id);
    chan.onmessage = (ev) => {
      const m = ev.data;
      if (m.t === 'hello') chan.postMessage({ t: 'doc', doc: S.ed.doc, assets: S.ed.assets }), broadcast();
      else if (m.t === 'next') next();
      else if (m.t === 'back') back();
      else if (m.t === 'goto') goto(m.i);
      else if (m.t === 'exit') P.exit();
    };
    const w = window.open(location.pathname + '#presenter=' + id, 'sliders-presenter', 'width=1180,height=760');
    if (!w) toast('Allow pop-ups to open the presenter window.');
  }

  P.start = function (from, opts = {}) {
    S.rich.finish();
    const vis = visibleIdx();
    if (!vis.length) return toast('All slides are hidden.');
    st = { i: -1, step: 0, steps: [], preview: !!opts.preview, laser: false, pen: false, blank: null, wasFull: false };
    const el = pres();
    el.classList.remove('hidden', 'idle');
    $('#present-slide').replaceChildren();
    if (!el.dataset.bound) { el.dataset.bound = '1'; bindInk(); el.addEventListener('click', (ev) => { if (!st || st.pen || ev.target.closest('a')) return; ev.clientX < innerWidth / 4 ? back() : next(); }); }
    layout();
    show(vis.includes(from) ? from : vis[0], { animate: false });
    el.focus();
    if (!opts.preview && el.requestFullscreen) el.requestFullscreen().then(() => { if (st) st.wasFull = true; }).catch(() => {});
    st.idleT = setTimeout(() => el.classList.add('idle'), 2200);
    if (opts.presenterView) openPresenterWindow();
  };
  P.preview = () => P.start(S.ed.cur, { preview: true });
  P.exit = function () {
    if (!st) return;
    const i = st.i;
    chan && chan.postMessage({ t: 'end' });
    chan && chan.close(); chan = null;
    st = null;
    pres().classList.add('hidden');
    pres().querySelector('.laser')?.remove(); laser = null;
    $('#present-blank')?.remove();
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    S.ed.gotoSlide(i);
  };
  document.addEventListener('fullscreenchange', () => { if (st && st.wasFull && !document.fullscreenElement) P.exit(); });
  window.addEventListener('resize', () => st && layout());

  document.addEventListener('keydown', (ev) => {
    if (!st) return;
    const k = ev.key;
    const num = st.num || '';
    if (/^\d$/.test(k)) { st.num = num + k; clearTimeout(st.numT); st.numT = setTimeout(() => (st.num = ''), 1500); ev.preventDefault(); return; }
    if (k === 'Enter' && num) { const vis = visibleIdx(); goto(vis[clamp(+num - 1, 0, vis.length - 1)]); st.num = ''; ev.preventDefault(); return; }
    if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter', 'n', 'N'].includes(k)) next();
    else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace', 'p', 'P'].includes(k) && !(k.toLowerCase() === 'p' && ev.shiftKey)) back();
    else if (k === 'Home') goto(visibleIdx()[0]);
    else if (k === 'End') goto(visibleIdx().slice(-1)[0]);
    else if (k === 'Escape') P.exit();
    else if (k === 'b' || k === 'B' || k === '.') setBlank('#000');
    else if (k === 'w' || k === 'W' || k === ',') setBlank('#fff');
    else if (k === 'l' || k === 'L') { st.laser = !st.laser; st.pen = false; $('#present-ink').style.pointerEvents = ''; if (laser) laser.style.display = st.laser ? '' : 'none'; if (!st.laser && laser) laser.remove(), (laser = null); toast(st.laser ? 'Laser pointer on (L to turn off)' : 'Laser off', 1200); }
    else if (k === 'd' || k === 'D') { st.pen = !st.pen; st.laser = false; laser && (laser.remove(), (laser = null)); $('#present-ink').style.pointerEvents = st.pen ? 'auto' : 'none'; toast(st.pen ? 'Pen on: drag to draw, E to erase, D to stop' : 'Pen off', 1400); }
    else if (k === 'e' || k === 'E') clearInk();
    else if (k === 'f' || k === 'F') { document.fullscreenElement ? document.exitFullscreen() : pres().requestFullscreen && pres().requestFullscreen().then(() => (st.wasFull = true)); }
    else return;
    ev.preventDefault();
    ev.stopPropagation();
  }, true);

  // ---------- presenter window (#presenter=ID) ----------
  P.initPresenterWindow = function (id) {
    document.body.classList.add('presenter-window');
    document.title = 'Sliders presenter view';
    const ch = new BroadcastChannel('sliders-' + id);
    let doc = null, assets = {}, i = 0, step = 0, steps = 0, t0 = Date.now(), paused = false, acc = 0;
    const cur = h('div', { class: 'pv-cur' }), nxt = h('div', { class: 'pv-next' }), notes = h('div', { class: 'pv-notes', tabindex: 0 }), clock = h('span', { class: 'pv-time' }), info = h('span', {});
    let fs = 22;
    const bar = h('div', { class: 'pv-bar' },
      h('button', { onclick: () => ch.postMessage({ t: 'back' }) }, '\u25C0 Back'), h('button', { class: 'primary', onclick: () => ch.postMessage({ t: 'next' }) }, 'Next \u25B6'), info,
      h('span', { class: 'spacer' }), clock, h('button', { onclick: () => { paused = !paused; if (!paused) t0 = Date.now() - acc; } }, 'Pause'), h('button', { onclick: () => { t0 = Date.now(); acc = 0; } }, 'Reset'),
      h('button', { onclick: () => { fs = Math.min(48, fs + 2); notes.style.fontSize = fs + 'px'; } }, 'A+'), h('button', { onclick: () => { fs = Math.max(12, fs - 2); notes.style.fontSize = fs + 'px'; } }, 'A\u2212'), h('button', { onclick: () => ch.postMessage({ t: 'exit' }) }, 'End show'));
    const root = h('div', { class: 'pv' }, h('div', { class: 'pv-left' }, cur), h('div', { class: 'pv-right' }, h('div', { class: 'pv-label' }, 'Next'), nxt, h('div', { class: 'pv-label' }, 'Notes'), notes), bar);
    document.body.replaceChildren(root);
    const thumb = (box, s, idx) => { box.replaceChildren(); if (!s) { box.append(h('div', { class: 'pv-end' }, 'End of presentation')); return; } const n = S.render.slide(doc, s, assets, { index: idx }); const k = box.clientWidth / W; n.style.transform = `scale(${k})`; n.style.transformOrigin = '0 0'; box.style.height = H * k + 'px'; box.append(n); };
    const draw = () => {
      if (!doc) return;
      const vis = doc.slides.map((s, x) => (s.hidden ? -1 : x)).filter((x) => x >= 0);
      thumb(cur, doc.slides[i], i);
      thumb(nxt, doc.slides[vis[vis.indexOf(i) + 1]], vis[vis.indexOf(i) + 1]);
      notes.textContent = doc.slides[i].notes || 'No notes for this slide.';
      info.textContent = `Slide ${vis.indexOf(i) + 1} of ${vis.length}${steps ? ` \u00B7 step ${step}/${steps}` : ''}`;
    };
    ch.onmessage = (ev) => {
      const m = ev.data;
      if (m.t === 'doc') { doc = m.doc; assets = m.assets; draw(); }
      else if (m.t === 'state') { i = m.i; step = m.step; steps = m.steps; draw(); }
      else if (m.t === 'end') window.close();
    };
    ch.postMessage({ t: 'hello' });
    setInterval(() => { if (!paused) acc = Date.now() - t0; const s = Math.floor(acc / 1000); clock.textContent = [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, '0')).join(':'); }, 500);
    window.addEventListener('keydown', (ev) => { if (['ArrowRight', 'PageDown', ' ', 'Enter'].includes(ev.key)) ch.postMessage({ t: 'next' }); else if (['ArrowLeft', 'PageUp', 'Backspace'].includes(ev.key)) ch.postMessage({ t: 'back' }); else return; ev.preventDefault(); });
    window.addEventListener('resize', draw);
  };
})(window.S);
