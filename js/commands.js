// Every user-facing command (menus, toolbar, shortcuts and the command palette all share these).
(function (S) {
  const { $, $$, h, bus, clamp, toast, clone } = S;
  const ed = S.ed, ui = S.ui, M = S.model;
  const D = ui.def;
  const { has, el1 } = ui;
  const tableSel = () => ed.sel.length === 1 && el1() && el1().type === 'table';
  const hasSlide = () => true;

  // ----- File (implemented in files.js) -----
  D('file.new', 'New presentation', 'Mod+Alt+N', () => S.files.newDoc(), { global: true });
  D('file.open', 'Open file\u2026', 'Mod+O', () => $('#file-open').click(), { global: true });
  D('file.sample', 'Sample presentation', null, () => { if (confirm('Replace the open presentation with the sample deck? (The current one stays in Saved presentations.)')) S.files.open(S.sample(), {}); });
  D('file.library', 'Saved presentations\u2026', null, () => S.files.libraryDialog());
  D('file.save', 'Save to file (.sliders.json)', 'Mod+S', () => S.files.saveFile(), { global: true });
  D('file.pptx', 'PowerPoint (.pptx)', null, () => S.files.exportPptx());
  D('file.pdf', 'PDF (print dialog)', 'Mod+P', () => S.files.exportPdf(), { global: true });
  D('file.png', 'Current slide as PNG', null, () => S.files.exportPng(false));
  D('file.pngall', 'All slides as PNG (zip)', null, () => S.files.exportPng(true));
  D('file.html', 'Standalone web page (.html)', null, () => S.files.exportHtml());
  D('file.md', 'Outline (Markdown)', null, () => S.files.exportMarkdown());
  D('file.print', 'Print handouts\u2026', null, () => S.files.exportPdf());
  D('file.history', 'Version history\u2026', null, () => S.files.historyDialog());

  // ----- Edit -----
  D('edit.undo', 'Undo', 'Mod+Z', () => ed.undo(), { enabled: () => ed.canUndo() });
  D('edit.redo', 'Redo', 'Mod+Shift+Z|Mod+Y', () => ed.redo(), { enabled: () => ed.canRedo() });
  D('edit.cut', 'Cut', 'Mod+X', () => ed.copySel(true), { enabled: has });
  D('edit.copy', 'Copy', 'Mod+C', () => ed.copySel(false), { enabled: has });
  D('edit.paste', 'Paste', 'Mod+V', async () => {
    try { const t = await navigator.clipboard.readText(); if (t.startsWith('sliders-clip:')) return t === 'sliders-clip:local' ? ed.pasteClip() : ed.pasteClip(JSON.parse(t.slice(13))); if (ed.clip) return ed.pasteClip(); } catch {}
    if (ed.clip) ed.pasteClip(); else toast('Use Ctrl/\u2318+V to paste from the system clipboard.');
  }, { hidden: false, noKey: true });
  cmdsNoKey('edit.paste');
  D('edit.duplicate', 'Duplicate', 'Mod+D', () => (has() ? ed.duplicateSel() : ed.dupSlides()));
  D('edit.delete', 'Delete', null, () => (has() ? ed.removeSel() : ed.delSlides()));
  D('edit.selectAll', 'Select all', 'Mod+A', () => ed.select(ed.slide().els.map((e) => e.id)));
  D('edit.find', 'Find and replace\u2026', 'Mod+F|Mod+H', () => ui.findDialog(), { global: true });
  function cmdsNoKey(id) { ui.cmds[id].keys = null; } // Ctrl+V is handled by the paste event

  // ----- View -----
  const zoomTo = (f) => ed.setZoom(clamp((ed.zoom === 'fit' ? ed.scale : ed.zoom) * f, 0.2, 4));
  D('view.zoomIn', 'Zoom in', 'Mod+=|Mod++', () => zoomTo(1.25), { global: true });
  D('view.zoomOut', 'Zoom out', 'Mod+-', () => zoomTo(0.8), { global: true });
  D('view.fit', 'Zoom to fit', 'Mod+0', () => ed.setZoom('fit'), { global: true });
  D('view.100', 'Zoom 100%', 'Mod+1', () => ed.setZoom(1), { global: true });
  D('view.grid', 'Show grid', "Mod+'", () => { ed.grid = !ed.grid; ed.drawSel(); }, { checked: () => ed.grid });
  D('view.snap', 'Snap to guides', null, () => { ed.snap = !ed.snap; }, { checked: () => ed.snap });
  D('view.notes', 'Speaker notes', null, () => { $('.stage-col').classList.toggle('no-notes'); $('#btn-notes').classList.toggle('active', !$('.stage-col').classList.contains('no-notes')); ed.fit(); }, { checked: () => !$('.stage-col').classList.contains('no-notes') });
  D('view.dark', 'Dark interface', null, () => ui.setDark(!ui.dark()), { checked: () => ui.dark() });
  ui.dark = () => document.documentElement.dataset.ui === 'dark' || (!document.documentElement.dataset.ui && matchMedia('(prefers-color-scheme: dark)').matches);
  ui.setDark = (on) => { document.documentElement.dataset.ui = on ? 'dark' : 'light'; try { localStorage.setItem('sliders:ui', on ? 'dark' : 'light'); } catch {} };

  // ----- Present -----
  D('present.current', 'Present from this slide', 'F5', () => S.present.start(ed.cur), { global: true });
  D('present.start', 'Present from the beginning', 'Mod+Shift+Enter|Shift+F5', () => S.present.start(0), { global: true });
  D('present.presenter', 'Open presenter view (notes + timer)', null, () => S.present.start(ed.cur, { presenterView: true }));

  // ----- Insert -----
  D('insert.text', 'Text box', 'T', () => ed.setTool({ type: 'text' }), { cat: 'insert' });
  for (const s of S.shapes.list) D('insert.shape.' + s.k, s.label, null, () => ed.setTool({ type: 'shape', shape: s.k }), { cat: 'shape' });
  D('insert.line', 'Line', null, () => ed.setTool({ type: 'line' }), { cat: 'insert' });
  D('insert.arrow', 'Arrow line', null, () => ed.setTool({ type: 'arrow' }), { cat: 'insert' });
  D('insert.image', 'Image from computer\u2026', 'Mod+Shift+I', () => $('#file-image').click(), { cat: 'insert', global: true });
  D('insert.imageUrl', 'Image from URL\u2026', null, () => ui.prompt('Image from URL', 'Image address', 'https://', (u) => u.trim() && ed.addImageUrl(u.trim())), { cat: 'insert' });
  for (const [r, c] of [[2, 2], [3, 3], [4, 3], [5, 4], [6, 5]]) D(`insert.table.${r}x${c}`, `${r} \u00D7 ${c} table`, null, () => ed.insertTable(r, c), { cat: 'insert' });
  for (const k of ['column', 'bar', 'line', 'area', 'pie', 'donut', 'scatter']) D('insert.chart.' + k, k[0].toUpperCase() + k.slice(1) + ' chart', null, () => { ed.insertChart(k); }, { cat: 'insert' });
  D('insert.emoji', 'Emoji\u2026', null, () => ui.emojiDialog(), { cat: 'insert' });
  D('insert.link', 'Link\u2026', 'Mod+Shift+K', () => {
    const e = el1();
    ui.prompt('Insert link', 'Web address', 'https://', (u) => { u = u.trim(); if (u && !/^(https?:|mailto:)/i.test(u)) u = 'https://' + u; S.rich.apply('link', u || null); });
  }, { global: true, enabled: () => ui.texty() || ed.editing });
  D('insert.slideNumber', 'Slide numbers', null, () => { ed.doc.footer.num = !ed.doc.footer.num; ed.renderAll(); ed.commit(); }, { checked: () => ed.doc.footer.num });
  D('insert.footer', 'Footer text\u2026', null, () => ui.prompt('Footer text', 'Shown at the bottom-left of every slide', ed.doc.footer.text, (t) => { ed.doc.footer.text = t; ed.renderAll(); ed.commit(); }));

  // ----- Slide -----
  D('slide.new', 'New slide', 'Mod+M', () => ed.addSlide(ed.slide().layout === 'title' ? 'content' : ed.slide().layout || 'content'), { global: true });
  D('slide.dup', 'Duplicate slide', null, () => ed.dupSlides());
  D('slide.del', 'Delete slide', null, () => ed.delSlides());
  D('slide.up', 'Move slide up', 'Mod+Alt+Up', () => ed.shiftSlide(-1), { global: true });
  D('slide.down', 'Move slide down', 'Mod+Alt+Down', () => ed.shiftSlide(1), { global: true });
  D('slide.hide', 'Skip slide in presentation', null, () => ed.toggleHidden(), { checked: () => ed.slide().hidden });
  for (const [k, l] of M.LAYOUTS) D('slide.layout.' + k, l, null, () => { [...ed.slideSel].forEach((i) => M.applyLayout(ed.doc, ed.doc.slides[i], k)); ed.sel = []; ed.renderAll(); ed.commit(); }, { cat: 'layout' });
  for (const n of Object.keys(M.THEMES)) D('slide.theme.' + n, 'Theme: ' + n, null, () => ui.setTheme(n), { cat: 'theme', checked: () => ed.doc.theme === n });
  for (const k of ['none', 'fade', 'push', 'wipe', 'zoom', 'flip', 'cube']) D('slide.trans.' + k, 'Transition: ' + k, null, () => { [...ed.slideSel].forEach((i) => (ed.doc.slides[i].trans.k = k)); ed.renderSlideList(); ed.commit(); bus.emit('sel'); }, { cat: 'transition', checked: () => ed.slide().trans.k === k });
  D('slide.bg', 'Background\u2026', null, () => bus.emit('format-tab', 'slide'));

  ui.setTheme = function (name) {
    const oldP = M.palette(ed.doc), oldT = M.themeOf(ed.doc);
    ed.doc.theme = name;
    const newP = M.palette(ed.doc), newT = M.themeOf(ed.doc);
    const map = (c) => { const i = oldP.indexOf(c); return i >= 0 ? newP[i] : c; };
    const mapF = (f) => (typeof f === 'string' ? map(f) : f && f.g ? { g: f.g.map(map), a: f.a } : f);
    const font = (f) => (f === oldT.hf ? newT.hf : f === oldT.bf ? newT.bf : f);
    const fix = (e) => {
      if ('fill' in e) e.fill = mapF(e.fill);
      if (e.stroke) e.stroke = map(e.stroke);
      if (e.ts) { e.ts.c = map(e.ts.c); e.ts.ff = font(e.ts.ff); }
      if (e.paras) e.paras.forEach((p) => p.runs.forEach((r) => { if (r.c) r.c = map(r.c); if (r.hl) r.hl = map(r.hl); if (r.ff) r.ff = font(r.ff); }));
      if (e.type === 'table') { e.bc = map(e.bc); e.ac = map(e.ac); e.rows.forEach((r) => r.cells.forEach((c) => { c.fill = c.fill && map(c.fill); c.c = c.c && map(c.c); })); }
      if (e.type === 'chart') e.series.forEach((s) => (s.c = map(s.c)));
      if (e.shadow) e.shadow.c = map(e.shadow.c);
    };
    for (const s of ed.doc.slides) {
      s.bg.c = map(s.bg.c);
      if (s.bg.g) s.bg.g = s.bg.g.map(map);
      M.walk(s.els, fix);
    }
    ed.renderAll(); ed.commit();
  };

  // ----- Arrange -----
  const sel = { enabled: has };
  D('arr.front', 'Bring to front', 'Mod+Shift+]', () => ed.reorder('front'), sel);
  D('arr.fwd', 'Bring forward', 'Mod+]', () => ed.reorder('fwd'), sel);
  D('arr.back', 'Send backward', 'Mod+[', () => ed.reorder('back'), sel);
  D('arr.bottom', 'Send to back', 'Mod+Shift+[', () => ed.reorder('bottom'), sel);
  const AL = { l: 'Align left', ch: 'Align center', r: 'Align right', t: 'Align top', cv: 'Align middle', b: 'Align bottom' };
  for (const k of Object.keys(AL)) D('align.' + k, AL[k], null, () => ed.align(k), sel);
  D('dist.h', 'Distribute horizontally', null, () => ed.distribute('h'), { enabled: () => ed.sel.length > 2 });
  D('dist.v', 'Distribute vertically', null, () => ed.distribute('v'), { enabled: () => ed.sel.length > 2 });
  D('arr.group', 'Group', 'Mod+G', () => ed.group(), { enabled: () => ed.sel.length > 1 });
  D('arr.ungroup', 'Ungroup', 'Mod+Shift+G', () => ed.ungroup(), { enabled: () => ed.selEls().some((e) => e.type === 'group') });
  D('arr.flipH', 'Flip horizontally', null, () => ed.flip('h'), sel);
  D('arr.flipV', 'Flip vertically', null, () => ed.flip('v'), sel);
  D('arr.rot90', 'Rotate 90\u00B0', null, () => ed.mutate((e) => { e.rot = (e.rot + 90) % 360; }), sel);
  D('arr.lock', 'Lock / unlock position', 'Mod+Alt+L', () => ed.toggleLock(), { enabled: has, checked: () => has() && ed.selEls().every((e) => e.lock) });

  // ----- Text formatting (toolbar + shortcuts) -----
  const fmt = (k) => () => S.rich.apply(k, !(S.rich.state() || {})[k]);
  D('fmt.bold', 'Bold', 'Mod+B', fmt('b'), { global: true, enabled: () => has() || ed.editing });
  D('fmt.italic', 'Italic', 'Mod+I', fmt('i'), { global: true, enabled: () => has() || ed.editing });
  D('fmt.underline', 'Underline', 'Mod+U', fmt('u'), { global: true, enabled: () => has() || ed.editing });
  D('fmt.strike', 'Strikethrough', 'Mod+Shift+X', fmt('s'), { global: true, enabled: () => has() || ed.editing });
  for (const [k, l, key] of [['left', 'Align text left', 'Mod+Shift+L'], ['center', 'Align text center', 'Mod+Shift+E'], ['right', 'Align text right', 'Mod+Shift+R'], ['justify', 'Justify text', 'Mod+Shift+J']]) D('fmt.al.' + k, l, key, () => S.rich.apply('al', k), { global: true, enabled: () => has() || ed.editing });
  D('fmt.bullets', 'Bulleted list', 'Mod+Shift+8', () => S.rich.apply('bu', 'dot'), { global: true, enabled: () => has() || ed.editing });
  D('fmt.numbers', 'Numbered list', 'Mod+Shift+7', () => S.rich.apply('bu', 'num'), { global: true, enabled: () => has() || ed.editing });
  D('fmt.indent', 'Increase indent', 'Mod+Alt+]', () => S.rich.apply('lv', 1), { global: true });
  D('fmt.outdent', 'Decrease indent', 'Mod+Alt+[', () => S.rich.apply('lv', -1), { global: true });
  D('fmt.sizeUp', 'Increase font size', 'Mod+Shift+.', () => S.rich.apply('fs', Math.round(((S.rich.state() || {}).fs || 24) * 1.1 + 1)), { global: true });
  D('fmt.sizeDown', 'Decrease font size', 'Mod+Shift+,', () => S.rich.apply('fs', Math.max(6, Math.round(((S.rich.state() || {}).fs || 24) / 1.1 - 1))), { global: true });

  // ----- Table -----
  const tbl = (fn) => () => { const e = el1(); fn(e, S.cells.first && S.cells.sel && S.cells.sel.id === e.id ? S.cells.sel : { r0: 0, c0: 0, r1: 0, c1: 0 }); ed.refreshEl(e); ed.drawSel(); ed.commit(); bus.emit('sel'); };
  const blankRow = (e) => ({ h: 44, cells: e.cols.map(() => ({ t: '', al: 'left', fill: null, b: null, c: null })) });
  const addCol = (e, at) => { e.cols.splice(at, 0, Math.round(e.w / e.cols.length)); e.rows.forEach((r) => r.cells.splice(at, 0, { t: '', al: 'left', fill: null, b: null, c: null })); e.w = e.cols.reduce((a, b) => a + b, 0); };
  D('table.rowAbove', 'Insert row above', null, tbl((e, s) => e.rows.splice(Math.min(s.r0, s.r1), 0, blankRow(e))), { enabled: tableSel });
  D('table.rowBelow', 'Insert row below', null, tbl((e, s) => e.rows.splice(Math.max(s.r0, s.r1) + 1, 0, blankRow(e))), { enabled: tableSel });
  D('table.addRowBelow', 'Add row at end', null, tbl((e) => e.rows.push(blankRow(e))), { enabled: tableSel, hidden: true });
  D('table.colLeft', 'Insert column left', null, tbl((e, s) => addCol(e, Math.min(s.c0, s.c1))), { enabled: tableSel });
  D('table.colRight', 'Insert column right', null, tbl((e, s) => addCol(e, Math.max(s.c0, s.c1) + 1)), { enabled: tableSel });
  D('table.delRow', 'Delete row', null, tbl((e, s) => { if (e.rows.length > 1) e.rows.splice(Math.min(s.r0, s.r1), Math.abs(s.r1 - s.r0) + 1); }), { enabled: tableSel });
  D('table.delCol', 'Delete column', null, tbl((e, s) => { if (e.cols.length > 1) { const a = Math.min(s.c0, s.c1), n = Math.abs(s.c1 - s.c0) + 1; e.cols.splice(a, n); e.rows.forEach((r) => r.cells.splice(a, n)); e.w = e.cols.reduce((x, y) => x + y, 0); } }), { enabled: tableSel });
  D('table.delete', 'Delete table', null, () => ed.removeSel(), { enabled: tableSel });
  D('table.rowAbove.x', '', null, () => {}, { hidden: true });
  delete ui.cmds['table.rowAbove.x'];

  // ----- Tools / help -----
  // ----- Style copy / paste -----
  const STYLE_KEYS = ['fill', 'stroke', 'sw', 'dash', 'op', 'shadow', 'va', 'al', 'pad', 'rad', 'mask'];
  D('edit.copyStyle', 'Copy style', 'Mod+Alt+C', () => { const e = el1(); ui.styleClip = { ts: e.ts && clone(e.ts), props: Object.fromEntries(STYLE_KEYS.filter((k) => k in e).map((k) => [k, clone(e[k])])) }; toast('Style copied. Select another object and use Paste style.', 1800); }, { enabled: () => ed.sel.length === 1, global: true });
  D('edit.pasteStyle', 'Paste style', 'Mod+Alt+V', () => { const c = ui.styleClip; if (!c) return toast('Copy a style first (Ctrl/\u2318+Alt+C).'); ed.mutate((e) => { for (const [k, v] of Object.entries(c.props)) if (k in e || ['fill', 'stroke', 'sw'].includes(k) && e.type !== 'table') { if (e.type === 'line' && ['fill', 'va', 'al', 'pad'].includes(k)) continue; e[k] = clone(v); } if (c.ts && e.ts && e.paras) { e.ts = clone(c.ts); e.paras.forEach((p) => p.runs.forEach((r) => { delete r.c; delete r.fs; delete r.ff; delete r.b; delete r.i; })); } }); }, { enabled: () => has() && !!ui.styleClip, global: true });

  // ----- Accessibility checker -----
  const lum = (hex) => { const [r, g, b] = S.hexToRgb(hex).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  ui.a11yIssues = () => {
    const out = [];
    ed.doc.slides.forEach((s, i) => {
      const bg = s.bg.g ? S.mix(s.bg.g[0], s.bg.g[1], 0.5) : s.bg.c;
      if (!s.els.some((e) => e.ph === 'title' && M.plainOf(e).trim())) out.push({ i, msg: 'Slide has no title (screen readers use titles to navigate).' });
      M.walk(s.els, (e) => {
        if (e.type === 'image' && !(e.alt || '').trim()) out.push({ i, id: e.id, msg: 'Image is missing alt text.' });
        if (e.type === 'chart' && !(e.alt || '').trim() && !e.title) out.push({ i, id: e.id, msg: 'Chart has no title or alt text.' });
        if (e.paras && M.plainOf(e).trim()) {
          const under = typeof e.fill === 'string' ? e.fill : e.fill && e.fill.g ? S.mix(e.fill.g[0], e.fill.g[1], 0.5) : bg;
          const c = contrast(e.ts.c, under);
          if (c < 4.5) out.push({ i, id: e.id, msg: `Low text contrast (${c.toFixed(1)}:1, aim for 4.5:1 or more).` });
          if (e.ts.fs < 14 && !e.paras.every((p) => p.runs.every((r) => r.fs >= 14))) out.push({ i, id: e.id, msg: `Text is small (${e.ts.fs}px).` });
        }
      });
    });
    return out;
  };
  D('tools.a11y', 'Check accessibility\u2026', null, () => {
    const issues = ui.a11yIssues();
    const body = issues.length ? h('div', { class: 'scroll' }, issues.map((x) => h('div', { class: 'menu-item', onclick: () => { d.close(); ed.gotoSlide(x.i); if (x.id) ed.select([x.id]); } }, h('b', {}, 'Slide ' + (x.i + 1) + ': '), ' ' + x.msg))) : h('p', {}, 'No problems found: every slide has a title, images have alt text and text contrast is good.');
    const d = ui.dialog({ title: issues.length + ' accessibility issue' + (issues.length === 1 ? '' : 's'), body, wide: true });
  });

  D('tools.spec', 'Build from JSON spec\u2026', null, () => {
    const ta = h('textarea', { rows: 14, class: 'code', style: 'width:100%', placeholder: '{ "title": "My deck", "slides": [ { "title": "Hello", "body": "- one\\n- two" } ] }' });
    const out = h('pre', { class: 'muted', style: 'white-space:pre-wrap;max-height:120px;overflow:auto' });
    const d = ui.dialog({ title: 'Build from JSON spec', wide: true, body: [h('p', { class: 'muted' }, 'Replaces the open presentation. See docs/SPEC.md for the format.'), ta, out], buttons: [['Cancel'], ['Build', () => { S.spec.open(JSON.parse(ta.value)).then((r) => { toast('Built ' + r.doc.slides.length + ' slides', 2500); d.close(); }, (e) => { out.textContent = e.message; }); return false; }, true]] });
  });
  D('tools.palette', 'Command palette', 'Mod+K|Mod+Shift+P', () => ui.palette(), { global: true, enabled: () => true });
  D('tools.outline', 'Create slides from outline\u2026', null, () => ui.outlineDialog());
  D('tools.wordcount', 'Word count', null, () => {
    let w = 0, c = 0;
    for (const s of ed.doc.slides) M.walk(s.els, (e) => { const t = M.plainOf(e); if (e.paras || e.rows) { c += t.length; w += (t.match(/\S+/g) || []).length; } });
    ui.dialog({ title: 'Word count', body: h('p', {}, `${w} words, ${c} characters across ${ed.doc.slides.length} slides.`) });
  });
  D('tools.spell', 'Spell check', null, () => { document.body.classList.toggle('nospell'); }, { checked: () => !document.body.classList.contains('nospell') });
  D('help.shortcuts', 'Keyboard shortcuts', 'Shift+?|Mod+/', () => ui.shortcutsDialog(), { global: false });
  D('help.about', 'About Sliders', null, () => ui.dialog({ title: 'About Sliders', body: [h('p', {}, 'Sliders is a free, open-source presentation editor. It runs entirely in your browser: no account, no server, no tracking. Your files never leave your computer.'), h('p', {}, 'Exports: PowerPoint (.pptx), PDF, PNG, standalone HTML. Imports PowerPoint (.pptx).')] }));

  ui.shortcutsDialog = () => {
    const rows = Object.values(ui.cmds).filter((c) => c.keys && c.label).map((c) => h('tr', {}, h('td', {}, c.label), h('td', {}, h('kbd', {}, c.keys.split('|').map(ui.keyLabel).join('  /  ')))));
    rows.push(h('tr', {}, h('td', {}, 'Move selection / next slide'), h('td', {}, h('kbd', {}, 'Arrow keys'))), h('tr', {}, h('td', {}, 'Nudge by 10px'), h('td', {}, h('kbd', {}, 'Shift + Arrows'))), h('tr', {}, h('td', {}, 'Copy while dragging'), h('td', {}, h('kbd', {}, 'Alt + drag'))), h('tr', {}, h('td', {}, 'Disable snapping while dragging'), h('td', {}, h('kbd', {}, 'Alt'))), h('tr', {}, h('td', {}, 'Edit text'), h('td', {}, h('kbd', {}, 'Enter / double-click'))), h('tr', {}, h('td', {}, 'Next object'), h('td', {}, h('kbd', {}, 'Tab'))));
    ui.dialog({ title: 'Keyboard shortcuts', wide: true, body: h('div', { class: 'scroll' }, h('table', { class: 'keys' }, rows)) });
  };

  // ----- Dialogs -----
  const EMOJI = {
    Smileys: '😀😃😄😁😆😅😂🤣😊😇🙂😉😍🥰😘😋😎🤩🥳🤔🤨😐😑😶🙄😏😴🤤😷🤒🤯😱😭😢😡🤬😈💀👻👽🤖',
    People: '👍👎👏🙌🙏💪👋✌️🤞🤝☝️👆👇👉👈✍️🧠👀👁️🗣️👤👥🧑‍💻🧑‍🏫🧑‍🔬🧑‍🚀🦸🧙',
    Nature: '🌱🌿🍀🌳🌲🌴🌵🌸🌼🌻🌹🍁🍂🌎🌍🌏🌙⭐🌟✨⚡🔥💧🌈☀️⛅☁️❄️🐶🐱🦊🐻🐼🦁🐯🐸🐵🦄🐝🦋',
    Food: '🍎🍐🍊🍋🍌🍉🍇🍓🍒🍑🥭🍍🥑🌽🥕🍞🧀🍔🍕🌮🍣🍩🍪🎂🍫☕🍵🍺🍷',
    Objects: '💡📌📍📎✂️📏📐🔧🔨⚙️🔒🔓🔑💻🖥️📱⌨️🖱️📷🎥📺🎧🎤📚📖📝✏️🖊️📊📈📉🗂️📁📅⏰⌛💰💳🏆🎯🎁',
    Symbols: '✅❌⭕❗❓⚠️🚫➕➖✖️➗♻️💯🔔🔕➡️⬅️⬆️⬇️↗️↘️🔄🔁▶️⏸️⏹️🔴🟠🟡🟢🔵🟣⚫⚪🟥🟧🟨🟩🟦🟪',
    Travel: '🚗🚕🚌🚀✈️🚁⛵🚲🏠🏢🏭🏥🏫🏰🗽🗼🌉⛰️🏝️🗺️🧭',
  };
  ui.emojiDialog = () => {
    const segs = (s) => [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(s)].map((x) => x.segment).filter((x) => /\p{Extended_Pictographic}/u.test(x));
    const grid = h('div', { class: 'emoji-grid' });
    const show = (cat) => grid.replaceChildren(...segs(EMOJI[cat]).map((c) => h('button', { class: 'emoji', onclick: () => { d.close(); if (ed.editing) { S.rich.apply('fs', ((S.rich.state() || {}).fs) || 24); document.execCommand('insertText', false, c); } else { const e = M.mk(ed.doc, 'text', { w: 160, h: 120, autoh: true }); e.paras = [M.mkPara(c)]; e.ts.fs = 96; e.al = 'center'; ed.addEl(ed.center(e)); } } }, c)));
    const tabs = h('div', { class: 'seg' }, Object.keys(EMOJI).map((c, i) => h('button', { class: i ? '' : 'active', onclick: (ev) => { $$('.seg button', d.box).forEach((b) => b.classList.remove('active')); ev.target.classList.add('active'); show(c); } }, c)));
    const d = ui.dialog({ title: 'Insert emoji', body: [tabs, grid] });
    show('Smileys');
  };

  ui.chartDialog = (e) => {
    const apply = () => { ed.refreshEl(e); ed.drawSel(); };
    const body = h('div', { class: 'chartdlg' });
    const draw = () => {
      const cell = (get, set, cls) => h('input', { type: 'text', class: cls || '', value: get(), oninput: (ev) => { set(ev.target.value); apply(); }, onchange: ed.commit });
      const head = h('tr', {}, h('th', {}, ''), e.series.map((s, i) => h('th', {}, h('div', { class: 'sh' }, h('button', { class: 'chip-btn', style: { background: s.c }, 'aria-label': 'Series colour', onclick: (ev) => ui.colorPicker(ev.target, { value: s.c, onPick: (c) => { s.c = c; apply(); ed.commit(); draw(); } }) }), cell(() => s.n, (v) => (s.n = v), 'sname'), e.series.length > 1 ? h('button', { class: 'x', 'aria-label': 'Remove series', onclick: () => { e.series.splice(i, 1); apply(); ed.commit(); draw(); } }, '\u00D7') : null))));
      const rows = e.cats.map((c, ri) => h('tr', {}, h('td', {}, h('div', { class: 'sh' }, cell(() => c, (v) => (e.cats[ri] = v)), e.cats.length > 1 ? h('button', { class: 'x', 'aria-label': 'Remove row', onclick: () => { e.cats.splice(ri, 1); e.series.forEach((s) => s.v.splice(ri, 1)); apply(); ed.commit(); draw(); } }, '\u00D7') : null)), e.series.map((s) => h('td', {}, cell(() => String(s.v[ri]), (v) => (s.v[ri] = Number.isFinite(+v) ? +v : 0))))));
      body.replaceChildren(h('div', { class: 'scroll' }, h('table', { class: 'grid-edit' }, head, rows)),
        h('div', { class: 'row' }, h('button', { onclick: () => { e.cats.push('Item ' + (e.cats.length + 1)); e.series.forEach((s) => s.v.push(0)); apply(); ed.commit(); draw(); } }, '+ Row'), h('button', { onclick: () => { const pal = ed.theme().acc; e.series.push({ n: 'Series ' + (e.series.length + 1), c: pal[e.series.length % pal.length], v: e.cats.map(() => 0) }); apply(); ed.commit(); draw(); } }, '+ Series'),
          h('button', { onclick: async () => { let t = ''; try { t = await navigator.clipboard.readText(); } catch {} if (!t.includes('\t')) return toast('Copy cells from a spreadsheet first, then click again.'); const rs = t.replace(/\r/g, '').trim().split('\n').map((r) => r.split('\t')); const pal = ed.theme().acc; e.cats = rs.slice(1).map((r) => r[0]); e.series = rs[0].slice(1).map((n, i) => ({ n, c: (e.series[i] && e.series[i].c) || pal[i % pal.length], v: rs.slice(1).map((r) => (Number.isFinite(+r[i + 1]) ? +r[i + 1] : 0)) })); apply(); ed.commit(); draw(); } }, 'Paste from spreadsheet')));
    };
    draw();
    ui.dialog({ title: 'Chart data', wide: true, body, buttons: [['Done', () => ed.commit(), true]], onClose: () => ed.commit() });
  };

  // ----- Find & replace -----
  ui.findDialog = () => {
    const q = h('input', { type: 'text', placeholder: 'Find', 'aria-label': 'Find' }), r = h('input', { type: 'text', placeholder: 'Replace with', 'aria-label': 'Replace with' });
    const cs = h('input', { type: 'checkbox' }), info = h('div', { class: 'muted' }, '');
    const hits = () => {
      const out = [], needle = cs.checked ? q.value : q.value.toLowerCase();
      if (!needle) return out;
      const test = (t) => (cs.checked ? t : t.toLowerCase()).includes(needle);
      ed.doc.slides.forEach((s, si) => M.walk(s.els, (e) => {
        if (e.paras && e.paras.some((p) => p.runs.some((x) => test(x.t)))) out.push({ si, id: e.id });
        else if (e.rows && e.rows.some((rw) => rw.cells.some((c) => test(c.t)))) out.push({ si, id: e.id });
      }));
      return out;
    };
    let pos = -1;
    const replaceIn = (e, all) => {
      const flags = cs.checked ? 'g' : 'gi', re = new RegExp(q.value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), flags);
      let n = 0;
      const sub = (t) => t.replace(re, () => (n++, r.value));
      if (e.paras) e.paras.forEach((p) => p.runs.forEach((x) => (x.t = sub(x.t))));
      if (e.rows) e.rows.forEach((rw) => rw.cells.forEach((c) => (c.t = sub(c.t))));
      return n;
    };
    const find = (dir) => {
      const hs = hits();
      info.textContent = hs.length ? `${hs.length} object${hs.length > 1 ? 's' : ''} match` : 'No matches';
      if (!hs.length) return;
      pos = (pos + dir + hs.length) % hs.length;
      const t = hs[pos];
      if (t.si !== ed.cur) ed.gotoSlide(t.si);
      ed.select([t.id]);
    };
    const d = ui.dialog({ title: 'Find and replace', body: [h('label', { class: 'fld col' }, 'Find', q), h('label', { class: 'fld col' }, 'Replace', r), h('label', { class: 'fld' }, cs, ' Match case'), info],
      buttons: [['Previous', () => (find(-1), false)], ['Next', () => (find(1), false)], ['Replace all', () => { let n = 0; ed.doc.slides.forEach((s) => M.walk(s.els, (e) => { n += replaceIn(e); })); if (n) { ed.renderAll(); ed.commit(); } info.textContent = `Replaced ${n}`; return false; }, true]] });
    q.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') find(ev.shiftKey ? -1 : 1); });
    q.value = (ed.editing && getSelection().toString()) || '';
  };

  // ----- Outline -> slides -----
  ui.outlineDialog = () => {
    const ta = h('textarea', { rows: 14, style: 'width:100%;font-family:monospace', placeholder: 'Slide title\n  - bullet\n  - another bullet\n\nNext slide title\n  - ...', 'aria-label': 'Outline' });
    const cur = () => ed.doc.slides.map((s) => { const t = s.els.find((e) => e.ph === 'title'), b = s.els.filter((e) => e.ph === 'body' || e.ph === 'body2'); return [t ? M.plainOf(t).replace(/\n/g, ' ') : '(untitled)', ...b.flatMap((e) => M.plainOf(e).split('\n').filter(Boolean).map((l) => '  - ' + l))].join('\n'); }).join('\n\n');
    const apply = () => {
      const slides = [];
      for (const raw of ta.value.replace(/\r/g, '').split('\n')) {
        if (!raw.trim()) continue;
        const m = /^(\s*)([-*\u2022]|\d+[.)])?\s*(.*)$/.exec(raw);
        const indent = m[1].replace(/\t/g, '  ').length, bullet = m[2] || indent > 0;
        if (!bullet || !slides.length) { slides.push({ title: m[3].replace(/^#+\s*/, ''), body: [], first: /^#\s/.test(m[3] ? raw.trim() : '') }); continue; }
        slides[slides.length - 1].body.push({ t: m[3], lv: clamp(Math.floor(indent / 2) - 1, 0, 4) });
      }
      if (!slides.length) return;
      slides.forEach((sd, i) => {
        const s = M.newSlide(ed.doc, sd.body.length ? 'content' : i === 0 && !ed.doc.slides.some((x) => x.els.length) ? 'title' : 'titleonly');
        s.layout = sd.body.length ? 'content' : 'titleonly';
        const t = s.els.find((e) => e.ph === 'title'); if (t) t.paras = M.fromPlain(sd.title);
        const b = s.els.find((e) => e.ph === 'body');
        if (b) b.paras = sd.body.map((x) => M.mkPara(x.t, { bu: 'dot', lv: x.lv }));
        ed.doc.slides.splice(ed.cur + 1 + i, 0, s);
      });
      ed.cur++; ed.slideSel = new Set([ed.cur]);
      ed.renderAll(); ed.commit();
    };
    ui.dialog({ title: 'Create slides from outline', wide: true, body: [h('p', { class: 'muted' }, 'Unindented lines become slide titles; indented lines or lines starting with "-" become bullets. New slides are inserted after the current one.'), ta], buttons: [['Copy current outline', () => { ta.value = cur(); return false; }], ['Cancel'], ['Create slides', apply, true]] });
  };

  // ----- Menus for context -----
  ui.elementMenu = () => has() ? [{ id: 'edit.cut' }, { id: 'edit.copy' }, { id: 'edit.paste' }, { id: 'edit.duplicate' }, { id: 'edit.delete' }, '-', { label: 'Order', items: [{ id: 'arr.front' }, { id: 'arr.fwd' }, { id: 'arr.back' }, { id: 'arr.bottom' }] }, { label: 'Align', items: ['l', 'ch', 'r', 't', 'cv', 'b'].map((k) => ({ id: 'align.' + k })) }, { id: 'arr.group' }, { id: 'arr.ungroup' }, { id: 'arr.lock' }, ...(tableSel() ? ['-', { id: 'table.rowAbove' }, { id: 'table.rowBelow' }, { id: 'table.colLeft' }, { id: 'table.colRight' }, { id: 'table.delRow' }, { id: 'table.delCol' }] : []), ...(ui.texty() ? ['-', { id: 'insert.link' }] : [])] : [{ id: 'edit.paste' }, '-', { id: 'slide.new' }, { id: 'view.grid' }, { id: 'slide.bg' }];
  ui.slideMenu = () => [{ id: 'slide.new' }, { id: 'slide.dup' }, { id: 'slide.del' }, '-', { id: 'slide.up' }, { id: 'slide.down' }, { id: 'slide.hide' }, '-', { label: 'Layout', items: M.LAYOUTS.map(([k]) => ({ id: 'slide.layout.' + k })) }, { label: 'Transition', items: ['none', 'fade', 'push', 'wipe', 'zoom', 'flip', 'cube'].map((k) => ({ id: 'slide.trans.' + k })) }, '-', { id: 'present.current' }];
})(window.S);
