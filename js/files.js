// Persistence and I/O: IndexedDB library + autosave + version history, file save/open, PPTX/PDF/PNG/HTML/Markdown export.
(function (S) {
  const { $, $$, h, bus, toast, download, uid, clone } = S;
  const ed = S.ed, ui = S.ui, M = S.model;
  const F = (S.files = { id: null, dirtyFile: false });

  // ---------- IndexedDB ----------
  let dbp = null;
  const db = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open('sliders', 1);
    r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('docs', { keyPath: 'id' }); d.createObjectStore('versions', { keyPath: 'vid', autoIncrement: true }).createIndex('doc', 'doc'); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  const idb = (store, mode, fn) => db().then((d) => new Promise((res, rej) => { const t = d.transaction(store, mode); let out; try { out = fn(t.objectStore(store)); } catch (e) { return rej(e); } t.oncomplete = () => res(out && 'result' in out ? out.result : out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }));

  const payload = () => ({ doc: ed.doc, assets: ed.assets });
  F.usedAssets = () => { const out = {}; for (const s of ed.doc.slides) { M.walk(s.els, (e) => { if (e.asset && ed.assets[e.asset]) out[e.asset] = ed.assets[e.asset]; }); if (s.bg.img && ed.assets[s.bg.img]) out[s.bg.img] = ed.assets[s.bg.img]; } return out; };
  F.serialize = () => serialize();
  const serialize = () => JSON.stringify({ format: 'sliders', version: 2, doc: ed.doc, assets: F.usedAssets() });

  let timer = 0, lastVersion = 0;
  F.setState = (t) => { const n = $('#save-state'); if (n) n.textContent = t; };
  F.autosave = function () {
    F.setState('Saving\u2026');
    clearTimeout(timer);
    timer = setTimeout(async () => {
      try {
        const rec = { id: F.id, title: ed.doc.title, updated: Date.now(), slides: ed.doc.slides.length, doc: ed.doc, assets: ed.assets };
        await idb('docs', 'readwrite', (s) => s.put(rec));
        localStorage.setItem('sliders:current', F.id);
        if (Date.now() - lastVersion > 5 * 60 * 1000) { lastVersion = Date.now(); await idb('versions', 'readwrite', (s) => s.add({ doc: F.id, ts: Date.now(), data: JSON.stringify(ed.doc) })); trimVersions(); }
        F.setState('Saved in browser');
      } catch (err) { F.setState('Not saved'); toast('Autosave failed (' + (err && err.name) + '). Use File \u203A Save to keep a copy.'); }
    }, 700);
  };
  async function trimVersions() {
    const all = await idb('versions', 'readonly', (s) => s.index('doc').getAll(F.id));
    if (all.length > 30) await idb('versions', 'readwrite', (s) => { all.sort((a, b) => a.ts - b.ts).slice(0, all.length - 30).forEach((v) => s.delete(v.vid)); });
  }
  bus.on('changed', () => { F.dirtyFile = true; F.autosave(); });

  F.load = async function () {
    let rec = null;
    try { const id = localStorage.getItem('sliders:current'); if (id) rec = await idb('docs', 'readonly', (s) => s.get(id)); } catch {}
    if (rec) {
      try { const n = M.normalize({ doc: rec.doc, assets: rec.assets }); F.id = rec.id; return n; } catch {}
    }
    try { // v1 localStorage autosave migration
      const raw = localStorage.getItem('sliders:autosave');
      if (raw) { const n = M.normalize(JSON.parse(raw)); F.id = uid(); return n; }
    } catch {}
    F.id = uid();
    return { doc: M.newDoc(), assets: {} };
  };

  F.newDoc = function () {
    S.templateDialog((doc) => { F.id = uid(); lastVersion = 0; $('#title').value = doc.title; ed.reset(doc, {}); F.autosave(); });
  };
  F.open = function (doc, assets, fileName) {
    F.id = uid(); lastVersion = 0;
    ed.reset(doc, assets);
    $('#title').value = doc.title;
    F.autosave();
  };

  // ---------- file open / save ----------
  F.saveFile = () => { download(new Blob([serialize()], { type: 'application/json' }), fileName('.sliders.json')); F.dirtyFile = false; toast('Saved ' + fileName('.sliders.json'), 1800); };
  const fileName = (ext) => (ed.doc.title.replace(/[^\w\- ]+/g, '').trim() || 'presentation') + ext;
  F.openFile = async function (file) {
    try {
      const name = file.name.replace(/\.(sliders\.json|json|sliders|pptx|html)$/i, '');
      if (/\.pptx$/i.test(file.name) || file.type.includes('presentation')) {
        toast('Importing PowerPoint\u2026', 6000);
        const r = await S.pptxImport.importPptx(await file.arrayBuffer());
        r.doc.title = name;
        F.open(r.doc, r.assets);
        const sk = Object.entries(r.report.skipped);
        toast(`Imported ${r.doc.slides.length} slides.` + (sk.length ? ' Not supported yet: ' + sk.map(([k, n]) => `${k} (${n})`).join(', ') : ''), sk.length ? 8000 : 2500);
        return;
      }
      let text = await file.text();
      if (/\.html?$/i.test(file.name)) { const m = /<script type="application\/json" id="sliders-doc">([\s\S]*?)<\/script>/.exec(text); if (!m) throw new Error('This HTML file was not exported from Sliders'); text = m[1].replace(/<\\\//g, '</'); }
      const n = M.normalize(JSON.parse(text));
      F.open(n.doc, n.assets);
    } catch (err) { toast('Could not open file: ' + err.message, 6000); }
  };

  // ---------- rasterising helpers ----------
  const loadImg = (u) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('image decode failed')); i.src = u; });
  async function svgToPng(svgText, w, hh, scale = 2) {
    const img = await loadImg('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgText));
    const c = document.createElement('canvas');
    c.width = Math.round(w * scale); c.height = Math.round(hh * scale);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/png');
  }
  const dataToBytes = (url) => { const bin = atob(url.split(',')[1]); const b = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i); return b; };

  async function slidePng(i, scale = 2) {
    const node = S.render.slide(ed.doc, ed.doc.slides[i], ed.assets, { index: i });
    const xml = new XMLSerializer().serializeToString(node);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${960 * scale}" height="${540 * scale}" viewBox="0 0 960 540"><foreignObject width="960" height="540"><style>${S.render.css}</style>${xml}</foreignObject></svg>`;
    return svgToPng(svg, 960, 540, scale);
  }
  F.exportPng = async function (all) {
    try {
      S.rich.finish();
      if (!all) { download(new Blob([dataToBytes(await slidePng(ed.cur))], { type: 'image/png' }), fileName(`-slide${ed.cur + 1}.png`)); return; }
      toast('Rendering slides\u2026', 8000);
      const files = [];
      for (let i = 0; i < ed.doc.slides.length; i++) files.push({ name: `slide-${String(i + 1).padStart(2, '0')}.png`, data: dataToBytes(await slidePng(i)) });
      download(new Blob([S.Zip.zip(files)], { type: 'application/zip' }), fileName('-slides.zip'));
      toast('Done', 1500);
    } catch (err) { toast('PNG export failed: ' + err.message + '. Try File \u203A Export \u203A PDF instead.', 6000); }
  };

  // ---------- PPTX ----------
  F.pptxBytes = async function () {
    S.rich.finish();
    const raster = {}, used = F.usedAssets();
    for (const [id, url] of Object.entries(used)) if (!/^data:image\/(png|jpeg|gif);/.test(url)) { const img = await loadImg(url); const c = document.createElement('canvas'); c.width = img.naturalWidth || 800; c.height = img.naturalHeight || 600; c.getContext('2d').drawImage(img, 0, 0); raster[id] = c.toDataURL('image/png'); }
    for (const s of ed.doc.slides) {
      const charts = []; M.walk(s.els, (e) => e.type === 'chart' && charts.push(e));
      for (const e of charts) {
        const node = S.charts.render(e, ed.doc);
        node.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        raster[e.id] = await svgToPng(new XMLSerializer().serializeToString(node), e.w, e.h, 2);
      }
    }
    return S.Pptx.buildPptx({ title: ed.doc.title, slides: ed.doc.slides, footer: ed.doc.footer, themeObj: M.themeOf(ed.doc) }, used, raster);
  };
  F.exportPptx = async function () {
    try {
      toast('Building PowerPoint file\u2026', 8000);
      const bytes = await F.pptxBytes();
      download(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' }), fileName('.pptx'));
      toast('Exported ' + fileName('.pptx'), 2500);
    } catch (err) { console.error(err); toast('PPTX export failed: ' + err.message, 6000); }
  };

  // ---------- PDF (print) ----------
  F.exportPdf = function () {
    S.rich.finish();
    const root = $('#print-root');
    root.replaceChildren(...ed.doc.slides.filter((s) => !s.hidden).map((s) => S.render.slide(ed.doc, s, ed.assets, { index: ed.doc.slides.indexOf(s) })));
    window.addEventListener('afterprint', () => root.replaceChildren(), { once: true });
    toast('In the print dialog choose "Save as PDF" and turn off headers and footers.', 5000);
    setTimeout(() => window.print(), 400);
  };

  // ---------- HTML ----------
  F.htmlString = function () {
    S.rich.finish();
    const slides = ed.doc.slides.filter((s) => !s.hidden).map((s) => {
      const i = ed.doc.slides.indexOf(s);
      return `<section class="s">${new XMLSerializer().serializeToString(S.render.slide(ed.doc, s, ed.assets, { index: i }))}</section>`;
    }).join('\n');
    const data = serialize().replace(/<\//g, '<\\/');
    const player = `(function(){var s=[].slice.call(document.querySelectorAll('.s')),i=0,W=960,H=540;function fit(){var k=Math.min(innerWidth/W,innerHeight/H);document.documentElement.style.setProperty('--k',k)}function go(n){i=Math.max(0,Math.min(s.length-1,n));s.forEach(function(e,j){e.className='s'+(j===i?' on':'')});location.hash=i+1;document.getElementById('c').textContent=(i+1)+' / '+s.length}addEventListener('resize',fit);addEventListener('keydown',function(e){var k=e.key;if(['ArrowRight','ArrowDown','PageDown',' ','Enter'].indexOf(k)>=0)go(i+1);else if(['ArrowLeft','ArrowUp','PageUp','Backspace'].indexOf(k)>=0)go(i-1);else if(k==='Home')go(0);else if(k==='End')go(s.length-1);else if(k==='f'||k==='F'){document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()}else return;e.preventDefault()});document.addEventListener('click',function(e){if(e.target.closest('a'))return;go(e.clientX<innerWidth/4?i-1:i+1)});var x0=null;addEventListener('touchstart',function(e){x0=e.touches[0].clientX});addEventListener('touchend',function(e){if(x0==null)return;var d=e.changedTouches[0].clientX-x0;if(Math.abs(d)>40)go(d<0?i+1:i-1);x0=null});fit();go((parseInt(location.hash.slice(1),10)||1)-1)})();`;
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${S.esc(ed.doc.title)}</title><style>html,body{margin:0;height:100%;background:#000;overflow:hidden}.s{display:none;position:absolute;left:50%;top:50%;width:960px;height:540px;transform:translate(-50%,-50%) scale(var(--k,1));transform-origin:50% 50%}.s.on{display:block}#c{position:fixed;right:12px;bottom:8px;color:#fff;opacity:.5;font:12px sans-serif}${S.render.css}</style></head><body>${slides}<div id="c"></div><script type="application/json" id="sliders-doc">${data}</script><script>${player}</script></body></html>`;
    return html;
  };
  F.exportHtml = () => download(new Blob([F.htmlString()], { type: 'text/html' }), fileName('.html'));

  // ---------- Markdown ----------
  F.exportMarkdown = function () {
    const md = ed.doc.slides.map((s, i) => {
      const title = s.els.find((e) => e.ph === 'title');
      const body = s.els.filter((e) => e !== title && e.paras);
      let t = `${i ? '## ' : '# '}${title ? M.plainOf(title).replace(/\n/g, ' ') : 'Slide ' + (i + 1)}\n`;
      for (const e of body) t += '\n' + e.paras.map((p) => { const x = p.runs.map((r) => r.t).join(''); return p.bu ? `${'  '.repeat(p.lv)}${p.bu === 'num' ? '1.' : '-'} ${x}` : x; }).join('\n') + '\n';
      if (s.notes) t += '\n' + s.notes.split('\n').map((l) => '> ' + l).join('\n') + '\n';
      return t;
    }).join('\n---\n\n');
    download(new Blob([md], { type: 'text/markdown' }), fileName('.md'));
  };

  // ---------- library + history ----------
  F.libraryDialog = async function () {
    const docs = (await idb('docs', 'readonly', (s) => s.getAll())).sort((a, b) => b.updated - a.updated);
    const box = h('div', { class: 'lib' });
    const draw = () => box.replaceChildren(...(docs.length ? docs.map((r) => {
      let thumb;
      try { const n = M.normalize({ doc: r.doc, assets: r.assets }); const sn = S.render.slide(n.doc, n.doc.slides[0], n.assets, {}); thumb = h('div', { class: 'lib-thumb' }, sn); } catch { thumb = h('div', { class: 'lib-thumb' }); }
      return h('div', { class: 'lib-item' + (r.id === F.id ? ' cur' : '') }, thumb, h('div', { class: 'lib-meta' }, h('b', {}, r.title || 'Untitled'), h('span', { class: 'muted' }, `${r.slides} slides \u00B7 ${new Date(r.updated).toLocaleString()}`),
        h('div', { class: 'btnrow' }, h('button', { onclick: async () => { if (r.id !== F.id) { try { const n = M.normalize({ doc: r.doc, assets: r.assets }); F.id = r.id; ed.reset(n.doc, n.assets); $('#title').value = n.doc.title; localStorage.setItem('sliders:current', F.id); } catch { toast('Could not open that presentation'); } } d.close(); } }, r.id === F.id ? 'Current' : 'Open'),
          h('button', { class: 'danger', disabled: r.id === F.id, onclick: async () => { if (!confirm(`Delete "${r.title}" from this browser? This cannot be undone.`)) return; await idb('docs', 'readwrite', (s) => s.delete(r.id)); docs.splice(docs.indexOf(r), 1); draw(); } }, 'Delete'))));
    }) : [h('p', { class: 'muted' }, 'Nothing saved yet.')]));
    draw();
    const d = ui.dialog({ title: 'Saved presentations (stored in this browser)', wide: true, body: box, buttons: [['Close']] });
  };
  F.historyDialog = async function () {
    const all = (await idb('versions', 'readonly', (s) => s.index('doc').getAll(F.id))).sort((a, b) => b.ts - a.ts);
    const box = h('div', { class: 'lib' });
    box.append(...(all.length ? all.map((v) => {
      let n; try { n = M.normalize({ doc: JSON.parse(v.data), assets: Object.fromEntries(Object.entries(ed.assets)) }); } catch { return null; }
      return h('div', { class: 'lib-item' }, h('div', { class: 'lib-thumb' }, S.render.slide(n.doc, n.doc.slides[0], n.assets, {})), h('div', { class: 'lib-meta' }, h('b', {}, new Date(v.ts).toLocaleString()), h('span', { class: 'muted' }, `${n.doc.slides.length} slides`),
        h('div', { class: 'btnrow' }, h('button', { onclick: () => { const r = M.normalize({ doc: JSON.parse(v.data), assets: ed.assets }); Object.assign(ed.assets, r.assets); ed.doc = r.doc; ed.cur = 0; ed.slideSel = new Set([0]); ed.sel = []; ed.renderAll(); ed.commit(); $('#title').value = ed.doc.title; d.close(); toast('Version restored (undo to go back)'); } }, 'Restore'))));
    }).filter(Boolean) : [h('p', { class: 'muted' }, 'Versions are saved automatically every few minutes while you edit.')]));
    const d = ui.dialog({ title: 'Version history', wide: true, body: box });
  };

  F.takeVersion = async () => { lastVersion = Date.now(); await idb('versions', 'readwrite', (s) => s.add({ doc: F.id, ts: Date.now(), data: JSON.stringify(ed.doc) })); };
})(window.S);
