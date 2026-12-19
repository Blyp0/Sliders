// UI framework: command registry, menus, popovers, colour picker, dialogs, command palette, keyboard.
(function (S) {
  const { $, $$, h, bus, clamp, toast } = S;
  const ed = S.ed;
  const ui = (S.ui = {});
  const cmds = {};
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform);

  ui.def = (id, label, keys, run, o = {}) => { cmds[id] = { id, label, keys, run, ...o }; };
  ui.run = (id, ...a) => { const c = cmds[id]; if (c && (!c.enabled || c.enabled())) c.run(...a); };
  ui.cmds = cmds;
  const keyLabel = (k) => (k ? k.replace('Mod', isMac ? '\u2318' : 'Ctrl').replace('Shift', isMac ? '\u21E7' : 'Shift').replace('Alt', isMac ? '\u2325' : 'Alt').replace(/\+/g, isMac ? '' : '+') : '');
  ui.keyLabel = keyLabel;

  const has = () => ed.sel.length > 0;
  const el1 = () => ed.selEls()[0];
  const texty = () => ed.selEls().some((e) => e.paras || e.type === 'table' || e.type === 'chart');

  // ---------- popovers ----------
  let pops = [];
  ui.closePops = (from = 0) => { pops.splice(from).forEach((p) => p.node.remove()); };
  ui.popover = function (anchor, content, { align = 'left', cls = '', at } = {}) {
    const node = h('div', { class: 'popover ' + cls, role: 'dialog', onmousedown: (ev) => { if (!ev.target.closest('input,select,textarea')) ev.preventDefault(); } }, content);
    document.body.append(node);
    const depth = pops.length;
    const r = at ? { left: at.x, right: at.x, bottom: at.y, top: at.y } : anchor.getBoundingClientRect();
    const pw = node.offsetWidth, ph = node.offsetHeight;
    let x = align === 'right' ? r.right - pw : r.left;
    let y = r.bottom + 4;
    if (x + pw > innerWidth - 8) x = innerWidth - pw - 8;
    if (y + ph > innerHeight - 8) y = Math.max(8, (at ? at.y : r.top) - ph - 4);
    Object.assign(node.style, { left: Math.max(8, x) + 'px', top: y + 'px' });
    const p = { node, anchor, close: () => { const i = pops.indexOf(p); if (i >= 0) ui.closePops(i); } };
    pops.push(p);
    return p;
  };
  document.addEventListener('pointerdown', (ev) => {
    if (!pops.length) return;
    const i = pops.findIndex((p) => p.node.contains(ev.target) || (p.anchor && p.anchor.contains && p.anchor.contains(ev.target)));
    if (i === -1) ui.closePops(0);
    else ui.closePops(i + 1);
  }, true);

  // ---------- menus ----------
  function menuNode(items, close) {
    const m = h('div', { class: 'menu', role: 'menu' });
    for (const it of items) {
      if (it === '-') { m.append(h('div', { class: 'menu-sep', role: 'separator' })); continue; }
      const c = it.id ? cmds[it.id] : null;
      const label = it.label || (c && c.label) || it.id;
      const on = c ? !c.enabled || c.enabled() : it.enabled !== false;
      const checked = it.checked ? it.checked() : c && c.checked ? c.checked() : null;
      const row = h('div', { class: 'menu-item' + (on ? '' : ' disabled'), role: checked != null ? 'menuitemcheckbox' : 'menuitem', tabindex: -1, 'aria-disabled': on ? null : 'true', 'aria-checked': checked == null ? null : String(!!checked) },
        h('span', { class: 'mi-check' }, checked ? '\u2713' : ''), h('span', { class: 'mi-label' }, label), h('span', { class: 'mi-keys' }, it.items ? '\u25B8' : keyLabel(c && c.keys)));
      if (it.items) {
        let sub = null;
        const open = () => { if (sub) return; const n = menuNode(it.items, close); n.classList.add('sub'); row.append(n); sub = n; const r = n.getBoundingClientRect(); if (r.right > innerWidth) { n.style.left = 'auto'; n.style.right = '100%'; } if (r.bottom > innerHeight) n.style.top = -(r.bottom - innerHeight + 8) + 'px'; };
        row.addEventListener('mouseenter', open);
        row.addEventListener('mouseleave', () => { sub && sub.remove(); sub = null; });
        row.addEventListener('click', (ev) => { ev.stopPropagation(); open(); });
      } else {
        row.addEventListener('click', (ev) => {
          ev.stopPropagation();
          if (!on) return;
          close();
          if (it.run) it.run(); else if (it.id) ui.run(it.id);
        });
      }
      m.append(row);
    }
    return m;
  }
  ui.contextMenu = function (x, y, items) {
    ui.closePops(0);
    const p = ui.popover(null, null, { at: { x, y }, cls: 'ctx' });
    p.node.append(menuNode(items, () => p.close()));
    // re-clamp after content is in
    const r = p.node.getBoundingClientRect();
    if (r.bottom > innerHeight) p.node.style.top = Math.max(8, innerHeight - r.height - 8) + 'px';
    if (r.right > innerWidth) p.node.style.left = innerWidth - r.width - 8 + 'px';
  };

  const MENUS = () => ({
    File: [{ id: 'collab.dialog' }, '-', { id: 'file.new' }, { id: 'file.open' }, { id: 'file.library' }, { id: 'file.sample' }, '-', { id: 'file.save' }, { label: 'Export', items: [{ id: 'file.pptx' }, { id: 'file.pdf' }, { id: 'file.png' }, { id: 'file.pngall' }, { id: 'file.html' }, { id: 'file.md' }] }, '-', { id: 'file.print' }, { id: 'file.history' }],
    Edit: [{ id: 'edit.undo' }, { id: 'edit.redo' }, '-', { id: 'edit.cut' }, { id: 'edit.copy' }, { id: 'edit.paste' }, { id: 'edit.duplicate' }, { id: 'edit.delete' }, '-', { id: 'edit.copyStyle' }, { id: 'edit.pasteStyle' }, '-', { id: 'edit.selectAll' }, { id: 'edit.find' }],
    View: [{ id: 'view.zoomIn' }, { id: 'view.zoomOut' }, { id: 'view.fit' }, { id: 'view.100' }, '-', { id: 'view.grid' }, { id: 'view.snap' }, { id: 'view.notes' }, { id: 'view.dark' }, '-', { id: 'present.current' }, { id: 'present.start' }, { id: 'present.presenter' }],
    Insert: [{ id: 'insert.text' }, { label: 'Shape', items: S.shapes.list.map((s) => ({ id: 'insert.shape.' + s.k })) }, { id: 'insert.line' }, { id: 'insert.arrow' }, '-', { id: 'insert.image' }, { id: 'insert.imageUrl' }, { label: 'Table', items: [[2, 2], [3, 3], [4, 3], [5, 4], [6, 5]].map(([r, c]) => ({ id: `insert.table.${r}x${c}` })) }, { label: 'Chart', items: ['column', 'bar', 'line', 'area', 'pie', 'donut', 'scatter'].map((k) => ({ id: 'insert.chart.' + k })) }, { id: 'insert.emoji' }, { id: 'insert.link' }, '-', { id: 'insert.slideNumber' }, { id: 'insert.footer' }],
    Slide: [{ id: 'slide.new' }, { id: 'slide.dup' }, { id: 'slide.del' }, '-', { id: 'slide.up' }, { id: 'slide.down' }, { id: 'slide.hide' }, '-', { label: 'Layout', items: S.model.LAYOUTS.map(([k]) => ({ id: 'slide.layout.' + k })) }, { label: 'Theme', items: Object.keys(S.model.THEMES).map((k) => ({ id: 'slide.theme.' + k })) }, { label: 'Transition', items: ['none', 'fade', 'push', 'wipe', 'zoom', 'flip', 'cube'].map((k) => ({ id: 'slide.trans.' + k })) }, { id: 'slide.bg' }],
    Arrange: [{ label: 'Order', items: [{ id: 'arr.front' }, { id: 'arr.fwd' }, { id: 'arr.back' }, { id: 'arr.bottom' }] }, { label: 'Align', items: ['l', 'ch', 'r', 't', 'cv', 'b'].map((k) => ({ id: 'align.' + k })) }, { label: 'Distribute', items: [{ id: 'dist.h' }, { id: 'dist.v' }] }, '-', { id: 'arr.group' }, { id: 'arr.ungroup' }, '-', { id: 'arr.flipH' }, { id: 'arr.flipV' }, { id: 'arr.rot90' }, { id: 'arr.lock' }],
    Table: [{ id: 'table.rowAbove' }, { id: 'table.rowBelow' }, { id: 'table.colLeft' }, { id: 'table.colRight' }, '-', { id: 'table.delRow' }, { id: 'table.delCol' }, { id: 'table.delete' }],
    Tools: [{ id: 'tools.spec' }, { id: 'tools.a11y' }, { id: 'tools.outline' }, { id: 'tools.wordcount' }, { id: 'tools.spell' }, { id: 'tools.palette' }],
    Help: [{ id: 'help.shortcuts' }, { id: 'help.about' }],
  });

  function buildMenubar() {
    const bar = $('#menubar');
    let openName = null;
    const close = () => { ui.closePops(0); openName = null; $$('.menubar button').forEach((b) => b.setAttribute('aria-expanded', 'false')); };
    const open = (btn, name) => {
      ui.closePops(0);
      const p = ui.popover(btn, null, { cls: 'menupop' });
      p.node.append(menuNode(MENUS()[name], close));
      openName = name;
      $$('.menubar button').forEach((b) => b.setAttribute('aria-expanded', String(b === btn)));
    };
    for (const name of Object.keys(MENUS())) {
      const b = h('button', { class: 'menu-btn', 'aria-haspopup': 'menu', 'aria-expanded': 'false' }, name);
      b.addEventListener('click', () => (openName === name ? close() : open(b, name)));
      b.addEventListener('mouseenter', () => { if (openName && openName !== name) open(b, name); });
      bar.append(b);
    }
    document.addEventListener('pointerdown', (ev) => { if (!ev.target.closest('.menubar, .popover')) openName = null; }, true);
  }

  // ---------- colour picker ----------
  const RECENT = 'sliders:recent-colors';
  const recents = () => { try { return JSON.parse(localStorage.getItem(RECENT)) || []; } catch { return []; } };
  const pushRecent = (c) => { try { localStorage.setItem(RECENT, JSON.stringify([c, ...recents().filter((x) => x !== c)].slice(0, 10))); } catch {} };
  const STD = ['#000000', '#434343', '#666666', '#999999', '#cccccc', '#ffffff', '#e03131', '#e8590c', '#f59f00', '#fab005', '#2f9e44', '#0c8599', '#1971c2', '#4f6df5', '#7048e8', '#c2255c'];
  ui.colorPicker = function (anchor, { value, none, onPick, onLive, label = 'Color' }) {
    const pal = S.model.palette(ed.doc);
    const tints = (c) => [S.mix(c, '#ffffff', 0.8), S.mix(c, '#ffffff', 0.55), S.mix(c, '#ffffff', 0.3), c, S.mix(c, '#000000', 0.3), S.mix(c, '#000000', 0.55)];
    const sw = (c, title) => h('button', { class: 'swatch' + (c === value ? ' on' : ''), style: { background: c }, title: title || c, 'aria-label': c, onclick: () => { pushRecent(c); onPick(c); p.close(); } });
    const hex = h('input', { type: 'text', class: 'hex', value: value || '', placeholder: '#rrggbb', maxLength: 7, 'aria-label': 'Hex colour', onkeydown: (ev) => { if (ev.key === 'Enter' && S.hexOk(hex.value)) { pushRecent(hex.value.toLowerCase()); onPick(hex.value.toLowerCase()); p.close(); } } });
    const native = h('input', { type: 'color', value: value && S.hexOk(value) ? value : '#4f6df5', 'aria-label': 'Custom colour', oninput: () => { hex.value = native.value; onLive && onLive(native.value); }, onchange: () => { pushRecent(native.value); onPick(native.value); } });
    const body = h('div', { class: 'cp' },
      h('div', { class: 'cp-title' }, label),
      none ? h('button', { class: 'cp-none', onclick: () => { onPick(null); p.close(); } }, '\u2205 None') : null,
      h('div', { class: 'cp-theme' }, pal.slice(0, 8).map((c) => h('div', { class: 'cp-col' }, tints(c).map((t) => sw(t, 'Theme colour'))))),
      h('div', { class: 'cp-std' }, STD.map((c) => sw(c))),
      recents().length ? [h('div', { class: 'cp-sub' }, 'Recent'), h('div', { class: 'cp-std' }, recents().map((c) => sw(c)))] : null,
      h('div', { class: 'cp-custom' }, native, hex, window.EyeDropper ? h('button', { title: 'Pick from screen', onclick: async () => { try { const r = await new EyeDropper().open(); pushRecent(r.sRGBHex); onPick(r.sRGBHex); p.close(); } catch {} } }, 'Eyedropper') : null));
    const p = ui.popover(anchor, body, { cls: 'cp-pop' });
    return p;
  };

  // Fill editor: none / solid / gradient.
  ui.fillPicker = function (anchor, { value, onChange, none = true, label = 'Fill' }) {
    let cur = typeof value === 'string' ? { m: 'solid', c: value } : value && value.g ? { m: 'grad', g: [...value.g], a: value.a } : { m: 'none' };
    const emit = () => onChange(cur.m === 'none' ? null : cur.m === 'solid' ? cur.c : { g: cur.g, a: cur.a });
    const body = h('div', { class: 'fp' });
    const render = () => {
      body.replaceChildren(h('div', { class: 'seg' }, [['none', 'None'], ['solid', 'Solid'], ['grad', 'Gradient']].filter((x) => none || x[0] !== 'none').map(([m, l]) => h('button', { class: cur.m === m ? 'active' : '', onclick: () => { if (m === 'solid') cur = { m, c: cur.c || cur.g?.[0] || ed.theme().acc[0] }; else if (m === 'grad') cur = { m, g: cur.g || [cur.c || ed.theme().acc[0], ed.theme().acc[1]], a: cur.a ?? 90 }; else cur = { m }; emit(); render(); } }, l))),
        cur.m === 'solid' ? colorBtn(cur.c, (c) => { cur.c = c; emit(); render(); }) : null,
        cur.m === 'grad' ? [h('div', { class: 'row' }, colorBtn(cur.g[0], (c) => { cur.g[0] = c; emit(); render(); }), colorBtn(cur.g[1], (c) => { cur.g[1] = c; emit(); render(); })),
          h('label', { class: 'fld' }, 'Angle', h('input', { type: 'range', min: 0, max: 360, value: cur.a, oninput: (ev) => { cur.a = +ev.target.value; emit(); } })),
          h('div', { class: 'gprev', style: { background: `linear-gradient(${cur.a + 90}deg,${cur.g[0]},${cur.g[1]})` } })] : null);
    };
    const colorBtn = (c, set) => { const b = h('button', { class: 'colorbtn', onclick: () => ui.colorPicker(b, { value: c, onPick: set, label }) }, h('span', { class: 'chip', style: { background: c } }), c); return b; };
    render();
    return ui.popover(anchor, body, { cls: 'fp-pop' });
  };

  // ---------- dialogs ----------
  ui.dialog = function ({ title, body, buttons = [['Close']], wide, onClose }) {
    const prev = document.activeElement;
    const close = () => { back.remove(); document.removeEventListener('keydown', key, true); prev && prev.focus && prev.focus(); onClose && onClose(); };
    const key = (ev) => {
      if (ev.key === 'Escape') { ev.stopPropagation(); close(); }
      if (ev.key === 'Tab') { const f = $$('button,input,select,textarea,[tabindex="0"]', box).filter((n) => !n.disabled && n.offsetParent); if (!f.length) return; const i = f.indexOf(document.activeElement); if (ev.shiftKey && i <= 0) { f[f.length - 1].focus(); ev.preventDefault(); } else if (!ev.shiftKey && i === f.length - 1) { f[0].focus(); ev.preventDefault(); } }
    };
    const box = h('div', { class: 'dialog' + (wide ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('div', { class: 'dlg-head' }, h('b', {}, title), h('button', { class: 'x', 'aria-label': 'Close', onclick: close }, '\u00D7')),
      h('div', { class: 'dlg-body' }, body),
      h('div', { class: 'dlg-foot' }, buttons.map(([label, fn, primary]) => h('button', { class: primary ? 'primary' : '', onclick: () => { if (!fn || fn() !== false) close(); } }, label))));
    const back = h('div', { class: 'backdrop', onmousedown: (ev) => { if (ev.target === back) close(); } }, box);
    document.body.append(back);
    document.addEventListener('keydown', key, true);
    (box.querySelector('input,textarea,select') || box.querySelector('button.primary') || box.querySelector('button')).focus();
    return { close, box };
  };
  ui.prompt = (title, label, value, ok, extra) => {
    const inp = h('input', { type: 'text', value: value || '', style: 'width:100%', 'aria-label': label, onkeydown: (ev) => { if (ev.key === 'Enter') { d.close(); ok(inp.value); } } });
    const d = ui.dialog({ title, body: [h('label', { class: 'fld col' }, label, inp), extra], buttons: [['Cancel'], ['OK', () => ok(inp.value), true]] });
    inp.select();
  };

  // ---------- command palette ----------
  ui.palette = function () {
    const list = () => {
      const out = Object.values(cmds).filter((c) => c.label && !c.hidden).map((c) => ({ label: c.label, keys: c.keys, cat: c.cat || c.id.split('.')[0], run: () => ui.run(c.id), enabled: !c.enabled || c.enabled() }));
      ed.doc.slides.forEach((s, i) => out.push({ label: `Go to slide ${i + 1}: ${(S.model.plainOf(s.els.find((e) => e.ph === 'title') || s.els[0] || { paras: [] }) || '').split('\n')[0].slice(0, 50)}`, cat: 'go', run: () => ed.gotoSlide(i), enabled: true }));
      return out;
    };
    const all = list();
    const inp = h('input', { type: 'text', class: 'pal-input', placeholder: 'Type a command, shape, slide number…', 'aria-label': 'Command', role: 'combobox' });
    const ul = h('div', { class: 'pal-list', role: 'listbox' });
    let idx = 0, shown = [];
    const score = (l, q) => { l = l.toLowerCase(); if (l.includes(q)) return 100 - l.indexOf(q); let i = 0; for (const ch of l) if (ch === q[i]) i++; return i === q.length ? 10 : -1; };
    const draw = () => {
      const q = inp.value.trim().toLowerCase();
      shown = (q ? all.map((c) => [score(c.label, q), c]).filter((x) => x[0] >= 0).sort((a, b) => b[0] - a[0]).map((x) => x[1]) : all.filter((c) => c.cat !== 'go' && c.cat !== 'insert' || /text|image|table/i.test(c.label))).slice(0, 40);
      idx = clamp(idx, 0, Math.max(0, shown.length - 1));
      ul.replaceChildren(...shown.map((c, i) => h('div', { class: 'pal-item' + (i === idx ? ' on' : '') + (c.enabled ? '' : ' disabled'), role: 'option', 'aria-selected': String(i === idx), onclick: () => go(c) }, h('span', { class: 'pal-cat' }, c.cat), h('span', {}, c.label), h('span', { class: 'mi-keys' }, keyLabel(c.keys)))));
      ul.children[idx]?.scrollIntoView({ block: 'nearest' });
    };
    const go = (c) => { d.close(); setTimeout(() => c.enabled && c.run(), 0); };
    inp.addEventListener('input', () => { idx = 0; draw(); });
    inp.addEventListener('keydown', (ev) => {
      if (ev.key === 'ArrowDown') { idx = Math.min(shown.length - 1, idx + 1); draw(); ev.preventDefault(); }
      else if (ev.key === 'ArrowUp') { idx = Math.max(0, idx - 1); draw(); ev.preventDefault(); }
      else if (ev.key === 'Enter' && shown[idx]) go(shown[idx]);
    });
    const d = ui.dialog({ title: 'Command palette', body: [inp, ul], buttons: [] });
    d.box.classList.add('palette');
    draw();
  };

  // ---------- keyboard ----------
  function combo(ev) {
    const k = ev.key.length === 1 ? ev.key.toUpperCase() : ev.key;
    const name = { ' ': 'Space', ArrowLeft: 'Left', ArrowRight: 'Right', ArrowUp: 'Up', ArrowDown: 'Down' }[k] || k;
    return [(ev.ctrlKey || ev.metaKey) && 'Mod', ev.shiftKey && 'Shift', ev.altKey && 'Alt', name].filter(Boolean).join('+');
  }
  ui.typing = () => { const a = document.activeElement; return !!a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)); };
  document.addEventListener('keydown', (ev) => {
    if (S.present && S.present.active()) return;
    if (ev.defaultPrevented) return;
    const c = combo(ev);
    if (c === 'Escape') {
      if (pops.length) { ui.closePops(0); return; }
      if (ed.tool) { ed.setTool(null); return; }
      if (ed.cropping) { ed.cropping = null; ed.drawSel(); return; }
    }
    const typing = ui.typing() || ed.editing || S.cells.active;
    const list = Object.values(cmds).filter((m) => m.keys && m.keys.split('|').includes(c));
    for (const m of list) {
      if (typing && !m.global) continue;
      if (m.enabled && !m.enabled()) continue;
      ev.preventDefault();
      m.run();
      return;
    }
    if (typing) return;
    const slidesFocused = ui.slidesFocus;
    if (c === 'Delete' || c === 'Backspace') { ev.preventDefault(); if (ed.sel.length) ed.removeSel(); else if (slidesFocused) ed.delSlides(); }
    else if (c === 'Enter' && ed.sel.length === 1) { ev.preventDefault(); const e = el1(); if (e.type === 'table') S.cells.start(e); else if (e.type === 'chart') ui.chartDialog(e); else S.rich.start(e.id); }
    else if (c === 'Escape') ed.select([]);
    else if (c === 'Tab' || c === 'Shift+Tab') { ev.preventDefault(); const els = ed.slide().els; if (!els.length) return; const i = els.findIndex((e) => e.id === ed.sel[0]); ed.select([els[(i + (ev.shiftKey ? -1 : 1) + els.length) % els.length].id]); }
    else if (/^(Shift\+)?(Left|Right|Up|Down)$/.test(c)) {
      ev.preventDefault();
      const d = ev.shiftKey ? 10 : 1, dir = c.replace('Shift+', '');
      if (ed.sel.length && !slidesFocused) {
        for (const e of ed.selEls()) { if (e.lock) continue; if (dir === 'Left') e.x -= d; if (dir === 'Right') e.x += d; if (dir === 'Up') e.y -= d; if (dir === 'Down') e.y += d; ed.moveNode(e); }
        ed.drawSel(); bus.emit('geo'); clearTimeout(ui.nudge); ui.nudge = setTimeout(ed.commit, 300);
      } else ed.gotoSlide(ed.cur + (dir === 'Left' || dir === 'Up' ? -1 : 1));
    } else if (c === 'PageDown') ed.gotoSlide(ed.cur + 1);
    else if (c === 'PageUp') ed.gotoSlide(ed.cur - 1);
    else if (c === 'Home') ed.gotoSlide(0);
    else if (c === 'End') ed.gotoSlide(ed.doc.slides.length - 1);
  });
  document.addEventListener('pointerdown', (ev) => { ui.slidesFocus = !!ev.target.closest('#slides-panel'); }, true);
  // buttons in the format bar must not steal the text selection
  document.addEventListener('mousedown', (ev) => { if (ev.target.closest('.toolbar button, .side button, .menubar button') && ed.editing) ev.preventDefault(); }, true);

  Object.assign(ui, { menuNode, buildMenubar, has, el1, texty, MENUS });
})(window.S);
