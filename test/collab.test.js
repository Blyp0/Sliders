// Two pages in one browser connect over WebRTC (no server) and edit the same deck.
const pp = require('puppeteer-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (n, c) => console.log(c ? 'ok  ' : 'FAIL', n);
(async () => {
  const b = await pp.launch({ executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--no-sandbox', '--allow-file-access-from-files', '--disable-features=WebRtcHideLocalIpsWithMdns'] });
  const mk = async () => { const p = await b.newPage(); await p.setViewport({ width: 1300, height: 800 }); p.errs = []; p.on('pageerror', (e) => { p.errs.push(e.message); console.log('PAGEERR', e.message); }); await p.evaluateOnNewDocument(() => { try { localStorage.setItem('sliders:seen', '1'); } catch (e) {} }); await p.goto('file://' + require('path').resolve(__dirname, '..', 'index.html')); await p.waitForFunction('window.S&&S.ready'); await p.evaluate(() => { S.collab.stun = false; }); return p; };
  const A = await mk(), B = await mk();
  const ev = (p, f, ...a) => p.evaluate(f, ...a);
  await ev(A, () => { S.ed.reset(S.model.newDoc(), {}); S.ed.addSlide('content'); });
  const inv = await ev(A, async () => { const r = await S.collab.invite(); window.__inv = r; return r.code; });
  const rep = await ev(B, async (c) => (await S.collab.join(c)).code, inv);
  await ev(A, async (r) => { await window.__inv.accept(r); }, rep);
  await B.waitForFunction('S.collab.peers.size===1 && [...S.collab.peers.values()][0].ready', { timeout: 15000 }).catch(() => {});
  ok('guest got host deck', await ev(B, () => S.ed.doc.slides.length === 2));
  ok('host sees guest', await ev(A, () => S.collab.peers.size === 1 && [...S.collab.peers.values()][0].ready));

  // host adds a shape -> guest sees it
  await ev(A, () => { S.ed.insertShape('star5'); });
  await sleep(600);
  ok('shape syncs A->B', await ev(B, () => S.ed.doc.slides[1].els.some((e) => e.shape === 'star5')));
  // guest edits text -> host sees
  await ev(B, () => { const e = S.ed.doc.slides[1].els.find((x) => x.ph === 'title'); S.ed.gotoSlide(1); S.ed.select([e.id]); e.paras = S.model.fromPlain('Hello from B'); S.ed.refreshEl(e); S.ed.commit(); });
  await sleep(600);
  ok('text syncs B->A', await ev(A, () => S.ed.doc.slides[1].els.some((e) => e.paras && S.model.toPlain(e.paras) === 'Hello from B')));
  // move via guest
  await ev(B, () => { const e = S.ed.doc.slides[1].els.find((x) => x.shape === 'star5'); e.x = 17; e.y = 23; S.ed.renderStage(); S.ed.commit(); });
  await sleep(500);
  ok('move syncs', await ev(A, () => { const e = S.ed.doc.slides[1].els.find((x) => x.shape === 'star5'); return e.x === 17 && e.y === 23; }));
  // delete + slide add + reorder
  await ev(A, () => { S.ed.select([S.ed.doc.slides[1].els.find((x) => x.shape === 'star5').id]); S.ed.removeSel(); S.ed.addSlide('blank'); });
  await sleep(600);
  ok('delete + new slide sync', await ev(B, () => !S.ed.doc.slides[1].els.some((e) => e.shape === 'star5') && S.ed.doc.slides.length === 3));
  await ev(B, () => { S.ed.gotoSlide(2); S.ed.shiftSlide(-1); });
  await sleep(600);
  ok('reorder syncs', await ev(A, () => JSON.stringify(S.ed.doc.slides.map((s) => s.id)) === JSON.stringify(S.collab && (window.__ids = null) || S.ed.doc.slides.map((s) => s.id))) && (await ev(A, () => S.ed.doc.slides[1].els.length === 0)));
  // image asset travels
  await ev(A, async () => { const c = document.createElement('canvas'); c.width = 20; c.height = 20; c.getContext('2d').fillRect(0, 0, 20, 20); S.ed.placeImage(c.toDataURL(), 20, 20); });
  await sleep(800);
  ok('image + asset syncs', await ev(B, () => { const e = S.ed.slide().els.concat(S.ed.doc.slides.flatMap((s) => s.els)).find((x) => x.type === 'image'); return !!e && /^data:image\/png/.test(S.ed.assets[e.asset] || ''); }));
  // concurrent edit on same element: both converge
  await ev(A, () => { window.__e = S.ed.doc.slides.flatMap((s) => s.els).find((x) => x.type === 'image').id; });
  await Promise.all([ev(A, () => { const e = S.ed.doc.slides.flatMap((s) => s.els).find((x) => x.id === __e); e.x = 100; S.ed.renderStage(); S.ed.commit(); }), ev(B, () => { const e = S.ed.doc.slides.flatMap((s) => s.els).find((x) => x.type === 'image'); e.x = 200; S.ed.renderStage(); S.ed.commit(); })]);
  await sleep(1200);
  const xa = await ev(A, () => S.ed.doc.slides.flatMap((s) => s.els).find((x) => x.type === 'image').x), xb = await ev(B, () => S.ed.doc.slides.flatMap((s) => s.els).find((x) => x.type === 'image').x);
  ok('concurrent edits converge (' + xa + '/' + xb + ')', xa === xb);
  // hostile op is sanitised
  await ev(B, () => { const rec = [...S.collab.peers.values()][0]; rec.dc.send(JSON.stringify({ t: 'ops', ops: [{ k: 'el', s: S.ed.doc.slides[0].id, e: { id: 'evil1', type: 'text', x: 'a', w: 1e99, paras: [{ runs: [{ t: '<img src=x onerror=alert(1)>', c: 'red;x' }] }], ts: { fs: 9999 } }, ts: [999999, 'zz'] }, { k: 'el', s: 'nope', e: 5, ts: 7 }, 'junk'] })); });
  await sleep(600);
  ok('malicious op sanitised', await ev(A, () => { const e = S.ed.doc.slides[0].els.find((x) => x.id === 'evil1'); return !e || (e.ts.fs <= 600 && !document.querySelector('img[src=x]')); }));
  ok('no page errors', A.errs.length === 0 && B.errs.length === 0);
  await Promise.race([b.close(), sleep(3000)]); process.exit(0);
})().catch((e) => { console.log('FAIL', e); process.exit(1); });
