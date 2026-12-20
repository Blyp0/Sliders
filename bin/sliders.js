#!/usr/bin/env node
// Headless Sliders: build, check, render and export presentations from JSON specs.
// Uses the same code as the editor (via headless Chrome), so output is identical to the app.
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const images = require('./images');
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' };
const HELP = `sliders <command> <input> [options]

Commands
  build    <spec.json|deck.sliders.json|deck.pptx> -o <out>   write .pptx .pdf .html .sliders.json (repeatable -o);
                                                            add --sheet f.png to also write a contact sheet (build + check + preview in one go)
  check    <input>                                          lint only; exit 1 if any error-level issue
  outline  <input>                                          text outline with positions of every element
  render   <input> --png <dir> [--scale 2] [--sheet f.png]  PNG per slide, optional contact sheet
  schema                                                    allowed layouts, themes, shapes, charts, animations
  images   "<query>" [-n 5] [--orientation wide|tall|square] [--dir assets]
                                                            find free, openly licensed photos; downloads them and prints
                                                            JSON with file path, author, licence and a ready "source" entry
Options
  --no-fit      do not auto-shrink overflowing text
  --json        machine-readable output (build/check)
  --chrome <p>  Chrome binary (or env CHROME)
Spec reference: docs/SPEC.md
Image "src" may be a file path, http(s) URL, data: URL, or "search:<query>" (auto-picks a free photo and cites it).`;

