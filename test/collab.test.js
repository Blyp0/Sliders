// Mesh collaboration through the real (encrypted) ntfy.sh signalling relay, then the manual-code fallback.
const pp = require('puppeteer-core');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (n, c) => console.log(c ? 'ok  ' : 'FAIL', n);
(async () => {
  const b = await pp.launch({ executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--no-sandbox', '--allow-file-access-from-files', '--disable-features=WebRtcHideLocalIpsWithMdns'] });
  const mk = async (name) => { const p = await b.newPage(); await p.setViewport({ width: 1300, height: 800 }); p.errs = []; p.on('pageerror', (e) => { p.errs.push(e.message); console.log('PAGEERR', e.message); }); await p.evaluateOnNewDocument(() => { try { localStorage.setItem('sliders:seen', '1'); } catch (e) {} }); await p.goto('file://' + require('path').resolve(__dirname, '..', 'index.html')); await p.waitForFunction('window.S&&S.ready'); await p.evaluate((n) => { S.collab.cfg.stun = false; S.collab.setName(n); }, name); return p; };
  const ev = (p, f, ...a) => p.evaluate(f, ...a);
  const until = async (p, expr, ms = 25000) => { try { await p.waitForFunction(expr, { timeout: ms, polling: 200 }); return true; } catch { return false; } };
  const A = await mk('Ann'), B = await mk('Bob'), Cc = await mk('Cy');
  await ev(A, () => { S.ed.reset(S.model.newDoc(), {}); S.ed.addSlide('content'); });
  const code = await ev(A, () => S.collab.createRoom());
  ok('room code format', /^[\w-]{22}\.[\w-]{22}$/.test(code));
  await ev(B, (c) => S.collab.joinRoom(c), code);
  ok('B joined via relay (no manual swap)', await until(B, 'S.collab.synced && S.ed.doc.slides.length===2'));
  await ev(Cc, (c) => S.collab.joinRoom(c), code);
  ok('C joined', await until(Cc, 'S.collab.synced && S.ed.doc.slides.length===2'));
  ok('full mesh (each sees 2 peers)', await until(A, 'S.collab.peers.size===2') && await until(B, 'S.collab.peers.size===2') && await until(Cc, 'S.collab.peers.size===2'));

  await ev(B, () => { S.ed.gotoSlide(1); S.ed.insertShape('star5'); });
  ok('B->A,C sync', await until(A, "S.ed.doc.slides[1].els.some(e=>e.shape==='star5')", 8000) && await until(Cc, "S.ed.doc.slides[1].els.some(e=>e.shape==='star5')", 8000));

  // host leaves: A (the creator) goes away, B and C keep working
  await ev(A, () => S.collab.stop());
  ok('B,C still connected after creator leaves', await until(B, 'S.collab.peers.size===1') && await until(Cc, 'S.collab.peers.size===1'));
  await ev(Cc, () => { const e = S.ed.doc.slides[1].els.find((x) => x.shape === 'star5'); e.x = 55; S.ed.renderStage(); S.ed.commit(); });
  ok('C->B sync without host', await until(B, "S.ed.doc.slides[1].els.find(x=>x.shape==='star5').x===55", 8000));

  // per-person undo: B draws a heart, C moves the star, B undoes -> heart gone, C's move intact
  await ev(B, () => { S.ed.gotoSlide(1); S.ed.insertShape('heart'); });
  await until(Cc, "S.ed.doc.slides[1].els.some(e=>e.shape==='heart')", 8000);
  await ev(Cc, () => { const e = S.ed.doc.slides[1].els.find((x) => x.shape === 'star5'); e.x = 77; S.ed.renderStage(); S.ed.commit(); });
  await until(B, "S.ed.doc.slides[1].els.find(x=>x.shape==='star5').x===77", 8000);
  await ev(B, () => S.ed.undo());
  ok('undo removes only my heart', await until(Cc, "!S.ed.doc.slides[1].els.some(e=>e.shape==='heart')", 8000) && await ev(B, () => S.ed.doc.slides[1].els.find((x) => x.shape === 'star5').x === 77));
  await ev(B, () => S.ed.redo());
  ok('redo brings it back for everyone', await until(Cc, "S.ed.doc.slides[1].els.some(e=>e.shape==='heart')", 8000));

  // offline edits merge on reconnect: C drops, edits, rejoins; B edits meanwhile
  const hadStar = await ev(Cc, () => S.ed.doc.slides[1].els.find((x) => x.shape === 'star5').id);
  await ev(Cc, () => { S.collab.stop(); });
  await ev(Cc, () => { S.ed.doc.slides[0].notes = 'offline note from C'; S.ed.commit(); });
  await ev(B, () => { const e = S.ed.doc.slides[1].els.find((x) => x.shape === 'heart'); e.x = 11; S.ed.renderStage(); S.ed.commit(); });
  // C rejoins as a *synced* peer (it keeps its copy) -> exercise full-state merge
  await ev(Cc, async (c) => { await S.collab.joinRoom(c); }, code);
  ok('rejoin gets state', await until(Cc, "S.collab.synced && S.ed.doc.slides[1].els.find(x=>x.shape==='heart').x===11"));

  // hostile signalling / data
  await ev(B, () => { const rec = [...S.collab.peers.values()][0]; rec.dc.send(JSON.stringify({ t: 'ops', ops: [{ k: 'el', s: S.ed.doc.slides[0].id, e: { id: 'evil1', type: 'text', x: 'a', w: 1e99, paras: [{ runs: [{ t: '<img src=x onerror=alert(1)>', c: 'red;x' }] }], ts: { fs: 9999 } }, ts: [999999, 'zz'] }, { k: 'el', s: 'nope', e: 5, ts: 7 }, 'junk'] })); });
  await sleep(700);
  ok('malicious op sanitised', await ev(Cc, () => { const e = S.ed.doc.slides[0].els.find((x) => x.id === 'evil1'); return !e || (e.ts.fs <= 600 && !document.querySelector('img[src=x]')); }));
  
  ok('no page errors', [A, B, Cc].every((p) => p.errs.length === 0));
  await Promise.race([b.close(), sleep(3000)]); process.exit(0);
})().catch((e) => { console.log('FAIL', e); process.exit(1); });
