(async function (S) {
  const { $, $$, h, bus, toast } = S;
  const ed = S.ed, ui = S.ui;
  S.Zip = window.Zip; S.Pptx = window.Pptx;

  // Presenter window (opened from the main window) shares this page.
  const pm = /^#presenter=(\w+)/.exec(location.hash);
  if (pm) return S.present.initPresenterWindow(pm[1]);

  try { const m = localStorage.getItem('sliders:ui'); if (m) document.documentElement.dataset.ui = m; } catch {}

  const { doc, assets } = await S.files.load();
  ed.init();
  ed.reset(doc, assets);
  ui.buildMenubar();
  S.panels.init();
  $('#title').value = doc.title;
  S.files.setState('Saved in browser');

  $('#title').addEventListener('input', (ev) => { ed.doc.title = ev.target.value; S.files.autosave(); });
  $('#title').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') ev.target.blur(); });
  $('#btn-add-slide').onclick = () => ui.run('slide.new');
  $('#btn-layout').onclick = (ev) => { const p = ui.popover(ev.currentTarget, h('div', { class: 'menu' }, S.model.LAYOUTS.map(([k, l]) => h('div', { class: 'menu-item', onclick: () => { p.close(); ed.addSlide(k); } }, l)))); };
  $('#btn-present').onclick = () => ui.run('present.current');
  $('#btn-present-more').onclick = (ev) => { const p = ui.popover(ev.currentTarget, h('div', { class: 'menu' }, [['present.current'], ['present.start'], ['present.presenter']].map(([id]) => h('div', { class: 'menu-item', onclick: () => { p.close(); ui.run(id); } }, ui.cmds[id].label))), { align: 'right' }); };
  $('#btn-notes').onclick = () => ui.run('view.notes');
  $('#btn-zoom').onclick = (ev) => { const p = ui.popover(ev.currentTarget, h('div', { class: 'menu' }, [['Fit', 'fit'], ['50%', 0.5], ['75%', 0.75], ['100%', 1], ['150%', 1.5], ['200%', 2]].map(([l, z]) => h('div', { class: 'menu-item', onclick: () => { p.close(); ed.setZoom(z); } }, l)))); };
  $('#file-open').onchange = (ev) => { const f = ev.target.files[0]; ev.target.value = ''; if (f) S.files.openFile(f); };
  $('#file-image').onchange = async (ev) => {
    const files = [...ev.target.files]; ev.target.value = '';
    if (ed.bgPick) {
      ed.bgPick = false;
      const f = files[0]; if (!f) return;
      const { url } = await ed.prepareImage(f);
      const id = S.uid(); ed.assets[id] = url; ed.slide().bg.img = id; ed.renderAll(); ed.commit(); bus.emit('sel');
      return;
    }
    const replace = ed.replacing; ed.replacing = false;
    for (const f of files) await ed.addImageFile(f, { replace });
  };
  bus.on('sel', () => { $('#slide-pos').textContent = `Slide ${ed.cur + 1} of ${ed.doc.slides.length}`; });
  bus.on('changed', () => { $('#slide-pos').textContent = `Slide ${ed.cur + 1} of ${ed.doc.slides.length}`; });

  // Layout is stable: format bar always occupies its row; the side panel is docked on wide screens
  // (no canvas jump when selecting) and a toggleable overlay on narrow ones.
  const app = $('#app'), wide = matchMedia('(min-width: 1200px)');
  let sideOpen = wide.matches, hadSel = false;
  const syncSide = () => { app.classList.toggle('side-open', sideOpen); $('#btn-design').classList.toggle('active', sideOpen); ed.fit(); };
  bus.on('sel', () => {
    const sel = ed.sel.length > 0;
    if (sel !== hadSel) { hadSel = sel; bus.emit('format-tab', sel ? 'format' : 'slide'); }
  });
  bus.on('toggle-side', () => { sideOpen = !sideOpen; syncSide(); });
  wide.addEventListener('change', () => { sideOpen = wide.matches; syncSide(); });
  $('.stage-col').classList.add('no-notes');
  syncSide();
  bus.emit('history');

  // resizable notes
  const nh = $('#notes-handle'), notes = $('#notes');
  nh.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    const y0 = ev.clientY, h0 = notes.offsetHeight;
    const mv = (e) => { notes.style.height = Math.max(40, Math.min(400, h0 + (y0 - e.clientY))) + 'px'; ed.fit(); };
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  });

  // drop a .pptx / .json anywhere to open it
  window.addEventListener('dragover', (ev) => { if ([...ev.dataTransfer.types].includes('Files')) ev.preventDefault(); });
  window.addEventListener('drop', (ev) => {
    const f = [...ev.dataTransfer.files].find((x) => /\.(pptx|json|sliders|html?)$/i.test(x.name));
    if (f) { ev.preventDefault(); S.files.openFile(f); }
  });

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
  if (!localStorage.getItem('sliders:seen')) { localStorage.setItem('sliders:seen', '1'); if (doc.slides.length === 1 && !doc.slides[0].els.some((e) => S.model.plainOf(e).trim())) S.files.newDoc(); }
  S.collab.renderBar();
  const jm = /^#(room|join)=(.+)$/.exec(location.hash);
  if (jm) { history.replaceState(null, '', location.pathname + location.search); S.ui.joinDialog(jm[2]); }
  S.ready = true;
})(window.S);