function args(argv) {
  const a = { _: [], o: [] };
  for (let i = 0; i < argv.length; i++) {
    const v = argv[i];
    if (v === '-o' || v === '--out') a.o.push(argv[++i]);
    else if (v === '-n') a.n = argv[++i];
    else if (v.startsWith('--')) { const k = v.slice(2); if (['no-fit', 'json'].includes(k)) a[k] = true; else a[k] = argv[++i]; }
    else a._.push(v);
  }
  return a;
}
const chromePath = (a) => {
  const c = [a.chrome, process.env.CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'].filter(Boolean);
  const p = c.find((x) => fs.existsSync(x));
  if (!p) { console.error('Chrome not found. Set CHROME=/path/to/chrome'); process.exit(2); }
  return p;
};

async function resolveImages(spec, base) {
  const used = new Set();
  spec.sources = spec.sources || {};
  for (const s of spec.slides || []) for (const e of s.elements || []) {
    if (e.type !== 'image' || typeof e.src !== 'string' || e.src.startsWith('data:')) continue;
    let buf, ext;
    const q = /^search:(.+)$/i.exec(e.src);
    if (q) {
      const hits = await images.search(q[1].trim(), { n: 5, orientation: e.orientation });
      const hit = hits.find((h) => !used.has(h.url));
      if (!hit) throw new Error(`image search "${q[1].trim()}": no free image found; try other words`);
      used.add(hit.url);
      ({ buf, ext } = await images.fetchImage(hit));
      let key = 'img-' + images.slug(q[1]); for (let i = 2; spec.sources[key]; i++) key = `img-${images.slug(q[1])}-${i}`;
      spec.sources[key] = images.toSource(hit);
      e.cite = [...(e.cite || []), key];
      if (!e.alt) e.alt = hit.title;
      console.error(`image "${q[1].trim()}": ${hit.title} by ${hit.author || 'unknown'} (${hit.license}, ${hit.provider})`);
    } else if (/^https?:/i.test(e.src)) {
      const r = await fetch(e.src);
      if (!r.ok) throw new Error(`image ${e.src}: HTTP ${r.status}`);
      buf = Buffer.from(await r.arrayBuffer());
      ext = (r.headers.get('content-type') || '').split(';')[0].split('/')[1] || '';
      if (ext === 'svg+xml') ext = 'svg';
    } else {
      const f = path.resolve(base, e.src);
      buf = fs.readFileSync(f); ext = path.extname(f).slice(1).toLowerCase();
    }
    if (ext === 'jpeg') ext = 'jpg';
    const mime = MIME[ext] || MIME[ext === 'jpg' ? 'jpeg' : ext];
    if (!mime) throw new Error(`image ${e.src}: unsupported type "${ext}" (png, jpg, gif, webp, svg)`);
    if (buf.length > 15e6) throw new Error(`image ${e.src}: larger than 15 MB`);
    e.src = `data:${mime};base64,${buf.toString('base64')}`;
  }
}

async function open(a) {
  const pp = require('puppeteer-core');
  const browser = await pp.launch({ executablePath: chromePath(a), headless: true, args: ['--no-sandbox', '--allow-file-access-from-files'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: +a.scale || 1 });
  await page.evaluateOnNewDocument(() => { try { localStorage.setItem('sliders:seen', '1'); } catch (e) {} });
  page.on('pageerror', (e) => console.error('page error:', e.message));
  await page.goto('file://' + path.join(ROOT, 'index.html'));
  await page.waitForFunction('window.S&&S.ready', { timeout: 15000 });
  return { browser, page };
}

// Load any supported input into the editor; returns warnings/issues when built from a spec.
async function load(page, file, a) {
  const abs = path.resolve(file);
  if (!fs.existsSync(abs)) throw new Error('no such file: ' + file);
  if (/\.pptx$/i.test(abs)) {
    const b64 = fs.readFileSync(abs).toString('base64');
    await page.evaluate(async (b64) => { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); const r = await S.pptxImport.importPptx(u.buffer); S.files.open(r.doc, r.assets); }, b64);
    return { warnings: [], fixes: [], issues: await page.evaluate(() => S.spec.lint(S.ed.doc, S.ed.assets)) };
  }
  const json = JSON.parse(fs.readFileSync(abs, 'utf8'));
  if (json.format === 'sliders') {
    await page.evaluate((j) => { const n = S.model.normalize(j); S.files.open(n.doc, n.assets); }, json);
    return { warnings: [], fixes: [], issues: await page.evaluate(() => S.spec.lint(S.ed.doc, S.ed.assets)) };
  }
  await resolveImages(json, path.dirname(abs));
  return page.evaluate(async (spec, fit) => { const r = await S.spec.open(spec, { fit }); return { warnings: r.warnings, fixes: r.fixes, issues: r.issues }; }, json, !a['no-fit']);
}

const b64 = (s) => Buffer.from(s, 'base64');
async function exportTo(page, out) {
  const ext = path.extname(out).toLowerCase();
  if (out.toLowerCase().endsWith('.sliders.json') || ext === '.json') fs.writeFileSync(out, await page.evaluate(() => S.files.serialize()));
  else if (ext === '.pptx') fs.writeFileSync(out, b64(await page.evaluate(async () => { const u = await S.files.pptxBytes(); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); })));
  else if (ext === '.html') fs.writeFileSync(out, await page.evaluate(() => S.files.htmlString()));
  else if (ext === '.pdf') {
    await page.evaluate(() => { S.rich.finish(); const r = document.getElementById('print-root'); r.replaceChildren(...S.ed.doc.slides.filter((s) => !s.hidden).map((s) => S.render.slide(S.ed.doc, s, S.ed.assets, { index: S.ed.doc.slides.indexOf(s) }))); });
    fs.writeFileSync(out, await page.pdf({ width: '960px', height: '540px', printBackground: true, preferCSSPageSize: true }));
  } else throw new Error('unknown output type "' + ext + '" (use .pptx .pdf .html .sliders.json)');
}

