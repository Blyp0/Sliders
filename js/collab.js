// Peer-to-peer collaboration over WebRTC data channels. No server: people exchange a short invite code (or link) once,
// then edits flow directly between browsers. Star topology: the host relays between guests.
// Sync model: per-object last-writer-wins with Lamport clocks. Every local commit is diffed against the last synced
// state and sent as small ops; remote ops are validated (model.sanitize*) before touching the document.
(function (S) {
  const { $, h, bus, uid, toast, clone } = S;
  const ed = S.ed, M = S.model;
  const C = (S.collab = { on: false, host: false, peers: new Map(), me: null, stun: true });
  const COLORS = ['#e8590c', '#2f9e44', '#7048e8', '#c2255c', '#0c8599', '#f08c00', '#1971c2', '#5c940d'];
  const ASSET_OK = /^data:image\/(png|jpeg|gif|webp|svg\+xml);base64,/;

  // ---------- codec ----------
  const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const unb64 = (t) => { const s = atob(t.replace(/-/g, '+').replace(/_/g, '/')); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
  C.pack = async (obj) => b64(new Uint8Array(await new Response(new Blob([JSON.stringify(obj)]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()));
  C.unpack = async (code) => JSON.parse(await new Response(new Blob([unb64(code.trim().replace(/^.*#join=|^.*#reply=/, ''))]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text());

  // ---------- state ----------
  let lamport = 0, base = null;
  const stamps = new Map(); // key -> [lamport, peerId]
  const newer = (a, b) => !b || a[0] > b[0] || (a[0] === b[0] && a[1] > b[1]);
  const tick = () => [++lamport, C.me.id];
  const slideById = (d, id) => d.slides.find((s) => s.id === id);
  const metaOfSlide = (s) => ({ id: s.id, bg: s.bg, notes: s.notes, hidden: s.hidden, layout: s.layout, trans: s.trans });
  const docMeta = (d) => ({ title: d.title, theme: d.theme, ct: d.ct, footer: d.footer });
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  // ---------- diff (local changes -> ops) ----------
  function diff(prev, cur) {
    const ops = [];
    const put = (key, op) => { const ts = tick(); stamps.set(key, ts); ops.push({ ...op, ts }); };
    if (!same(docMeta(prev), docMeta(cur))) put('doc', { k: 'doc', d: docMeta(cur) });
    const pIds = prev.slides.map((s) => s.id), cIds = cur.slides.map((s) => s.id);
    for (const s of cur.slides) {
      const old = slideById(prev, s.id);
      if (!old) {
        put('smeta:' + s.id, { k: 'smeta', d: metaOfSlide(s) });
        for (const e of s.els) put('el:' + e.id, { k: 'el', s: s.id, e });
        put('elorder:' + s.id, { k: 'elorder', s: s.id, ids: s.els.map((e) => e.id) });
        continue;
      }
      if (!same(metaOfSlide(old), metaOfSlide(s))) put('smeta:' + s.id, { k: 'smeta', d: metaOfSlide(s) });
      const oldEls = new Map(old.els.map((e) => [e.id, e])), curIds = new Set(s.els.map((e) => e.id));
      for (const e of s.els) { const o = oldEls.get(e.id); if (!o || !same(o, e)) put('el:' + e.id, { k: 'el', s: s.id, e }); }
      for (const o of old.els) if (!curIds.has(o.id)) put('el:' + o.id, { k: 'eldel', s: s.id, id: o.id });
      if (!same(old.els.map((e) => e.id), s.els.map((e) => e.id))) put('elorder:' + s.id, { k: 'elorder', s: s.id, ids: s.els.map((e) => e.id) });
    }
    for (const id of pIds) if (!cIds.includes(id)) put('slide:' + id, { k: 'sdel', id });
    if (!same(pIds, cIds)) put('order', { k: 'order', ids: cIds });
    return ops;
  }

  // ---------- apply (remote ops -> doc and base) ----------
  function assetsFor(incoming) {
    const out = { ...ed.assets };
    for (const [id, url] of Object.entries(incoming || {})) if (typeof url === 'string' && url.length < 20e6 && ASSET_OK.test(url) && /^[\w-]{3,40}$/.test(id) && !ed.assets[id]) { ed.assets[id] = url; out[id] = url; }
    return out;
  }
  function applyTo(d, op, lookup) {
    switch (op.k) {
      case 'doc': { const m = M.sanitizeMeta(op.d); Object.assign(d, m); if (!m.ct) delete d.ct; break; }
      case 'smeta': {
        const sl = M.sanitizeSlide({ ...op.d, els: [] }, d, lookup);
        let s = slideById(d, sl.id);
        if (!s) { s = { ...sl, els: [] }; d.slides.push(s); } else Object.assign(s, { bg: sl.bg, notes: sl.notes, hidden: sl.hidden, layout: sl.layout, trans: sl.trans });
        break;
      }
      case 'el': {
        const s = slideById(d, op.s);
        const e = M.sanitizeEl(op.e, d, lookup);
        if (!s || !e) break;
        const i = s.els.findIndex((x) => x.id === e.id);
        if (i >= 0) s.els[i] = e; else s.els.push(e);
        break;
      }
      case 'eldel': { const s = slideById(d, op.s); if (s) s.els = s.els.filter((e) => e.id !== op.id); break; }
      case 'elorder': {
        const s = slideById(d, op.s);
        if (!s || !Array.isArray(op.ids)) break;
        const pos = new Map(op.ids.map((id, i) => [id, i]));
        s.els.sort((a, b) => (pos.has(a.id) ? pos.get(a.id) : 1e9) - (pos.has(b.id) ? pos.get(b.id) : 1e9));
        break;
      }
      case 'sdel': if (d.slides.length > 1) d.slides = d.slides.filter((s) => s.id !== op.id); break;
      case 'order': {
        if (!Array.isArray(op.ids)) break;
        const pos = new Map(op.ids.map((id, i) => [id, i]));
        d.slides.sort((a, b) => (pos.has(a.id) ? pos.get(a.id) : 1e9) - (pos.has(b.id) ? pos.get(b.id) : 1e9));
        break;
      }
    }
  }
  function keyOf(op) { return { doc: 'doc', smeta: 'smeta:' + (op.d && op.d.id), el: 'el:' + (op.e && op.e.id), eldel: 'el:' + op.id, elorder: 'elorder:' + op.s, sdel: 'slide:' + op.id, order: 'order' }[op.k]; }

  let queue = [];
  function applyRemote(ops, incomingAssets) {
    const lookup = assetsFor(incomingAssets);
    const curId = ed.slide().id, selIds = ed.sel.slice();
    let n = 0;
    for (const op of ops) {
      if (!op || !Array.isArray(op.ts) || typeof op.ts[0] !== 'number') continue;
      const key = keyOf(op);
      if (!key) continue;
      lamport = Math.max(lamport, op.ts[0]);
      if (!newer(op.ts, stamps.get(key))) continue;
      // a deleted slide stays deleted
      if (op.k !== 'sdel' && (op.s || (op.d && op.d.id)) && stamps.has('slide:' + (op.s || op.d.id)) && newer(stamps.get('slide:' + (op.s || op.d.id)), op.ts)) continue;
      stamps.set(key, op.ts);
      try { applyTo(base, op, lookup); applyTo(ed.doc, op, lookup); n++; } catch (err) { console.warn('bad op', err); }
    }
    if (!n) return;
    const i = ed.doc.slides.findIndex((s) => s.id === curId);
    ed.cur = i >= 0 ? i : Math.min(ed.cur, ed.doc.slides.length - 1);
    ed.slideSel = new Set([ed.cur]);
    ed.sel = selIds.filter((id) => ed.find(id));
    ed.hist[ed.hi] = JSON.stringify(ed.doc); // remote edits become part of the current undo state
    ed.renderAll();
    $('#title').value = ed.doc.title;
    S.files.autosave();
  }
  const flush = () => { if (queue.length && !ed.isBusy()) { const q = queue; queue = []; q.forEach(([ops, a]) => applyRemote(ops, a)); } };
  setInterval(flush, 250);

  // ---------- transport ----------
  function sendRaw(rec, msg) {
    rec.q = rec.q.then(async () => {
      const dc = rec.dc;
      if (!dc || dc.readyState !== 'open') return;
      const s = JSON.stringify(msg), N = 14000;
      const out = s.length <= N ? [s] : (() => { const id = uid(), parts = Math.ceil(s.length / N); return Array.from({ length: parts }, (_, i) => JSON.stringify({ c: id, i, n: parts, d: s.slice(i * N, (i + 1) * N) })); })();
      for (const part of out) {
        while (dc.bufferedAmount > 1.5e6) await new Promise((r) => { dc.bufferedAmountLowThreshold = 3e5; dc.addEventListener('bufferedamountlow', r, { once: true }); });
        dc.send(part);
      }
    }).catch(() => {});
  }
  const needAssets = (rec, els) => { // attach image data the peer has not seen yet
    const out = {};
    const scan = (e) => { if (e.asset && ed.assets[e.asset] && !rec.known.has(e.asset)) out[e.asset] = ed.assets[e.asset]; if (e.kids) e.kids.forEach(scan); };
    els.forEach(scan);
    for (const id of Object.keys(out)) rec.known.add(id);
    return out;
  };
  const opsEls = (ops) => ops.flatMap((o) => (o.e ? [o.e] : o.d && o.d.bg && o.d.bg.img ? [{ asset: o.d.bg.img }] : []));
  function sendOps(rec, ops) { if (ops.length) sendRaw(rec, { t: 'ops', ops, assets: needAssets(rec, opsEls(ops)) }); }
  function broadcast(msg, except) { for (const rec of C.peers.values()) if (rec !== except && rec.ready) sendRaw(rec, msg); }

  function onMessage(rec, raw) {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (m.c) { // chunk
      rec.parts = rec.parts || {};
      const p = (rec.parts[m.c] = rec.parts[m.c] || { n: m.n, got: 0, d: [] });
      if (!Number.isInteger(m.i) || m.i < 0 || m.i >= m.n || m.n > 5000 || typeof m.d !== 'string') return;
      if (!p.d[m.i]) { p.d[m.i] = m.d; p.got++; }
      if (p.got === p.n) { delete rec.parts[m.c]; onMessage(rec, p.d.join('')); }
      return;
    }
    if (m.t === 'hello' && C.host) {
      rec.info = { id: String(m.id).slice(0, 20), name: String(m.name || 'Guest').slice(0, 30), color: COLORS.includes(m.color) ? m.color : COLORS[0] };
      rec.ready = true;
      rec.known = new Set(Object.keys(ed.assets));
      sendRaw(rec, { t: 'snap', doc: ed.doc, assets: ed.assets, stamps: [...stamps], clock: lamport, host: C.me });
      pushPeers();
      renderBar();
      toast(rec.info.name + ' joined', 2000);
    } else if (m.t === 'snap' && !C.host) {
      const n = M.sanitizeDoc({ doc: m.doc, assets: m.assets });
      stamps.clear(); (Array.isArray(m.stamps) ? m.stamps : []).forEach(([k, v]) => Array.isArray(v) && stamps.set(String(k), v));
      lamport = Math.max(lamport, +m.clock || 0);
      base = null; // opening the shared doc must not be diffed against the old local one
      S.files.open(n.doc, n.assets);
      $('#title').value = ed.doc.title;
      base = clone(ed.doc);
      rec.ready = true; rec.known = new Set(Object.keys(ed.assets));
      C.hostInfo = m.host;
      C.joined && C.joined();
      renderBar();
    } else if (m.t === 'ops' && rec.ready) {
      if (!Array.isArray(m.ops)) return;
      const ops = m.ops.slice(0, 5000);
      assetsFor(m.assets); // ingest images first so a relaying host can forward them
      if (m.assets && typeof m.assets === 'object') for (const id of Object.keys(m.assets)) rec.known.add(id);
      if (C.host) for (const o of C.peers.values()) if (o !== rec && o.ready) sendOps(o, ops.map((x) => x)); // relay
      queue.push([ops, m.assets]);
      flush();
    } else if (m.t === 'pres' && rec.ready) {
      const info = rec.info || (C.hostInfo && { ...C.hostInfo }) || {};
      const who = C.host ? rec.info : C.roster.get(String(m.id)) || info;
      if (!who) return;
      C.presence.set(String(m.id), { ...who, slide: String(m.slide), x: +m.x, y: +m.y, t: Date.now() });
      if (C.host) broadcast(m, rec);
      paintPresence();
    } else if (m.t === 'peers' && !C.host) {
      C.roster = new Map((Array.isArray(m.list) ? m.list : []).map((p) => [String(p.id), { id: String(p.id), name: String(p.name).slice(0, 30), color: COLORS.includes(p.color) ? p.color : COLORS[0] }]));
      renderBar();
    }
  }
  C.roster = new Map(); C.presence = new Map();
  function pushPeers() {
    const list = [C.me, ...[...C.peers.values()].filter((r) => r.ready && r.info).map((r) => r.info)];
    C.roster = new Map(list.map((p) => [p.id, p]));
    broadcast({ t: 'peers', list });
  }

  function mkRec() {
    const pc = new RTCPeerConnection({ iceServers: C.stun ? [{ urls: 'stun:stun.l.google.com:19302' }] : [] });
    const rec = { id: uid(), pc, dc: null, q: Promise.resolve(), ready: false, info: null, known: new Set() };
    pc.onconnectionstatechange = () => { if (['failed', 'closed', 'disconnected'].includes(pc.connectionState)) setTimeout(() => pc.connectionState !== 'connected' && drop(rec), 4000); };
    return rec;
  }
  function wire(rec, dc) {
    rec.dc = dc;
    dc.onopen = () => {
      C.peers.set(rec.id, rec);
      if (!C.host) sendRaw(rec, { t: 'hello', id: C.me.id, name: C.me.name, color: C.me.color });
      C.onPeerOpen && C.onPeerOpen(rec);
    };
    dc.onmessage = (ev) => onMessage(rec, ev.data);
    dc.onclose = () => drop(rec);
  }
  function drop(rec) {
    if (!C.peers.has(rec.id)) { try { rec.pc.close(); } catch {} return; }
    C.peers.delete(rec.id);
    try { rec.pc.close(); } catch {}
    if (rec.info) { C.presence.delete(rec.info.id); toast(rec.info.name + ' left', 2000); }
    if (C.host) pushPeers();
    else { C.on = false; C.presence.clear(); toast('Disconnected from the host. Your copy is saved here.', 5000); }
    renderBar(); paintPresence();
  }
  const waitIce = (pc) => new Promise((res) => { if (pc.iceGatheringState === 'complete') return res(); const t = setTimeout(res, 5000); pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); res(); } }); });

  function start(host) {
    if (C.on) return;
    let name = ''; try { name = localStorage.getItem('sliders:name') || ''; } catch {}
    C.me = C.me || { id: uid(), name: name || 'Guest ' + Math.floor(Math.random() * 90 + 10), color: COLORS[Math.floor(Math.random() * COLORS.length)] };
    C.on = true; C.host = host; base = clone(ed.doc);
    C.roster = new Map([[C.me.id, C.me]]);
  }
  C.setName = (n) => { C.me.name = n.trim().slice(0, 30) || C.me.name; try { localStorage.setItem('sliders:name', C.me.name); } catch {} };

  // Host: create an invite. Returns { code, accept(replyCode) }.
  C.invite = async function () {
    start(true);
    const rec = mkRec();
    wire(rec, rec.pc.createDataChannel('sliders'));
    await rec.pc.setLocalDescription(await rec.pc.createOffer());
    await waitIce(rec.pc);
    const code = await C.pack({ v: 1, sdp: rec.pc.localDescription.sdp, name: C.me.name });
    rec.pending = true;
    return { rec, code, accept: async (reply) => { const r = await C.unpack(reply); if (r.v !== 1 || typeof r.sdp !== 'string') throw new Error('That is not a reply code'); await rec.pc.setRemoteDescription({ type: 'answer', sdp: r.sdp }); } };
  };
  // Guest: accept an invite, produce a reply code to send back.
  C.join = async function (inviteCode) {
    const o = await C.unpack(inviteCode);
    if (o.v !== 1 || typeof o.sdp !== 'string') throw new Error('That is not an invite code');
    start(false);
    const rec = mkRec();
    rec.pc.ondatachannel = (ev) => wire(rec, ev.channel);
    await rec.pc.setRemoteDescription({ type: 'offer', sdp: o.sdp });
    await rec.pc.setLocalDescription(await rec.pc.createAnswer());
    await waitIce(rec.pc);
    return { rec, hostName: o.name, code: await C.pack({ v: 1, sdp: rec.pc.localDescription.sdp }) };
  };
  C.stop = function () {
    for (const rec of [...C.peers.values()]) { try { rec.dc && rec.dc.close(); rec.pc.close(); } catch {} }
    C.peers.clear(); C.presence.clear(); C.on = false; C.host = false; base = null; stamps.clear();
    renderBar(); paintPresence();
  };
  C.kick = (rec) => { try { rec.dc.close(); } catch {} };

  // ---------- local change feed ----------
  bus.on('changed', () => {
    if (!C.on || !base) return;
    const ops = diff(base, ed.doc);
    base = clone(ed.doc);
    if (!ops.length) return;
    for (const rec of C.peers.values()) if (rec.ready) sendOps(rec, ops);
  });

  // ---------- presence ----------
  let lastPres = 0;
  document.addEventListener('pointermove', (ev) => {
    if (!C.on || C.peers.size === 0) return;
    const now = performance.now();
    if (now - lastPres < 60 || !ed.stageEl()) return;
    const r = ed.stageEl().getBoundingClientRect();
    if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) return;
    lastPres = now;
    const p = ed.toSlide(ev);
    const msg = { t: 'pres', id: C.me.id, slide: ed.slide().id, x: Math.round(p.x), y: Math.round(p.y) };
    for (const rec of C.peers.values()) if (rec.ready) sendRaw(rec, msg);
  });
  function paintPresence() {
    const st = ed.stageEl && ed.stageEl();
    if (!st) return;
    let layer = st.querySelector('.presence');
    if (!layer) { layer = h('div', { class: 'presence' }); st.append(layer); }
    layer.replaceChildren();
    const cur = ed.slide().id, now = Date.now();
    for (const [id, p] of C.presence) {
      if (now - p.t > 8000) { C.presence.delete(id); continue; }
      if (p.slide !== cur || !Number.isFinite(p.x)) continue;
      layer.append(h('div', { class: 'peer-cursor', style: { transform: `translate(${p.x}px,${p.y}px) scale(${1 / ed.scale})`, '--c': p.color } }, h('i', {}), h('span', {}, p.name)));
    }
  }
  bus.on('drawn', paintPresence);
  setInterval(paintPresence, 2000);

  // ---------- top-bar participants ----------
  function renderBar() {
    const bar = $('#collab-bar');
    if (!bar) return;
    bar.replaceChildren();
    const btn = h('button', { class: 'share-btn' + (C.on ? ' live' : ''), title: C.on ? 'Collaboration session' : 'Share and collaborate', onclick: () => S.ui.run('collab.dialog') });
    if (C.on) {
      const list = [...C.roster.values()];
      list.slice(0, 5).forEach((p) => btn.append(h('span', { class: 'avatar', style: { background: p.color }, title: p.name + (p.id === C.me.id ? ' (you)' : '') }, (p.name[0] || '?').toUpperCase())));
      btn.append(h('span', {}, C.peers.size ? ' Live' : ' Waiting'));
    } else btn.append('Share');
    bar.append(btn);
  }
  C.renderBar = renderBar;
  window.addEventListener('beforeunload', () => C.on && C.stop());
})(window.S);
