// Toolbars, format bar and the right-hand sidebar (Format / Slide / Animate).
(function (S) {
  const { $, $$, h, svg, bus, clamp, toast } = S;
  const ed = S.ed, ui = S.ui, M = S.model;
  const P = (S.panels = {});

  // ---------- icons (24x24, stroke) ----------
  const IC = {
    undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3', redo: 'M15 14l5-5-5-5M20 9H10a6 6 0 000 12h3', cursor: 'M5 3l14 7-6 2-2 6z',
    text: 'M5 6V4h14v2M12 4v16M9 20h6', shape: 'M3 13h8v8H3zM21 8a4 4 0 11-8 0 4 4 0 018 0z', line: 'M4 20L20 4', arrow: 'M4 20L20 4M10 4h10v10',
    image: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M8.5 9.5h.01', table: 'M3 4h18v16H3zM3 10h18M3 15h18M9 4v16M15 4v16', chart: 'M4 20V4M4 20h16M8 16v-5M12 16V8M16 16v-3',
    emoji: 'M12 21a9 9 0 100-18 9 9 0 000 18zM8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01', bold: 'M7 5h6a3.5 3.5 0 010 7H7zM7 12h7a3.5 3.5 0 010 7H7z',
    italic: 'M10 4h8M6 20h8M15 4L9 20', underline: 'M7 4v7a5 5 0 0010 0V4M5 21h14', strike: 'M5 12h14M16 7c0-2-2-3-4-3s-4 1-4 3 2 3 4 3M8 17c0 2 2 3 4 3s4-1 4-3',
    alignL: 'M4 6h16M4 10h10M4 14h16M4 18h10', alignC: 'M4 6h16M7 10h10M4 14h16M7 18h10', alignR: 'M4 6h16M10 10h10M4 14h16M10 18h10', justify: 'M4 6h16M4 10h16M4 14h16M4 18h16',
    bullets: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01', numbers: 'M10 6h10M10 12h10M10 18h10M4 5l1-1v4M4 14h2l-2 3h2', indent: 'M4 6h16M10 10h10M10 14h10M4 18h16M4 9l3 3-3 3', outdent: 'M4 6h16M10 10h10M10 14h10M4 18h16M7 9l-3 3 3 3',
    fill: 'M4 14l8-8 6 6-8 8zM18 15s2 2.5 2 4a2 2 0 01-4 0c0-1.5 2-4 2-4z', pen: 'M4 20l4-1 11-11-3-3L5 16zM14 6l3 3', hl: 'M4 21h16M7 16l7-9 3 2-6 9z', link: 'M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1',
    lh: 'M4 6h10M4 12h10M4 18h10M19 4v16M17 6l2-2 2 2M17 18l2 2 2-2', play: 'M6 4l14 8-14 8z', lock: 'M6 11h12v9H6zM8 11V8a4 4 0 018 0v3', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14',
    flipH: 'M12 3v18M8 7L3 12l5 5zM16 7l5 5-5 5z', flipV: 'M3 12h18M7 8l5-5 5 5zM7 16l5 5 5-5z', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13', copy: 'M8 8h12v12H8zM4 16V4h12', group: 'M3 3h8v8H3zM13 13h8v8h-8zM11 7h4v4',
  };
  const icon = (n, s = 18) => svg('svg', { width: s, height: s, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' }, svg('path', { d: IC[n] }));
  P.icon = icon;

  const btn = (ic, title, fn, o = {}) => h('button', { class: 'ib ' + (o.cls || ''), title, 'aria-label': title, onclick: fn, ...(o.attrs || {}) }, typeof ic === 'string' && IC[ic] ? icon(ic) : ic);
  const cmdBtn = (ic, id) => { const c = ui.cmds[id]; const b = btn(ic, c.label + (c.keys ? '  (' + ui.keyLabel(c.keys.split('|')[0]) + ')' : ''), () => ui.run(id)); b.dataset.cmd = id; return b; };

  // ---------- main toolbar ----------
  function shapeThumb(s) {
    const sv = svg('svg', { width: 28, height: 28, viewBox: '0 0 28 28' });
    sv.append(svg('path', { d: S.render.scalePath(s.d(s.adj?.def, 24, 24), 24, 24), transform: 'translate(2 2)', fill: 'currentColor', 'fill-opacity': 0.15, stroke: 'currentColor', 'stroke-width': 1.4, 'fill-rule': s.evenodd ? 'evenodd' : 'nonzero' }));
    return sv;
  }
  function buildToolbar() {
    const tb = $('#toolbar');
    const sep = () => h('span', { class: 'sep' });
    const shapeBtn = btn('shape', 'Shapes', () => {
      const p = ui.popover(shapeBtn, h('div', { class: 'shape-gal' }, S.shapes.list.map((s) => h('button', { class: 'ib', title: s.label, 'aria-label': s.label, onclick: () => { p.close(); ui.run('insert.shape.' + s.k); } }, shapeThumb(s)))));
    });
    const lineBtn = btn('line', 'Lines', () => { const p = ui.popover(lineBtn, h('div', { class: 'menu' }, [['insert.line', 'line'], ['insert.arrow', 'arrow']].map(([id, ic]) => h('div', { class: 'menu-item', onclick: () => { p.close(); ui.run(id); } }, icon(ic), ' ', ui.cmds[id].label)))); });
    const imgBtn = btn('image', 'Image', () => { const p = ui.popover(imgBtn, h('div', { class: 'menu' }, [['insert.image', 'From computer\u2026'], ['insert.imageUrl', 'From URL\u2026']].map(([id, l]) => h('div', { class: 'menu-item', onclick: () => { p.close(); ui.run(id); } }, l)))); });
    const tblBtn = btn('table', 'Table', () => {
      const grid = h('div', { class: 'tgrid' }), lab = h('div', { class: 'muted tlab' }, 'Insert table');
      for (let r = 1; r <= 6; r++) for (let c = 1; c <= 8; c++) grid.append(h('div', { class: 'tcell', 'data-r': r, 'data-c': c, onmouseenter: () => { $$('.tcell', grid).forEach((n) => n.classList.toggle('on', +n.dataset.r <= r && +n.dataset.c <= c)); lab.textContent = `${r} \u00D7 ${c}`; }, onclick: () => { p.close(); ed.insertTable(r, c); } }));
      const p = ui.popover(tblBtn, h('div', {}, grid, lab));
    });
    const chartBtn = btn('chart', 'Chart', () => { const p = ui.popover(chartBtn, h('div', { class: 'menu' }, ['column', 'bar', 'line', 'area', 'pie', 'donut', 'scatter'].map((k) => h('div', { class: 'menu-item', onclick: () => { p.close(); ui.run('insert.chart.' + k); } }, k[0].toUpperCase() + k.slice(1))))); });
    const toolBtn = (ic, t, tool) => { const b = btn(ic, t, () => ed.setTool(ed.tool && ed.tool.type === tool.type ? null : tool)); b.dataset.tool = tool.type; return b; };
    tb.append(cmdBtn('undo', 'edit.undo'), cmdBtn('redo', 'edit.redo'), sep(),
      h('button', { id: 'btn-zoom2', class: 'zoombtn', title: 'Zoom', onclick: (ev) => { const p = ui.popover(ev.currentTarget, h('div', { class: 'menu' }, [['Fit', 'fit'], ['50%', 0.5], ['75%', 0.75], ['100%', 1], ['150%', 1.5], ['200%', 2]].map(([l, z]) => h('div', { class: 'menu-item', onclick: () => { p.close(); ed.setZoom(z); } }, l)))); } }, h('span', { id: 'zoom-label' }, '100%'), ' \u25BE'), sep(),
      btn('cursor', 'Select', () => ed.setTool(null), { cls: 'tool-select' }), toolBtn('text', 'Text box (T)', { type: 'text' }), shapeBtn, lineBtn, imgBtn, tblBtn, chartBtn, btn('emoji', 'Emoji', () => ui.run('insert.emoji')), sep(),
      h('span', { class: 'spacer' }), h('button', { class: 'tb-text', id: 'btn-design', title: 'Theme, layout, background, transitions', onclick: () => bus.emit('toggle-side') }, 'Design'));
    bus.on('tool', () => { $$('[data-tool]', tb).forEach((b) => b.classList.toggle('active', !!ed.tool && ed.tool.type === b.dataset.tool)); $('.tool-select', tb).classList.toggle('active', !ed.tool); });
    bus.on('history', () => { $$('[data-cmd]', tb).forEach((b) => (b.disabled = !!(ui.cmds[b.dataset.cmd].enabled && !ui.cmds[b.dataset.cmd].enabled()))); });
  }

  // ---------- format bar ----------
  let colorChips = {};
  function buildFmtbar() {
    const fb = $('#fmtbar');
    const sep = () => h('span', { class: 'sep' });
    const font = h('select', { class: 'fsel', 'aria-label': 'Font', title: 'Font', onchange: (ev) => S.rich.apply('ff', ev.target.value) });
    const size = h('input', { type: 'number', class: 'fsize', min: 6, max: 400, 'aria-label': 'Font size', title: 'Font size', onchange: (ev) => S.rich.apply('fs', clamp(+ev.target.value || 24, 6, 400)) });
    const chipBtn = (name, ic, title, fn) => { const chip = h('span', { class: 'chipbar' }); colorChips[name] = chip; return h('button', { class: 'ib', title, 'aria-label': title, onclick: (ev) => fn(ev.currentTarget) }, icon(ic), chip); };
    const stateBtn = (key, ic, id) => { const b = cmdBtn(ic, id); b.dataset.state = key; return b; };
    const alBtn = (k, ic) => { const b = cmdBtn(ic, 'fmt.al.' + k); b.dataset.al = k; return b; };
    fb.append(font, h('div', { class: 'stepper' }, btn('minus', 'Decrease font size', () => ui.run('fmt.sizeDown')), size, btn('plus', 'Increase font size', () => ui.run('fmt.sizeUp'))), sep(),
      stateBtn('b', 'bold', 'fmt.bold'), stateBtn('i', 'italic', 'fmt.italic'), stateBtn('u', 'underline', 'fmt.underline'), stateBtn('s', 'strike', 'fmt.strike'),
      chipBtn('c', 'text', 'Text colour', (a) => { const st = S.rich.state() || {}; ui.colorPicker(a, { value: st.c, label: 'Text colour', onPick: (c) => S.rich.apply('c', c) }); }),
      chipBtn('hl', 'hl', 'Highlight', (a) => ui.colorPicker(a, { none: true, label: 'Highlight', onPick: (c) => S.rich.apply('hl', c) })), sep(),
      chipBtn('fill', 'fill', 'Fill colour', (a) => fillFor(a)), chipBtn('stroke', 'pen', 'Border / line colour', (a) => strokeFor(a)),
      h('select', { class: 'fsel sm', id: 'fb-sw', title: 'Border width', 'aria-label': 'Border width', onchange: (ev) => ed.mutate((e) => { e.sw = +ev.target.value; if (e.sw && !e.stroke) e.stroke = ed.theme().text; }) }, [0, 1, 2, 3, 4, 6, 8, 12, 16].map((n) => h('option', { value: n }, n ? n + ' px' : 'No border'))),
      h('select', { class: 'fsel sm', id: 'fb-dash', title: 'Border style', 'aria-label': 'Border style', onchange: (ev) => ed.mutate((e) => { e.dash = ev.target.value; }) }, [['solid', 'Solid'], ['dash', 'Dashed'], ['dot', 'Dotted']].map(([v, l]) => h('option', { value: v }, l))), sep(),
      alBtn('left', 'alignL'), alBtn('center', 'alignC'), alBtn('right', 'alignR'), alBtn('justify', 'justify'), sep(),
      stateBtn('bu', 'bullets', 'fmt.bullets'), stateBtn('num', 'numbers', 'fmt.numbers'), cmdBtn('outdent', 'fmt.outdent'), cmdBtn('indent', 'fmt.indent'),
      btn('lh', 'Line spacing', (ev) => { const a = ev.currentTarget; const p = ui.popover(a, h('div', { class: 'menu' }, [1, 1.15, 1.5, 2, 2.5].map((v) => h('div', { class: 'menu-item', onclick: () => { p.close(); S.rich.apply('ls', v); } }, v + (v === 1.15 ? ' (default)' : ''))))); }), cmdBtn('link', 'insert.link'));
    $$('.fsel:not(.sm)', fb).forEach((s) => { M.FONTS.forEach((f) => s.append(h('option', { value: f }, f))); });
    P.font = font; P.size = size;
  }
  function fillFor(anchor) {
    const e = ed.selEls()[0];
    if (!e) return;
    if (e.type === 'table') return ui.colorPicker(anchor, { none: true, label: 'Cell fill', onPick: (c) => ed.mutate((t) => S.cells.eachSel(t, (cell) => (cell.fill = c))) });
    ui.fillPicker(anchor, { value: e.fill, onChange: (f) => ed.mutate((x) => { if ('fill' in x) x.fill = f; }, { commit: false }), label: 'Fill' });
    const stop = () => ed.commit();
    document.addEventListener('pointerup', stop, { once: true });
  }
  function strokeFor(anchor) {
    const e = ed.selEls()[0];
    if (!e) return;
    ui.colorPicker(anchor, { value: e.stroke, none: true, label: 'Border colour', onPick: (c) => ed.mutate((x) => { x.stroke = c; if (c && !x.sw) x.sw = x.type === 'line' ? 4 : 2; if (!c) x.sw = 0; }) });
  }

  function updateFmt() {
    const fb = $('#fmtbar');
    if (!fb.firstChild) return;
    const els = ed.selEls();
    const st = S.rich.state();
    const textOK = !!st && (ed.editing || els.some((e) => e.paras || e.type === 'table' || e.type === 'chart'));
    const shapeOK = els.some((e) => 'fill' in e || e.type === 'table' || e.type === 'image' || e.type === 'line');
    const lineOK = els.some((e) => 'stroke' in e);
    $$('.fsel:not(.sm), .fsize, [data-state], [data-al], .fmtbar .stepper button', fb).forEach((n) => (n.disabled = !textOK));
    ['fb-sw', 'fb-dash'].forEach((id) => ($('#' + id).disabled = !lineOK));
    fb.querySelectorAll('.chipbar').forEach((c) => c.parentElement.disabled = false);
    if (st) {
      if (document.activeElement !== P.font) { if (![...P.font.options].some((o) => o.value === st.ff)) P.font.append(h('option', { value: st.ff }, st.ff)); P.font.value = st.ff; }
      if (document.activeElement !== P.size) P.size.value = st.fs;
      $$('[data-state]', fb).forEach((b) => b.classList.toggle('active', b.dataset.state === 'bu' ? st.bu === 'dot' : b.dataset.state === 'num' ? st.bu === 'num' : !!st[b.dataset.state]));
      $$('[data-al]', fb).forEach((b) => b.classList.toggle('active', b.dataset.al === st.al));
      colorChips.c.style.background = st.c || 'transparent';
      colorChips.hl.style.background = st.hl || 'transparent';
    }
    const e = els[0];
    colorChips.fill.style.background = !e ? 'transparent' : typeof e.fill === 'string' ? e.fill : e.fill && e.fill.g ? `linear-gradient(90deg,${e.fill.g[0]},${e.fill.g[1]})` : 'transparent';
    colorChips.stroke.style.background = (e && e.stroke) || 'transparent';
    if (e && lineOK) { $('#fb-sw').value = String([0, 1, 2, 3, 4, 6, 8, 12, 16].includes(e.sw) ? e.sw : 2); $('#fb-dash').value = e.dash || 'solid'; }
  }

  // ---------- sidebar ----------
  let tab = 'slide', userTab = false, updaters = [];
  const TABS = [['format', 'Format'], ['slide', 'Slide'], ['animate', 'Animate']];
  const OPEN = ['Size & position', 'Fill & line', 'Image', 'Table', 'Chart', 'Line', 'Layout', 'Selected object', 'Animation order'];
  const sec = (title, ...kids) => h('details', { class: 'sec', open: OPEN.includes(title) }, h('summary', {}, title), h('div', { class: 'sec-body' }, kids));
  const live = (fn) => ed.mutate(fn, { commit: false });
  const done = () => { ed.commit(); };
  const track = (fn) => { updaters.push(fn); fn(); };

  const numF = (label, get, set, o = {}) => {
    const i = h('input', { type: 'number', min: o.min, max: o.max, step: o.step || 1, 'aria-label': label, oninput: (ev) => { if (ev.target.value !== '' && Number.isFinite(+ev.target.value)) set(+ev.target.value); }, onchange: done });
    track(() => { if (document.activeElement !== i) i.value = round(get(), o.dec || 0); });
    return h('label', { class: 'fld' }, label, i);
  };
  const round = S.round;
  const rangeF = (label, get, set, o) => {
    const i = h('input', { type: 'range', min: o.min, max: o.max, step: o.step, 'aria-label': label, oninput: (ev) => set(+ev.target.value), onchange: done });
    track(() => { i.value = get(); });
    return h('label', { class: 'fld' }, label, i);
  };
  const selF = (label, opts, get, set) => {
    const s = h('select', { 'aria-label': label, onchange: (ev) => { set(ev.target.value); done(); } }, opts.map(([v, l]) => h('option', { value: v }, l)));
    track(() => { s.value = get(); });
    return h('label', { class: 'fld' }, label, s);
  };
  const checkF = (label, get, set) => {
    const c = h('input', { type: 'checkbox', onchange: (ev) => { set(ev.target.checked); done(); } });
    track(() => { c.checked = !!get(); });
    return h('label', { class: 'fld chk' }, c, label);
  };
  const colorF = (label, get, set, o = {}) => {
    const chip = h('span', { class: 'chip' });
    const b = h('button', { class: 'colorbtn', 'aria-label': label, onclick: () => ui.colorPicker(b, { value: get(), none: o.none, label, onPick: (c) => { set(c); done(); } }) }, chip, h('span', { class: 'mono' }, ''));
    track(() => { const c = get(); chip.style.background = c || 'transparent'; chip.classList.toggle('none', !c); b.lastChild.textContent = c || 'None'; });
    return h('label', { class: 'fld' }, label, b);
  };
  const fillF = (label, get, set) => {
    const chip = h('span', { class: 'chip' });
    const b = h('button', { class: 'colorbtn', onclick: () => { ui.fillPicker(b, { value: get(), label, onChange: (f) => { set(f); refresh(); } }); document.addEventListener('pointerup', () => setTimeout(done, 0), { once: true }); } }, chip, h('span', { class: 'mono' }, ''));
    const refresh = () => { const f = get(); chip.style.background = typeof f === 'string' ? f : f && f.g ? `linear-gradient(90deg,${f.g[0]},${f.g[1]})` : 'transparent'; chip.classList.toggle('none', !f); b.lastChild.textContent = typeof f === 'string' ? f : f ? 'Gradient' : 'None'; };
    track(refresh);
    return h('label', { class: 'fld' }, label, b);
  };
  const row = (...c) => h('div', { class: 'frow' }, c);
  const btnRow = (...c) => h('div', { class: 'btnrow' }, c);
  const tbtn = (label, fn, o = {}) => h('button', { class: o.cls || '', onclick: fn, title: o.title, disabled: o.disabled }, label);

  const first = () => ed.selEls()[0];
  const allOf = (k) => (e) => e[k];
  const set = (k, post) => (v) => live((e) => { e[k] = v; post && post(e); });

  function formatTab(box) {
    const els = ed.selEls(), e = els[0];
    if (!e) { box.append(h('div', { class: 'empty' }, 'Select an object to format it.', h('br'), h('span', { class: 'muted' }, 'Double-click text to edit. Drag on the slide to marquee-select.'))); return; }
    const one = els.length === 1;
    const type = one ? e.type : 'multi';
    if (one) {
      box.append(sec('Size & position',
        row(numF('X', () => first().x, (v) => live((x) => (x.x = v))), numF('Y', () => first().y, (v) => live((x) => (x.y = v)))),
        e.type === 'line' ? row(numF('Length', () => first().w, (v) => live((x) => (x.w = Math.max(1, v)))), numF('Angle', () => first().rot, (v) => live((x) => (x.rot = v)))) :
          [row(numF('W', () => first().w, (v) => live((x) => { x.w = Math.max(1, v); if (x.type === 'text') ; })), numF('H', () => first().h, (v) => live((x) => { x.h = Math.max(1, v); if (x.type === 'text') x.autoh = false; }))), row(numF('Rotate', () => first().rot, (v) => live((x) => (x.rot = v))), h('span'))],
        btnRow(cmdIcon('flipH', 'arr.flipH'), cmdIcon('flipV', 'arr.flipV'), cmdIcon('lock', 'arr.lock'), cmdIcon('copy', 'edit.duplicate'), cmdIcon('trash', 'edit.delete'))));
    }
    box.append(sec(one ? 'Arrange' : `${els.length} objects`,
      btnRow(...['front', 'fwd', 'back', 'bottom'].map((k) => tbtn({ front: 'Front', fwd: 'Forward', back: 'Backward', bottom: 'Back' }[k], () => ui.run('arr.' + k)))),
      btnRow(...['l', 'ch', 'r', 't', 'cv', 'b'].map((k) => tbtn({ l: 'Left', ch: 'Center', r: 'Right', t: 'Top', cv: 'Middle', b: 'Bottom' }[k], () => ui.run('align.' + k), { title: ui.cmds['align.' + k].label }))),
      els.length > 2 ? btnRow(tbtn('Distribute H', () => ui.run('dist.h')), tbtn('Distribute V', () => ui.run('dist.v'))) : null,
      els.length > 1 ? btnRow(tbtn('Group', () => ui.run('arr.group'))) : null, els.some((x) => x.type === 'group') ? btnRow(tbtn('Ungroup', () => ui.run('arr.ungroup'))) : null));

    if (one && (e.type === 'shape' || e.type === 'text')) {
      const def = () => S.shapes.get(first().shape);
      box.append(sec('Shape',
        selF('Type', S.shapes.list.map((s) => [s.k, s.label]), () => first().shape, (v) => live((x) => { x.shape = v; x.adj = null; })),
        h('div', { id: 'adj-slot' })));
      const slot = $('#adj-slot', box);
      const buildAdj = () => { slot.replaceChildren(); const a = def().adj; if (a) slot.append(rangeF(a.label, () => first().adj ?? a.def, (v) => live((x) => (x.adj = v)), { min: a.min, max: a.max, step: a.step })); };
      buildAdj();
    }
    if (els.some((x) => 'fill' in x)) {
      box.append(sec('Fill & line',
        fillF('Fill', () => first().fill, (f) => live((x) => { if ('fill' in x) x.fill = f; })),
        colorF('Line colour', () => first().stroke, (c) => live((x) => { if (!('stroke' in x)) return; x.stroke = c; if (c && !x.sw) x.sw = x.type === 'line' ? 4 : 2; if (!c) x.sw = 0; }), { none: true }),
        row(numF('Width', () => first().sw || 0, (v) => live((x) => { if (!('stroke' in x)) return; x.sw = clamp(v, 0, 60); if (v > 0 && !x.stroke) x.stroke = ed.theme().text; }), { min: 0, max: 60 }),
          selF('Style', [['solid', 'Solid'], ['dash', 'Dashed'], ['dot', 'Dotted']], () => first().dash || 'solid', (v) => live((x) => (x.dash = v))))));
    }
    if (one && e.type === 'line') {
      box.append(sec('Line', colorF('Colour', () => first().stroke, (c) => live((x) => (x.stroke = c || x.stroke))), row(numF('Weight', () => first().sw, (v) => live((x) => (x.sw = clamp(v, 1, 60))), { min: 1, max: 60 }), selF('Style', [['solid', 'Solid'], ['dash', 'Dashed'], ['dot', 'Dotted']], () => first().dash, (v) => live((x) => (x.dash = v)))),
        row(selF('Start', [['none', 'None'], ['arrow', 'Arrow'], ['open', 'Open arrow'], ['dot', 'Dot']], () => first().ah, (v) => live((x) => (x.ah = v))), selF('End', [['none', 'None'], ['arrow', 'Arrow'], ['open', 'Open arrow'], ['dot', 'Dot']], () => first().at, (v) => live((x) => (x.at = v))))));
    }
    if (els.some((x) => x.paras && x.type !== 'line') && !els.some((x) => x.type === 'line')) {
      box.append(sec('Text box',
        row(selF('Vertical', [['top', 'Top'], ['middle', 'Middle'], ['bottom', 'Bottom']], () => first().va, (v) => live((x) => x.paras && (x.va = v))), numF('Padding', () => first().pad ?? 8, (v) => live((x) => x.paras && (x.pad = clamp(v, 0, 100))), { min: 0, max: 100 })),
        checkF('Resize shape to fit text', () => first().autoh, (v) => live((x) => { if (x.paras) x.autoh = v; })),
        row(numF('Line spacing', () => (first().paras[0] || {}).ls || 1.2, (v) => live((x) => x.paras && x.paras.forEach((p) => (p.ls = clamp(v, 0.6, 4)))), { min: 0.6, max: 4, step: 0.05, dec: 2 }), numF('Space before', () => (first().paras[0] || {}).sb || 0, (v) => live((x) => x.paras && x.paras.forEach((p) => (p.sb = clamp(v, 0, 200)))), { min: 0, max: 200 }))));
    }
    if (one && e.type === 'image') imageSection(box);
    if (one && e.type === 'table') tableSection(box);
    if (one && e.type === 'chart') chartSection(box);

    if (!els.every((x) => x.type === 'line')) box.append(sec('Effects',
      rangeF('Opacity', () => first().op, (v) => live((x) => (x.op = v)), { min: 0.05, max: 1, step: 0.05 }),
      checkF('Drop shadow', () => !!first().shadow, (on) => { live((x) => (x.shadow = on ? { x: 0, y: 6, b: 14, c: '#000000', o: 0.35 } : null)); bus.emit('sel'); }),
      first().shadow ? [row(numF('X', () => first().shadow?.x ?? 0, (v) => live((x) => x.shadow && (x.shadow.x = v))), numF('Y', () => first().shadow?.y ?? 0, (v) => live((x) => x.shadow && (x.shadow.y = v)))), row(numF('Blur', () => first().shadow?.b ?? 0, (v) => live((x) => x.shadow && (x.shadow.b = clamp(v, 0, 100)))), colorF('Colour', () => first().shadow?.c, (c) => live((x) => x.shadow && c && (x.shadow.c = c)))), rangeF('Shadow opacity', () => first().shadow?.o ?? 0.35, (v) => live((x) => x.shadow && (x.shadow.o = v)), { min: 0.05, max: 1, step: 0.05 })] : null));
    if (one) box.append(sec('Accessibility', h('label', { class: 'fld col' }, 'Alt text', h('textarea', { rows: 2, placeholder: 'Describe this object for screen readers', value: e.alt || '', oninput: (ev) => { first().alt = ev.target.value; }, onchange: done }))));
  }
  const cmdIcon = (ic, id) => { const c = ui.cmds[id]; const b = btn(ic, c.label, () => { ui.run(id); }); if (c.checked && c.checked()) b.classList.add('active'); return b; };

  function imageSection(box) {
    const c = (k) => () => first().crop[k] * 100;
    const setc = (k) => (v) => live((x) => { x.crop[k] = clamp(v / 100, 0, 0.9); const t = x.crop; if (t.l + t.r > 0.95) t[k] = 0.95 - (k === 'l' ? t.r : k === 'r' ? t.l : 0); if (t.t + t.b > 0.95) t[k] = 0.95 - (k === 't' ? t.b : t.t); });
    const f = (k) => () => first().flt[k];
    const setf = (k) => (v) => live((x) => (x.flt[k] = v));
    box.append(sec('Image',
      btnRow(tbtn('Crop', () => { ed.cropping = first().id; ed.drawSel(); toast('Drag the handles to crop. Esc when done.', 1800); }, { cls: 'primary' }), tbtn('Replace\u2026', () => { ed.replacing = true; $('#file-image').click(); }), tbtn('Reset', () => { ed.mutate((x) => { x.crop = { l: 0, t: 0, r: 0, b: 0 }; x.flt = { br: 1, co: 1, gr: 0, sa: 1, bl: 0 }; x.rad = 0; x.mask = 'rect'; }); bus.emit('sel'); }), tbtn('Fit to slide', () => ed.mutate((x) => { const k = Math.min(960 / x.w, 540 / x.h); x.w = Math.round(x.w * k); x.h = Math.round(x.h * k); ed.center(x); }))),
      selF('Mask', [['rect', 'Rectangle'], ['ellipse', 'Circle / ellipse']], () => first().mask, (v) => live((x) => (x.mask = v))),
      numF('Corner radius', () => first().rad, (v) => live((x) => (x.rad = clamp(v, 0, 500))), { min: 0, max: 500 })), sec('Crop (%)', row(numF('Left', c('l'), setc('l'), { max: 90 }), numF('Right', c('r'), setc('r'), { max: 90 })), row(numF('Top', c('t'), setc('t'), { max: 90 }), numF('Bottom', c('b'), setc('b'), { max: 90 }))),
    sec('Adjust', rangeF('Brightness', f('br'), setf('br'), { min: 0.2, max: 2, step: 0.05 }), rangeF('Contrast', f('co'), setf('co'), { min: 0.2, max: 2, step: 0.05 }), rangeF('Saturation', f('sa'), setf('sa'), { min: 0, max: 3, step: 0.05 }), rangeF('Grayscale', f('gr'), setf('gr'), { min: 0, max: 1, step: 0.05 }), rangeF('Blur', f('bl'), setf('bl'), { min: 0, max: 20, step: 0.5 }),
      h('div', { class: 'muted' }, 'Crop, mask and outline carry into PowerPoint; colour adjustments are web-only.')));
  }
  function tableSection(box) {
    box.append(sec('Table', checkF('Header row', () => first().hdr, (v) => live((x) => (x.hdr = v))), checkF('Banded rows', () => first().band, (v) => live((x) => (x.band = v))),
      colorF('Header colour', () => first().ac, (c) => live((x) => c && (x.ac = c))), colorF('Border colour', () => first().bc, (c) => live((x) => c && (x.bc = c))),
      btnRow(tbtn('+ Row', () => ui.run('table.rowBelow')), tbtn('+ Column', () => ui.run('table.colRight')), tbtn('\u2212 Row', () => ui.run('table.delRow')), tbtn('\u2212 Column', () => ui.run('table.delCol'))),
      h('div', { class: 'muted' }, 'Click a cell (Shift-click to extend) then use the format bar. Double-click to type. Tab moves to the next cell.')));
  }
  function chartSection(box) {
    box.append(sec('Chart', selF('Type', ['column', 'bar', 'line', 'area', 'pie', 'donut', 'scatter'].map((k) => [k, k[0].toUpperCase() + k.slice(1)]), () => first().ck, (v) => live((x) => (x.ck = v))),
      h('label', { class: 'fld col' }, 'Title', h('input', { type: 'text', value: first().title, oninput: (ev) => live((x) => (x.title = ev.target.value)), onchange: done })),
      checkF('Legend', () => first().legend, (v) => live((x) => (x.legend = v))), checkF('Grid lines', () => first().grid, (v) => live((x) => (x.grid = v))), checkF('Data labels', () => first().labels, (v) => live((x) => (x.labels = v))), checkF('Stacked', () => first().stack, (v) => live((x) => (x.stack = v))),
      btnRow(tbtn('Edit data\u2026', () => ui.chartDialog(first()), { cls: 'primary' }))));
  }

  // ----- Slide tab -----
  function slideTab(box) {
    const s = ed.slide();
    const layouts = h('div', { class: 'layouts' }, M.LAYOUTS.map(([k, l]) => h('button', { class: s.layout === k ? 'active' : '', title: l, onclick: () => ui.run('slide.layout.' + k) }, l)));
    const themes = h('div', { class: 'themes' }, Object.entries(M.THEMES).map(([n, t]) => h('button', { class: 'theme' + (ed.doc.theme === n ? ' on' : ''), title: n, onclick: () => ui.setTheme(n) }, h('span', { class: 'th-prev', style: { background: t.bg } }, h('b', { style: { color: t.text, fontFamily: t.hf } }, 'Aa'), h('i', { style: { background: t.acc[0] } }), h('i', { style: { background: t.acc[1] } }), h('i', { style: { background: t.acc[2] } })), h('span', {}, n))));
    const bgChip = h('span', { class: 'chip' });
    const bgBtn = h('button', { class: 'colorbtn', onclick: () => { ui.fillPicker(bgBtn, { value: s.bg.g ? { g: s.bg.g, a: s.bg.a } : s.bg.c, none: false, label: 'Background', onChange: (f) => { delete s.bg.img; if (typeof f === 'string') { s.bg.c = f; delete s.bg.g; delete s.bg.a; } else if (f) { s.bg.g = f.g; s.bg.a = f.a; } ed.renderStage(); ed.refreshThumb(ed.cur); paint(); } }); document.addEventListener('pointerup', () => setTimeout(ed.commit, 0), { once: true }); } }, bgChip, 'Background');
    const paint = () => { bgChip.style.background = s.bg.g ? `linear-gradient(90deg,${s.bg.g[0]},${s.bg.g[1]})` : s.bg.c; };
    paint();
    box.append(sec('Layout', layouts),
      sec('Background', bgBtn, btnRow(tbtn('Image\u2026', () => { ed.bgPick = true; $('#file-image').click(); }), s.bg.img ? tbtn('Remove image', () => { delete s.bg.img; ed.renderAll(); ed.commit(); bus.emit('sel'); }) : null, tbtn('Apply to all', () => { ed.doc.slides.forEach((x) => (x.bg = JSON.parse(JSON.stringify(s.bg)))); ed.renderAll(); ed.commit(); }))),
      sec('Theme', themes, h('div', { class: 'muted' }, 'Switching theme recolours matching colours and swaps heading/body fonts on every slide.')),
      sec('Transition', selF('Effect', [['none', 'None'], ['fade', 'Fade'], ['push', 'Push'], ['wipe', 'Wipe'], ['zoom', 'Zoom'], ['flip', 'Flip'], ['cube', 'Cube']], () => s.trans.k, (v) => { [...ed.slideSel].forEach((i) => (ed.doc.slides[i].trans.k = v)); }), numF('Duration (ms)', () => s.trans.d, (v) => { s.trans.d = clamp(v, 100, 3000); }, { min: 100, max: 3000, step: 100 }), btnRow(tbtn('Apply to all slides', () => { ed.doc.slides.forEach((x) => (x.trans = { ...s.trans })); ed.renderSlideList(); ed.commit(); toast('Transition applied to all slides'); }))),
      sec('Footer', checkF('Slide numbers', () => ed.doc.footer.num, (v) => { ed.doc.footer.num = v; ed.renderAll(); }), h('label', { class: 'fld col' }, 'Footer text', h('input', { type: 'text', value: ed.doc.footer.text, oninput: (ev) => { ed.doc.footer.text = ev.target.value; ed.renderStage(); }, onchange: () => { ed.renderAll(); ed.commit(); } }))),
      sec('Slide', checkF('Skip in presentation', () => s.hidden, (v) => { [...ed.slideSel].forEach((i) => (ed.doc.slides[i].hidden = v)); ed.renderSlideList(); })));
  }

  // ----- Animate tab -----
  const ANIMS = [['', 'None'], ['fade', 'Fade'], ['fly', 'Fly'], ['zoom', 'Zoom'], ['wipe', 'Wipe'], ['spin', 'Spin'], ['bounce', 'Bounce'], ['pulse', 'Pulse (emphasis)']];
  function animateTab(box) {
    const els = ed.slide().els;
    const e = first();
    if (e) {
      const a = () => e.anim;
      const mkAnim = (patch) => { e.anim = e.anim || { k: 'fade', trig: 'click', d: 500, dl: 0, dir: 'l', out: false }; Object.assign(e.anim, patch); if (!e.anim.k) e.anim = null; };
      box.append(sec('Selected object',
        selF('Effect', ANIMS, () => (a() ? a().k : ''), (v) => { mkAnim({ k: v }); bus.emit('sel'); }),
        a() ? [checkF('Exit (instead of entrance)', () => a().out, (v) => mkAnim({ out: v })), a().k !== 'pulse' ? null : null,
          selF('Start', [['click', 'On click'], ['with', 'With previous'], ['after', 'After previous']], () => a().trig, (v) => mkAnim({ trig: v })),
          ['fly', 'wipe'].includes(a().k) ? selF('Direction', [['l', 'From left'], ['r', 'From right'], ['t', 'From top'], ['b', 'From bottom']], () => a().dir, (v) => mkAnim({ dir: v })) : null,
          row(numF('Duration', () => a().d, (v) => mkAnim({ d: clamp(v, 50, 5000) }), { step: 50 }), numF('Delay', () => a().dl, (v) => mkAnim({ dl: clamp(v, 0, 10000) }), { step: 100 }))] : null));
    }
    const animated = els.filter((x) => x.anim);
    box.append(sec('Animation order', animated.length ? h('ol', { class: 'anim-list' }, animated.map((x) => h('li', { class: ed.sel.includes(x.id) ? 'on' : '', onclick: () => ed.select([x.id]) }, h('span', {}, (M.plainOf(x).split('\n')[0] || x.type).slice(0, 24) || x.type), h('em', {}, ` ${x.anim.out ? 'exit ' : ''}${x.anim.k} \u00B7 ${x.anim.trig}`)))) : h('div', { class: 'muted' }, 'No animations on this slide. Select an object and pick an effect.'), h('div', { class: 'muted' }, 'Order follows stacking order (back to front). Use Arrange to reorder.'), btnRow(tbtn('Preview slide', () => S.present.preview(), { cls: 'primary', disabled: !animated.length }))));
  }

  function renderSide() {
    updaters = [];
    const box = $('#side-body');
    box.replaceChildren();
    $$('#side-tabs button').forEach((b) => { b.classList.toggle('active', b.dataset.tab === tab); b.setAttribute('aria-selected', String(b.dataset.tab === tab)); });
    ({ format: formatTab, slide: slideTab, animate: animateTab })[tab](box);
  }
  function setTab(t, user) { tab = t; if (user) userTab = true; renderSide(); }
  let sideTimer = 0;
  function buildSide() {
    const tabs = $('#side-tabs');
    TABS.forEach(([k, l]) => tabs.append(h('button', { role: 'tab', 'data-tab': k, onclick: () => setTab(k, true) }, l)));
    bus.on('sel', () => {
      if (!userTab || tab === 'format' || tab === 'slide') { if (ed.sel.length && tab === 'slide') tab = 'format'; else if (!ed.sel.length && tab === 'format') tab = 'slide'; }
      clearTimeout(sideTimer);
      sideTimer = setTimeout(() => { renderSide(); updateFmt(); }, 0);
    });
    bus.on('geo', () => { updaters.forEach((f) => f()); updateFmt(); });
    bus.on('history', () => { updateFmt(); });
    bus.on('rich-sel', updateFmt);
    bus.on('format-tab', (t) => setTab(t === 'image' ? 'format' : t, true));
  }

  P.init = () => { buildToolbar(); buildFmtbar(); buildSide(); renderSide(); updateFmt(); bus.emit('tool'); };
  P.renderSide = renderSide; P.updateFmt = updateFmt;
})(window.S);