async function renderPngs(page, dir, a) {
  fs.mkdirSync(dir, { recursive: true });
  const n = await page.evaluate(() => S.ed.doc.slides.length), files = [];
  await page.evaluate(() => { document.body.innerHTML = '<div id="rr" style="position:fixed;left:0;top:0;background:#fff"></div>'; });
  for (let i = 0; i < n; i++) {
    await page.evaluate((i) => { const r = document.getElementById('rr'); r.replaceChildren(S.render.slide(S.ed.doc, S.ed.doc.slides[i], S.ed.assets, { index: i })); }, i);
    const f = path.join(dir, `slide-${String(i + 1).padStart(2, '0')}.png`);
    await page.screenshot({ path: f, clip: { x: 0, y: 0, width: 960, height: 540 } });
    files.push(f);
  }
  if (a.sheet) {
    const cols = Math.min(3, n), rows = Math.ceil(n / cols), k = 0.5;
    await page.setViewport({ width: Math.ceil(cols * (960 * k + 12) + 12), height: Math.ceil(rows * (540 * k + 12) + 12), deviceScaleFactor: +a.scale || 1 });
    await page.evaluate((cols, k) => {
      const r = document.getElementById('rr'); r.style.cssText = `position:fixed;left:0;top:0;padding:12px;display:grid;grid-template-columns:repeat(${cols},${960 * k}px);gap:12px;background:#777`;
      r.replaceChildren(...S.ed.doc.slides.map((s, i) => { const w = document.createElement('div'); w.style.cssText = `width:${960 * k}px;height:${540 * k}px;position:relative;overflow:hidden;outline:1px solid #000`; const sl = S.render.slide(S.ed.doc, s, S.ed.assets, { index: i }); sl.style.cssText += `;transform:scale(${k});transform-origin:0 0;position:absolute`; w.append(sl); return w; }));
    }, cols, k);
    await page.screenshot({ path: a.sheet });
  }
  return files;
}

function report(res, a) {
  const errs = res.issues.filter((i) => i.severity === 'error');
  if (a.json) return;
  for (const w of res.warnings) console.error('warning:', w);
  for (const f of res.fixes.slice(0, 40)) console.error(`auto-fit: slide ${f.slide} ${f.fix}`);
  for (const i of res.issues) console.error(`${i.severity}: slide ${i.slide} [${i.code}] ${i.msg}`);
  console.error(`${errs.length} error(s), ${res.issues.length - errs.length} warning(s)`);
}

(async () => {
  const a = args(process.argv.slice(2)), cmd = a._[0];
  if (!cmd || cmd === 'help' || cmd === '--help') return console.log(HELP);
  if (cmd === 'schema') { const { page, browser } = await open(a); console.log(JSON.stringify(await page.evaluate(() => S.spec.schema), null, 2)); return browser.close(); }
  if (cmd === 'images') {
    const query = a._.slice(1).join(' ');
    if (!query) { console.error(HELP); process.exit(2); }
    try {
      const n = Math.min(12, +a.n || 5), dir = path.resolve(a.dir || 'assets'), hits = await images.search(query, { n, orientation: a.orientation });
      if (!hits.length) throw new Error(`no free images for "${query}"; try other words`);
      const out = [];
      for (const [i, h] of hits.entries()) {
        try { out.push({ file: await images.download(h, dir, `${images.slug(query)}-${i + 1}`), title: h.title, author: h.author, license: h.license, width: h.width, height: h.height, page: h.page, source: images.toSource(h) }); }
        catch (e) { console.error('skipped:', e.message); }
      }
      console.log(JSON.stringify(out, null, 2));
    } catch (e) { console.error('error:', e.message); process.exit(2); }
    process.exit(0);
  }
  const input = a._[1];
  if (!input) { console.error(HELP); process.exit(2); }
  const { browser, page } = await open(a);
  let code = 0;
  try {
    const res = await load(page, input, a);
    if (cmd === 'outline') console.log(await page.evaluate(() => S.spec.outline(S.ed.doc)));
    else if (cmd === 'check' || cmd === 'build' || cmd === 'render') {
      if (cmd === 'build') { if (!a.o.length) throw new Error('build needs -o <output file>'); for (const o of a.o) { await exportTo(page, path.resolve(o)); console.error('wrote', o); } }
      if (cmd === 'render' || (cmd === 'build' && a.sheet)) { if (!a.png && !a.sheet) throw new Error('render needs --png <dir> and/or --sheet <file>'); const files = await renderPngs(page, path.resolve(a.png || path.join(path.dirname(path.resolve(a.sheet)), 'slides')), a); files.forEach((f) => console.error('wrote', f)); if (a.sheet) console.error('wrote', a.sheet); }
      report(res, a);
      if (a.json) console.log(JSON.stringify(res, null, 2));
      if (res.issues.some((i) => i.severity === 'error')) code = 1;
    } else { console.error('unknown command', cmd); code = 2; }
  } catch (e) { console.error('error:', e.message); code = 2; }
  await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 3000))]);
  process.exit(code);
})();
