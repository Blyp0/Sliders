// Peer-to-peer collaboration over WebRTC. Full mesh: every participant connects to every other, nobody is "the host",
// and anyone can leave without ending the session.
//
// Joining: a room code (random id + AES key) travels in the invite link's #fragment, so it is never sent to any server.
// Peers find each other through an end-to-end encrypted signalling channel on the public MQTT brokers (HiveMQ, EMQX) (the relay only
// ever sees random ciphertext; document data goes straight browser to browser). A manual copy/paste code mode remains
// for offline use.
//
// Sync: per-object last-writer-wins with Lamport clocks. Local commits are diffed against the last synced state and
// sent as small ops; remote ops are validated (model.sanitize*) before touching the document and are forwarded to
// other peers (gossip) so a partially connected mesh still converges. Reconnecting peers exchange full state.
// Undo/redo is per person: it replays the inverse of your own changes only.
(function (S) {
  const { $, h, bus, uid, toast, clone } = S;
  const ed = S.ed, M = S.model;
  const C = (S.collab = { on: false, synced: false, peers: new Map(), links: new Map(), me: null, room: null, roster: new Map(), presence: new Map(), cfg: { stun: true, turn: '' } });
  try { Object.assign(C.cfg, JSON.parse(localStorage.getItem('sliders:collab') || '{}')); } catch {}
  C.saveCfg = () => { try { localStorage.setItem('sliders:collab', JSON.stringify(C.cfg)); } catch {} };
  const COLORS = ['#e8590c', '#2f9e44', '#7048e8', '#c2255c', '#0c8599', '#f08c00', '#1971c2', '#5c940d'];
  const ASSET_OK = /^data:image\/(png|jpeg|gif|webp|svg\+xml);base64,/;
  const BROKERS = ['wss://broker.hivemq.com:8884/mqtt', 'wss://broker.emqx.io:8084/mqtt'];

  // ---------- codec / crypto ----------
  const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const unb64 = (t) => { const s = atob(t.replace(/-/g, '+').replace(/_/g, '/')); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
  const deflate = async (str) => new Uint8Array(await new Response(new Blob([str]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
  const inflate = async (u8) => new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
  C.pack = async (obj) => b64(await deflate(JSON.stringify(obj)));
  C.unpack = async (code) => JSON.parse(await inflate(unb64(code.trim().replace(/^.*#(join|reply)=/, ''))));
  const aesKey = (raw) => crypto.subtle.importKey('raw', unb64(raw), 'AES-GCM', false, ['encrypt', 'decrypt']);
  async function seal(key, obj) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, await deflate(JSON.stringify(obj))));
    const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12);
    return b64(out);
  }
  async function unseal(key, s) {
    const u = unb64(s);
    return JSON.parse(await inflate(new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(0, 12) }, key, u.slice(12)))));
  }
  const ROOM_RE = /^([\w-]{22})\.([\w-]{22})$/;
  C.parseRoom = (t) => { const m = ROOM_RE.exec(String(t || '').trim().replace(/^.*#room=/, '')); return m ? m[0] : null; };

  // ---------- clocks / stamps ----------
  let lamport = 0, base = null;
  const stamps = new Map(), tombs = new Map();
  const ZERO = [0, ''];
  const newer = (a, b) => !b || a[0] > b[0] || (a[0] === b[0] && a[1] > b[1]);
  const tick = () => [++lamport, C.me.id];
  const slideById = (d, id) => d.slides.find((s) => s.id === id);
  const metaOfSlide = (s) => ({ id: s.id, bg: s.bg, notes: s.notes, hidden: s.hidden, layout: s.layout, trans: s.trans });
  const docMeta = (d) => ({ title: d.title, theme: d.theme, ct: d.ct, footer: d.footer });
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const keyOf = (op) => ({ doc: 'doc', smeta: 'smeta:' + (op.d && op.d.id), el: 'el:' + (op.e && op.e.id), eldel: 'el:' + op.id, elorder: 'elorder:' + op.s, sdel: 'slide:' + op.id, order: 'order' }[op.k]);

  // ---------- diff: local change -> ops (+ inverse ops for per-person undo) ----------
  function diff(prev, cur) {
    const ops = [], inv = [], tail = [];
    const put = (op, iv, late) => { const key = keyOf(op), ts = tick(); stamps.set(key, ts); if (op.k === 'eldel' || op.k === 'sdel') tombs.set(key, { ...op, ts }); else if (op.k === 'el') tombs.delete(key); ops.push({ ...op, ts }); (late ? tail : inv).push(...[].concat(iv || [])); };
    if (!same(docMeta(prev), docMeta(cur))) put({ k: 'doc', d: docMeta(cur) }, { k: 'doc', d: docMeta(prev) });
    const pIds = prev.slides.map((s) => s.id), cIds = cur.slides.map((s) => s.id);
    for (const s of cur.slides) {
      const old = slideById(prev, s.id);
      if (!old) {
        put({ k: 'smeta', d: metaOfSlide(s) }, { k: 'sdel', id: s.id });
        for (const e of s.els) put({ k: 'el', s: s.id, e }, null);
        put({ k: 'elorder', s: s.id, ids: s.els.map((e) => e.id) }, null);
        continue;
      }
      if (!same(metaOfSlide(old), metaOfSlide(s))) put({ k: 'smeta', d: metaOfSlide(s) }, { k: 'smeta', d: metaOfSlide(old) });
      const oldEls = new Map(old.els.map((e) => [e.id, e])), curIds = new Set(s.els.map((e) => e.id));
      for (const e of s.els) { const o = oldEls.get(e.id); if (!o) put({ k: 'el', s: s.id, e }, { k: 'eldel', s: s.id, id: e.id }); else if (!same(o, e)) put({ k: 'el', s: s.id, e }, { k: 'el', s: s.id, e: o }); }
      for (const o of old.els) if (!curIds.has(o.id)) put({ k: 'eldel', s: s.id, id: o.id }, { k: 'el', s: s.id, e: o });
      if (!same(old.els.map((e) => e.id), s.els.map((e) => e.id))) put({ k: 'elorder', s: s.id, ids: s.els.map((e) => e.id) }, { k: 'elorder', s: s.id, ids: old.els.map((e) => e.id) }, true);
    }
    for (const o of prev.slides) if (!cIds.includes(o.id)) put({ k: 'sdel', id: o.id }, [{ k: 'smeta', d: metaOfSlide(o) }, ...o.els.map((e) => ({ k: 'el', s: o.id, e })), { k: 'elorder', s: o.id, ids: o.els.map((e) => e.id) }]);
    if (!same(pIds, cIds)) put({ k: 'order', ids: cIds }, { k: 'order', ids: pIds }, true);
    // inverse list: undo applies it reversed, with the order ops (in `tail`) applied last
    return { ops, inv: [...tail, ...inv] };
  }

  // full state as ops (used when peers (re)connect). Un-edited objects carry a zero stamp so any real edit wins.
  function fullOps() {
    const ops = [], st = (k) => stamps.get(k) || ZERO, d = ed.doc;
    ops.push({ k: 'doc', d: docMeta(d), ts: st('doc') });
    for (const s of d.slides) {
      ops.push({ k: 'smeta', d: metaOfSlide(s), ts: st('smeta:' + s.id) });
      for (const e of s.els) ops.push({ k: 'el', s: s.id, e, ts: st('el:' + e.id) });
      ops.push({ k: 'elorder', s: s.id, ids: s.els.map((e) => e.id), ts: st('elorder:' + s.id) });
    }
    ops.push({ k: 'order', ids: d.slides.map((s) => s.id), ts: st('order') });
    for (const t of tombs.values()) ops.push(t);
    return ops;
  }

  // ---------- apply remote ops ----------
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
        const s = slideById(d, sl.id);
        if (!s) d.slides.push({ ...sl, els: [] }); else Object.assign(s, { bg: sl.bg, notes: sl.notes, hidden: sl.hidden, layout: sl.layout, trans: sl.trans });
        break;
      }
      case 'el': {
        const s = slideById(d, op.s), e = M.sanitizeEl(op.e, d, lookup);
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
  const afterDocChange = (keepSel) => {
    const curId = ed.slide() && ed.slide().id;
    const i = ed.doc.slides.findIndex((s) => s.id === curId);
    ed.cur = i >= 0 ? i : Math.min(ed.cur, ed.doc.slides.length - 1);
    ed.slideSel = new Set([ed.cur]);
    ed.sel = keepSel.filter((id) => ed.find(id));
    ed.renderAll();
    $('#title').value = ed.doc.title;
  };
  let queue = [];
  function applyRemote(ops, incomingAssets, from) {
    const lookup = assetsFor(incomingAssets), selIds = ed.sel.slice(), accepted = [];
    for (const op of ops) {
      if (!op || typeof op !== 'object' || !Array.isArray(op.ts) || typeof op.ts[0] !== 'number' || typeof op.ts[1] !== 'string') continue;
      const key = keyOf(op);
      if (!key || /undefined/.test(key)) continue;
      lamport = Math.max(lamport, op.ts[0]);
      if (!newer(op.ts, stamps.get(key))) continue;
      const sid = op.k === 'el' || op.k === 'eldel' || op.k === 'elorder' ? op.s : op.k === 'smeta' ? op.d && op.d.id : null;
      if (sid && tombs.has('slide:' + sid) && newer(tombs.get('slide:' + sid).ts, op.ts)) continue; // slide was deleted after this edit
      stamps.set(key, op.ts);
      if (op.k === 'eldel' || op.k === 'sdel') tombs.set(key, op); else if (op.k === 'el') tombs.delete(key);
      try { applyTo(base, op, lookup); applyTo(ed.doc, op, lookup); accepted.push(op); } catch (err) { console.warn('bad op', err); }
    }
    if (!accepted.length) return;
    ed.hist[ed.hi] = JSON.stringify(ed.doc);
    afterDocChange(selIds);
    S.files.autosave();
    for (const rec of C.peers.values()) if (rec !== from && rec.ready) sendOps(rec, accepted); // gossip
  }
  const flush = () => { if (queue.length && !ed.isBusy()) { const q = queue; queue = []; q.forEach(([ops, a, from]) => applyRemote(ops, a, from)); } };
  setInterval(flush, 250);

  // ---------- data channel transport ----------
  function sendRaw(rec, msg) {
    rec.q = rec.q.then(async () => {
      const dc = rec.dc;
      if (!dc || dc.readyState !== 'open') return;
      const s = JSON.stringify(msg), N = 14000;
      const parts = s.length <= N ? [s] : (() => { const id = uid(), n = Math.ceil(s.length / N); return Array.from({ length: n }, (_, i) => JSON.stringify({ c: id, i, n, d: s.slice(i * N, (i + 1) * N) })); })();
      for (const part of parts) {
        while (dc.bufferedAmount > 1.5e6) await new Promise((r) => { dc.bufferedAmountLowThreshold = 3e5; dc.addEventListener('bufferedamountlow', r, { once: true }); });
        dc.send(part);
      }
    }).catch(() => {});
  }
  const needAssets = (rec, els) => {
    const out = {};
    const scan = (e) => { if (e.asset && ed.assets[e.asset] && !rec.known.has(e.asset)) out[e.asset] = ed.assets[e.asset]; if (e.kids) e.kids.forEach(scan); };
    els.forEach(scan);
    Object.keys(out).forEach((id) => rec.known.add(id));
    return out;
  };
  const opsEls = (ops) => ops.flatMap((o) => (o.e ? [o.e] : o.d && o.d.bg && o.d.bg.img ? [{ asset: o.d.bg.img }] : []));
  function sendOps(rec, ops) { if (ops.length) sendRaw(rec, { t: 'ops', ops, assets: needAssets(rec, opsEls(ops)) }); }
  const hello = (rec) => sendRaw(rec, { t: 'hello', id: C.me.id, name: C.me.name, color: C.me.color, synced: C.synced, wantSnap: !C.synced });

  function onMessage(rec, raw) {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (m.c) {
      rec.parts = rec.parts || {};
      if (!Number.isInteger(m.i) || !Number.isInteger(m.n) || m.i < 0 || m.i >= m.n || m.n > 5000 || typeof m.d !== 'string') return;
      const p = (rec.parts[m.c] = rec.parts[m.c] || { n: m.n, got: 0, d: [] });
      if (!p.d[m.i]) { p.d[m.i] = m.d; p.got++; }
      if (p.got === p.n) { delete rec.parts[m.c]; onMessage(rec, p.d.join('')); }
      return;
    }
    if (m.t === 'hello') {
      const id = String(m.id || '').slice(0, 20);
      if (!/^[\w-]{3,20}$/.test(id) || id === C.me.id) return;
      rec.info = { id, name: String(m.name || 'Guest').slice(0, 30), color: COLORS.includes(m.color) ? m.color : COLORS[0] };
      rec.peerId = id;
      const first = !rec.ready;
      rec.ready = true;
      rec.known = new Set();
      C.roster.set(id, rec.info);
      if (first) toast(rec.info.name + ' joined', 2000);
      if (m.wantSnap && C.synced) { rec.known = new Set(Object.keys(ed.assets)); sendRaw(rec, { t: 'snap', doc: ed.doc, assets: ed.assets, stamps: [...stamps], tombs: [...tombs], clock: lamport }); }
      else if (m.synced && C.synced) sendOps(rec, fullOps()); // reconnect / mesh formation: merge by LWW
      if (first) C.onPeerOpen && C.onPeerOpen(rec);
      renderBar();
    } else if (m.t === 'snap' && !C.synced && rec.ready) {
      const n = M.sanitizeDoc({ doc: m.doc, assets: m.assets });
      stamps.clear(); tombs.clear();
      (Array.isArray(m.stamps) ? m.stamps : []).forEach(([k, v]) => Array.isArray(v) && typeof v[0] === 'number' && typeof v[1] === 'string' && stamps.set(String(k), v));
      (Array.isArray(m.tombs) ? m.tombs : []).forEach(([k, v]) => v && Array.isArray(v.ts) && tombs.set(String(k), v));
      lamport = Math.max(lamport, +m.clock || 0);
      base = null; // opening the shared deck must not be diffed against the previous local one
      S.files.open(n.doc, n.assets);
      $('#title').value = ed.doc.title;
      base = clone(ed.doc);
      C.synced = true;
      rec.known = new Set(Object.keys(ed.assets));
      undoStack = []; redoStack = [];
      for (const r of C.peers.values()) if (r !== rec && r.ready) hello(r); // tell everyone we are now a full participant
      const pend = pending; pending = [];
      pend.forEach(([ops, a, from]) => applyRemote(ops, a, from));
      C.joined && C.joined();
      renderBar();
    } else if (m.t === 'ops' && rec.ready) {
      if (!Array.isArray(m.ops)) return;
      const ops = m.ops.slice(0, 20000);
      assetsFor(m.assets);
      if (!C.synced) { pending.push([ops, m.assets, rec]); return; }
      queue.push([ops, m.assets, rec]);
      flush();
    } else if (m.t === 'pres' && rec.ready && rec.info) {
      C.presence.set(rec.info.id, { ...rec.info, slide: String(m.slide), x: +m.x, y: +m.y, t: Date.now() });
      paintPresence();
    }
  }
  let pending = [];

  // ---------- peer connections ----------
  const iceServers = () => {
    const l = [];
    if (C.cfg.stun) l.push({ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] });
    try { const t = JSON.parse(C.cfg.turn || '[]'); (Array.isArray(t) ? t : [t]).forEach((x) => x && x.urls && l.push({ urls: x.urls, username: x.username, credential: x.credential })); } catch {}
    return l;
  };
  function mkRec() {
    const pc = new RTCPeerConnection({ iceServers: iceServers() });
    const rec = { id: uid(), pc, dc: null, q: Promise.resolve(), ready: false, opened: false, info: null, known: new Set(), peerId: null };
    pc.onconnectionstatechange = () => { if (['failed', 'closed'].includes(pc.connectionState)) drop(rec); else if (pc.connectionState === 'disconnected') setTimeout(() => pc.connectionState === 'disconnected' && drop(rec), 6000); };
    setTimeout(() => { if (!rec.opened) drop(rec); }, 30000); // handshake watchdog
    return rec;
  }
  function wire(rec, dc) {
    rec.dc = dc;
    dc.onopen = () => { rec.opened = true; C.peers.set(rec.id, rec); hello(rec); renderBar(); };
    dc.onmessage = (ev) => onMessage(rec, ev.data);
    dc.onclose = () => drop(rec);
  }
  function drop(rec) {
    if (rec.dropped) return;
    rec.dropped = true;
    try { rec.pc.close(); } catch {}
    C.peers.delete(rec.id);
    if (rec.peerId && C.links.get(rec.peerId) === rec) { C.links.delete(rec.peerId); C.greeted.delete(rec.peerId); }
    if (rec.info) { C.presence.delete(rec.info.id); C.roster.delete(rec.info.id); if (C.on) toast(rec.info.name + ' left', 2000); }
    renderBar(); paintPresence();
  }
  const waitIce = (pc) => new Promise((res) => { if (pc.iceGatheringState === 'complete') return res(); const t = setTimeout(res, 5000); pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); res(); } }); });
  C.greeted = new Set();

  function start(synced) {
    if (C.on) return;
    let name = ''; try { name = localStorage.getItem('sliders:name') || ''; } catch {}
    C.me = C.me || { id: uid(), name: name || 'Guest ' + Math.floor(Math.random() * 90 + 10), color: COLORS[Math.floor(Math.random() * COLORS.length)] };
    C.on = true; C.synced = synced; base = synced ? clone(ed.doc) : null; pending = []; undoStack = []; redoStack = [];
    stamps.clear(); tombs.clear();
    C.roster = new Map([[C.me.id, C.me]]);
  }
  C.setName = (n) => { C.me = C.me || { id: uid(), name: 'Guest', color: COLORS[0] }; C.me.name = n.trim().slice(0, 30) || C.me.name; try { localStorage.setItem('sliders:name', C.me.name); } catch {} C.roster.set(C.me.id, C.me); };

  // ----- manual code mode (no internet relay) -----
  C.invite = async function () {
    start(true);
    const rec = mkRec();
    wire(rec, rec.pc.createDataChannel('sliders'));
    await rec.pc.setLocalDescription(await rec.pc.createOffer());
    await waitIce(rec.pc);
    const code = await C.pack({ v: 1, sdp: rec.pc.localDescription.sdp, name: C.me.name });
    return { rec, code, accept: async (reply) => { const r = await C.unpack(reply); if (r.v !== 1 || typeof r.sdp !== 'string') throw new Error('That is not a reply code'); await rec.pc.setRemoteDescription({ type: 'answer', sdp: r.sdp }); } };
  };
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

  // ----- room mode (encrypted signalling via public MQTT brokers) -----
  // Minimal MQTT 3.1.1 client (QoS 0) over WebSocket: just enough to publish/subscribe one topic.
  function mqtt(topic, onMsg, onState) {
    const te = new TextEncoder(), td = new TextDecoder();
    const str = (x) => { const b = te.encode(x); return [b.length >> 8, b.length & 255, ...b]; };
    const rl = (n) => { const o = []; do { let d = n % 128; n = Math.floor(n / 128); if (n) d |= 128; o.push(d); } while (n); return o; };
    const pkt = (t, body) => { const b = body instanceof Uint8Array ? body : Uint8Array.from(body); return Uint8Array.from([t, ...rl(b.length), ...b]); };
    const cl = { ws: null, open: false, closed: false, bi: 0, retry: 0 };
    const connect = () => {
      if (cl.closed) return;
      let ws;
      try { ws = new WebSocket(BROKERS[cl.bi % BROKERS.length], 'mqtt'); } catch { return later(); }
      ws.binaryType = 'arraybuffer'; cl.ws = ws;
      const cid = 'sl' + uid();
      ws.onopen = () => ws.send(pkt(0x10, [...str('MQTT'), 4, 2, 0, 60, ...str(cid)]));
      ws.onmessage = (ev) => {
        const b = new Uint8Array(ev.data);
        for (let i = 0; i < b.length;) {
          let len = 0, mul = 1, j = i + 1, d;
          do { d = b[j++]; len += (d & 127) * mul; mul *= 128; } while (d & 128 && j < b.length);
          const type = b[i] >> 4, body = b.subarray(j, j + len);
          if (type === 2) { if (body[1] !== 0) return ws.close(); ws.send(pkt(0x82, [0, 1, ...str(topic), 0])); }
          else if (type === 9) { cl.open = true; cl.retry = 0; onState(true); clearInterval(cl.ping); cl.ping = setInterval(() => ws.readyState === 1 && ws.send(Uint8Array.of(0xc0, 0)), 30000); }
          else if (type === 3) { const tl = (body[0] << 8) | body[1], qos = (b[i] >> 1) & 3; let off = 2 + tl + (qos ? 2 : 0); try { onMsg(td.decode(body.subarray(off))); } catch {} }
          i = j + len;
        }
      };
      ws.onclose = ws.onerror = () => { if (cl.ws !== ws) return; cl.ws = null; if (cl.open) { cl.open = false; onState(false); } clearInterval(cl.ping); cl.bi++; later(); };
    };
    const later = () => { if (!cl.closed) setTimeout(connect, Math.min(1000 * 2 ** cl.retry++, 15000)); };
    cl.publish = (msg) => new Promise((res, rej) => {
      const t0 = Date.now(), try_ = () => { if (cl.open && cl.ws && cl.ws.readyState === 1) { cl.ws.send(pkt(0x30, [...str(topic), ...te.encode(msg)])); res(); } else if (Date.now() - t0 > 15000) rej(new Error('relay unreachable')); else setTimeout(try_, 300); };
      try_();
    });
    cl.close = () => { cl.closed = true; clearInterval(cl.ping); try { cl.ws && cl.ws.close(); } catch {} };
    connect();
    return cl;
  }
  async function publish(obj) {
    const r = C.room;
    if (r && r.mq) await r.mq.publish(await seal(r.key, { ...obj, from: C.me.id, ts: Date.now() }));
  }
  const sendHello = () => publish({ k: 'hello', to: '*' }).catch(() => {});
  async function onSignal(p) {
    if (!C.on || !C.room || !p || typeof p.from !== 'string' || !/^[\w-]{3,20}$/.test(p.from) || p.from === C.me.id) return;
    if (p.to !== '*' && p.to !== C.me.id) return;
    if (typeof p.ts !== 'number' || Date.now() - p.ts > 120000 || p.ts - Date.now() > 120000) return;
    try {
      if (p.k === 'hello') {
        if (C.links.has(p.from)) return;
        if (C.me.id < p.from) dial(p.from); // the lower id always makes the offer, so offers never collide
        else if (!C.greeted.has(p.from)) { C.greeted.add(p.from); sendHello(); }
      } else if (p.k === 'offer' && typeof p.sdp === 'string' && p.sdp.length < 30000 && typeof p.sid === 'string') {
        if (C.links.has(p.from)) return;
        const rec = mkRec(); rec.peerId = p.from; rec.sid = p.sid; C.links.set(p.from, rec);
        rec.pc.ondatachannel = (ev) => wire(rec, ev.channel);
        await rec.pc.setRemoteDescription({ type: 'offer', sdp: p.sdp });
        await rec.pc.setLocalDescription(await rec.pc.createAnswer());
        await waitIce(rec.pc);
        publish({ k: 'answer', to: p.from, sid: p.sid, sdp: rec.pc.localDescription.sdp }).catch(() => {});
      } else if (p.k === 'answer' && typeof p.sdp === 'string' && p.sdp.length < 30000) {
        const rec = C.links.get(p.from);
        if (rec && rec.sid === p.sid && rec.pc.signalingState === 'have-local-offer') await rec.pc.setRemoteDescription({ type: 'answer', sdp: p.sdp });
      }
    } catch (err) { console.warn('signal', err); }
  }
  async function dial(id) {
    const rec = mkRec(); rec.peerId = id; rec.sid = uid(); C.links.set(id, rec);
    wire(rec, rec.pc.createDataChannel('sliders'));
    try {
      await rec.pc.setLocalDescription(await rec.pc.createOffer());
      await waitIce(rec.pc);
      await publish({ k: 'offer', to: id, sid: rec.sid, sdp: rec.pc.localDescription.sdp });
    } catch { drop(rec); }
  }
  async function startRoom(code, creator) {
    if (!(window.crypto && crypto.subtle)) throw new Error('Secure browser features are unavailable here. Open Sliders from https:// or a local file.');
    start(creator);
    const m = ROOM_RE.exec(code);
    C.room = { id: m[1], topic: 'sliders/' + m[1], key: await aesKey(m[2]), code, online: false };
    const room = C.room;
    room.mq = mqtt(room.topic, async (t) => { try { onSignal(await unseal(room.key, t)); } catch { /* not ours / tampered */ } }, (on) => { room.online = on; if (on) sendHello(); renderBar(); });
    C.hb = setInterval(sendHello, 20000); // also lets people who drop and return find us again
    renderBar();
  }
  C.createRoom = async () => { const code = b64(crypto.getRandomValues(new Uint8Array(16))) + '.' + b64(crypto.getRandomValues(new Uint8Array(16))); await startRoom(code, true); return code; };
  C.joinRoom = async (t) => { const code = C.parseRoom(t); if (!code) throw new Error('That is not a room code'); await startRoom(code, false); return code; };
  C.link = () => (C.room ? location.href.split('#')[0] + '#room=' + C.room.code : '');

  C.stop = function () {
    clearInterval(C.hb);
    if (C.room && C.room.mq) C.room.mq.close();
    for (const rec of [...C.peers.values(), ...C.links.values()]) { try { rec.dc && rec.dc.close(); rec.pc.close(); } catch {} }
    C.peers.clear(); C.links.clear(); C.greeted.clear(); C.presence.clear(); C.roster = new Map();
    C.on = false; C.synced = false; C.room = null; base = null; pending = []; queue = []; stamps.clear(); tombs.clear(); undoStack = []; redoStack = [];
    renderBar(); paintPresence(); bus.emit('history');
  };

  // ---------- local change feed + per-person undo ----------
  let undoStack = [], redoStack = [], replaying = false;
  const strip = (op) => { const { ts, ...r } = op; return r; };
  bus.on('changed', () => {
    if (!C.on || !C.synced || !base) return;
    const { ops, inv } = diff(base, ed.doc);
    base = clone(ed.doc);
    if (!ops.length) return;
    if (!replaying) { undoStack.push({ inv, redo: ops.map(strip) }); if (undoStack.length > 200) undoStack.shift(); redoStack = []; }
    for (const rec of C.peers.values()) if (rec.ready) sendOps(rec, ops);
  });
  function replay(list) {
    replaying = true;
    try {
      const lookup = assetsFor({}), selIds = ed.sel.slice();
      for (const op of list) { try { applyTo(ed.doc, op, lookup); } catch (err) { console.warn('replay', err); } }
      afterDocChange(selIds);
      ed.commit();
    } finally { replaying = false; }
    bus.emit('history');
  }
  const inCollab = () => C.on && C.synced;
  const orig = { undo: ed.undo, redo: ed.redo, canUndo: ed.canUndo, canRedo: ed.canRedo };
  ed.undo = () => { if (!inCollab()) return orig.undo(); S.rich.finish(); const e = undoStack.pop(); if (!e) return; redoStack.push(e); replay([...e.inv].reverse()); };
  ed.redo = () => { if (!inCollab()) return orig.redo(); S.rich.finish(); const e = redoStack.pop(); if (!e) return; undoStack.push(e); replay(e.redo); };
  ed.canUndo = () => (inCollab() ? undoStack.length > 0 : orig.canUndo());
  ed.canRedo = () => (inCollab() ? redoStack.length > 0 : orig.canRedo());
  C._undoDepth = () => [undoStack.length, redoStack.length];

  // ---------- presence ----------
  let lastPres = 0;
  document.addEventListener('pointermove', (ev) => {
    if (!C.on || !C.synced || C.peers.size === 0 || !ed.stageEl()) return;
    const now = performance.now();
    if (now - lastPres < 60) return;
    const r = ed.stageEl().getBoundingClientRect();
    if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) return;
    lastPres = now;
    const p = ed.toSlide(ev), msg = { t: 'pres', slide: ed.slide().id, x: Math.round(p.x), y: Math.round(p.y) };
    for (const rec of C.peers.values()) if (rec.ready) sendRaw(rec, msg);
  });
  function paintPresence() {
    const st = ed.stageEl && ed.stageEl();
    if (!st) return;
    let layer = st.querySelector('.presence');
    if (!layer) { layer = h('div', { class: 'presence' }); st.append(layer); }
    layer.replaceChildren();
    if (!ed.slide()) return;
    const cur = ed.slide().id, now = Date.now();
    for (const [id, p] of C.presence) {
      if (now - p.t > 8000) { C.presence.delete(id); continue; }
      if (p.slide !== cur || !Number.isFinite(p.x)) continue;
      layer.append(h('div', { class: 'peer-cursor', style: { transform: `translate(${p.x}px,${p.y}px) scale(${1 / ed.scale})`, '--c': p.color } }, h('i', {}), h('span', {}, p.name)));
    }
  }
  bus.on('drawn', paintPresence);
  setInterval(paintPresence, 2000);

  // ---------- top bar ----------
  function renderBar() {
    const bar = $('#collab-bar');
    if (!bar) return;
    bar.replaceChildren();
    const btn = h('button', { class: 'share-btn' + (C.on ? ' live' : ''), title: C.on ? 'Collaboration session' : 'Share and collaborate', onclick: () => S.ui.run('collab.dialog') });
    if (C.on) {
      [...C.roster.values()].slice(0, 5).forEach((p) => btn.append(h('span', { class: 'avatar', style: { background: p.color }, title: p.name + (p.id === C.me.id ? ' (you)' : '') }, (p.name[0] || '?').toUpperCase())));
      btn.append(h('span', {}, C.peers.size ? ' Live' : C.room && !C.room.online ? ' Offline' : ' Waiting'));
    } else btn.append('Share');
    bar.append(btn);
    bus.emit('collab-ui');
  }
  C.renderBar = renderBar;
  window.addEventListener('beforeunload', () => C.on && C.stop());
})(window.S);
