// In-place rich text editing (contenteditable <-> paragraph/run model) and table cell editing.
(function (S) {
  const { $, $$, bus, clamp, rgbToHex } = S;
  const ed = S.ed;
  const rich = (S.rich = { saved: null });

  const BLOCK = /^(DIV|P|LI|UL|OL|H[1-6]|BLOCKQUOTE|PRE|TR|TABLE)$/;
  const SIZE_PX = { 1: 10, 2: 13, 3: 16, 4: 18, 5: 24, 6: 32, 7: 48 };

  const firstFont = (f) => (f || '').split(',')[0].replace(/["']/g, '').trim();

  function styleOf(node, st) {
    const s = { ...st };
    const tag = node.nodeName;
    if (tag === 'B' || tag === 'STRONG') s.b = true;
    if (tag === 'I' || tag === 'EM') s.i = true;
    if (tag === 'U') s.u = true;
    if (tag === 'S' || tag === 'STRIKE' || tag === 'DEL') s.s = true;
    if (tag === 'A' && /^(https?:|mailto:)/i.test(node.getAttribute('href') || '')) s.link = node.getAttribute('href');
    if (tag === 'FONT') {
      if (node.getAttribute('color')) s.c = rgbToHex(node.color) || (S.hexOk(node.getAttribute('color')) ? node.getAttribute('color') : s.c);
      if (node.getAttribute('face')) s.ff = firstFont(node.getAttribute('face'));
      if (node.getAttribute('size')) s.fs = SIZE_PX[node.getAttribute('size')] || s.fs;
    }
    const cs = node.style;
    if (cs) {
      if (cs.fontWeight) s.b = cs.fontWeight === 'bold' || cs.fontWeight === 'bolder' || +cs.fontWeight >= 600;
      if (cs.fontStyle) s.i = cs.fontStyle === 'italic';
      const td = cs.textDecorationLine || cs.textDecoration || '';
      if (td) { s.u = td.includes('underline'); s.s = td.includes('line-through'); if (td === 'none') { s.u = false; s.s = false; } }
      if (cs.color) s.c = rgbToHex(cs.color) || (S.hexOk(cs.color) ? cs.color : s.c);
      if (cs.backgroundColor && cs.backgroundColor !== 'transparent') s.hl = rgbToHex(cs.backgroundColor) || s.hl;
      if (cs.fontSize && cs.fontSize.endsWith('px')) s.fs = Math.round(parseFloat(cs.fontSize));
      else if (cs.fontSize && /^(x{1,2}-)?(small|large)$|^xxx-large$|^medium$/.test(cs.fontSize)) s.fs = { 'xx-small': 10, 'x-small': 11, small: 13, medium: 16, large: 18, 'x-large': 24, 'xx-large': 32, 'xxx-large': 48 }[cs.fontSize] || s.fs;
      if (cs.fontFamily) s.ff = firstFont(cs.fontFamily);
    }
    return s;
  }

  // contenteditable DOM -> paragraphs (only style differing from the element's base style is stored)
  function parse(txt, e) {
    const base = e.ts, paras = [];
    let cur = null;
    const begin = (el) => {
      const p = S.model.mkPara('');
      if (el && el.style) {
        const al = el.style.textAlign;
        if (['left', 'center', 'right', 'justify'].includes(al) && al !== e.al) p.al = al;
        if (el.dataset && ['dot', 'num'].includes(el.dataset.bu)) p.bu = el.dataset.bu;
        if (el.dataset && el.dataset.lv) p.lv = clamp(+el.dataset.lv || 0, 0, 5);
        if (el.style.lineHeight && !isNaN(+el.style.lineHeight)) p.ls = +el.style.lineHeight;
        if (el.style.marginTop && el.style.marginTop.endsWith('px')) p.sb = Math.round(parseFloat(el.style.marginTop));
      }
      paras.push(p);
      return p;
    };
    const add = (t, st) => {
      if (!t) return;
      if (!cur) cur = begin(null);
      cur.runs.push({ t, st });
    };
    const walk = (parent, st) => {
      [...parent.childNodes].forEach((n, idx, arr) => {
        if (n.nodeType === 3) return add(n.nodeValue.replace(/\u200b/g, ''), st);
        if (n.nodeType !== 1) return;
        if (n.nodeName === 'BR') {
          if (idx === arr.length - 1 || (cur == null)) { if (!cur) cur = begin(null); return; }
          return add('\n', st);
        }
        if (BLOCK.test(n.nodeName)) {
          cur = begin(n);
          walk(n, styleOf(n, st));
          cur = null;
          return;
        }
        walk(n, styleOf(n, st));
      });
    };
    walk(txt, {});
    const diff = (st) => {
      const r = {};
      if (st.b != null && !!st.b !== !!base.b) r.b = !!st.b;
      if (st.i != null && !!st.i !== !!base.i) r.i = !!st.i;
      if (st.u != null && !!st.u !== !!base.u) r.u = !!st.u;
      if (st.s != null && !!st.s !== !!base.s) r.s = !!st.s;
      if (st.c && st.c !== base.c) r.c = st.c;
      if (st.hl) r.hl = st.hl;
      if (st.fs && st.fs !== base.fs) r.fs = st.fs;
      if (st.ff && st.ff !== base.ff) r.ff = st.ff;
      if (st.link) r.link = st.link;
      return r;
    };
    for (const p of paras) {
      const out = [];
      for (const r of p.runs) {
        const props = diff(r.st), last = out[out.length - 1];
        if (last && JSON.stringify({ ...last, t: 0 }) === JSON.stringify({ ...props, t: 0 })) last.t += r.t;
        else out.push({ t: r.t, ...props });
      }
      p.runs = out.filter((r) => r.t !== '');
    }
    return paras.length ? paras : [S.model.mkPara('')];
  }
  rich.parse = parse;

  function normalizeDom(txt) {
    // wrap stray inline children (Chrome leaves the first line bare) in paragraph divs
    let run = [];
    const flush = (before) => {
      if (!run.length) return;
      const d = document.createElement('div'); d.className = 'p';
      run[0].before(d); run.forEach((n) => d.append(n)); run = [];
    };
    [...txt.childNodes].forEach((n) => { if (n.nodeType === 3 || (n.nodeType === 1 && !BLOCK.test(n.nodeName))) run.push(n); else flush(); });
    flush();
  }

  const txtOf = (id) => ed.nodeOf(id)?.querySelector('.txt');

  rich.start = function (id) {
    const e = ed.find(id);
    if (!e || !['text', 'shape'].includes(e.type) || e.lock) return;
    if (ed.editing === id) return;
    rich.finish();
    ed.select([id]);
    const n = ed.nodeOf(id), t = $('.txt', n);
    ed.editing = id;
    ed.drawSel();
    n.classList.add('editing');
    t.classList.remove('empty');
    t.contentEditable = 'true';
    t.spellcheck = true;
    t.focus();
    const r = document.createRange();
    r.selectNodeContents(t);
    getSelection().removeAllRanges(); getSelection().addRange(r);
    t.addEventListener('paste', onPaste);
    t.addEventListener('keydown', onKey);
    bus.emit('sel');
  };
  function onPaste(ev) {
    ev.preventDefault();
    const text = ev.clipboardData.getData('text/plain');
    document.execCommand('insertText', false, text);
  }
  function onKey(ev) {
    if (ev.key === 'Escape') { ev.stopPropagation(); rich.finish(); }
    else if (ev.key === 'Tab') {
      ev.preventDefault();
      const ps = selectedParas();
      if (ps.some((p) => p.dataset.bu)) ps.forEach((p) => { p.dataset.lv = clamp((+p.dataset.lv || 0) + (ev.shiftKey ? -1 : 1), 0, 5); p.style.setProperty('--lv', p.dataset.lv); });
      else document.execCommand('insertText', false, '    ');
    }
  }

  rich.finish = function () {
    if (!ed.editing) return;
    const id = ed.editing;
    ed.editing = null;
    const e = ed.find(id), t = txtOf(id);
    if (e && t) {
      normalizeDom(t);
      $$('font[size="7"]', t).forEach(fixSize);
      e.paras = parse(t, e);
    }
    rich.saved = null;
    ed.renderStage();
    ed.commit();
    bus.emit('sel');
  };

  document.addEventListener('selectionchange', () => {
    if (!ed.editing) return;
    const s = getSelection();
    const t = txtOf(ed.editing);
    if (s.rangeCount && t && t.contains(s.anchorNode)) { rich.saved = s.getRangeAt(0).cloneRange(); bus.emit('rich-sel'); }
  });

  function restore() {
    const t = txtOf(ed.editing);
    if (!t) return false;
    const s = getSelection();
    const live = s.rangeCount && t.contains(s.anchorNode) && document.activeElement === t;
    if (!live) {
      t.focus();
      if (rich.saved) { s.removeAllRanges(); s.addRange(rich.saved); }
    }
    return true;
  }
  function fixSize(f) {
    const px = f.dataset.px;
    const sp = document.createElement('span');
    sp.style.fontSize = px + 'px';
    while (f.firstChild) sp.append(f.firstChild);
    f.replaceWith(sp);
  }
  function selectedParas() {
    const t = txtOf(ed.editing);
    if (!t) return [];
    normalizeDom(t);
    const r = rich.saved || getSelection().getRangeAt(0);
    const blocks = [...t.children].filter((c) => BLOCK.test(c.nodeName));
    return blocks.filter((b) => r.intersectsNode(b) && (r.startContainer !== b || true));
  }

  // ---------- formatting ----------
  const ELEMENT_RUN_KEYS = ['b', 'i', 'u', 's', 'c', 'fs', 'ff'];
  // Apply a character/paragraph format to the edited selection or, when not editing, to the whole selected object(s).
  rich.apply = function (key, val) {
    if (ed.editing) return applyEditing(key, val);
    ed.mutate((e) => {
      if (e.type === 'table') { if (['c', 'fs', 'ff', 'b', 'i'].includes(key)) { if (key === 'b' || key === 'i') S.cells.eachSel(e, (c) => { c[key] = val; }); else e.ts[key] = val; } else if (key === 'al') S.cells.eachSel(e, (c) => { c.al = val; }); return; }
      if (e.type === 'chart') { if (['c', 'fs', 'ff'].includes(key)) e.ts[key] = val; return; }
      if (!e.paras) return;
      if (ELEMENT_RUN_KEYS.includes(key)) { e.ts[key] = val; e.paras.forEach((p) => p.runs.forEach((r) => delete r[key])); }
      else if (key === 'hl') e.paras.forEach((p) => p.runs.forEach((r) => { if (val) r.hl = val; else delete r.hl; }));
      else if (key === 'al') { e.al = val; e.paras.forEach((p) => (p.al = null)); }
      else if (key === 'bu') { const on = e.paras.every((p) => p.bu === val); e.paras.forEach((p) => (p.bu = on ? null : val)); }
      else if (key === 'lv') e.paras.forEach((p) => (p.lv = clamp(p.lv + val, 0, 5)));
      else if (key === 'ls') e.paras.forEach((p) => (p.ls = val));
      else if (key === 'sb') e.paras.forEach((p) => (p.sb = val));
      else if (key === 'link') e.paras.forEach((p) => p.runs.forEach((r) => { if (val) r.link = val; else delete r.link; }));
    });
  };

  function applyEditing(key, val) {
    const t = txtOf(ed.editing);
    if (!t || !restore()) return;
    const x = (c, v) => document.execCommand(c, false, v);
    x('styleWithCSS', true);
    if (key === 'b') x('bold');
    else if (key === 'i') x('italic');
    else if (key === 'u') x('underline');
    else if (key === 's') x('strikeThrough');
    else if (key === 'c') x('foreColor', val);
    else if (key === 'hl') x('hiliteColor', val || 'transparent');
    else if (key === 'ff') x('fontName', val);
    else if (key === 'fs') {
      x('fontSize', '7');
      $$('font[size="7"]', t).forEach((f) => { f.dataset.px = val; fixSize(f); });
      $$('span', t).forEach((s) => { if (s.style.fontSize === 'xxx-large') s.style.fontSize = val + 'px'; });
    } else if (key === 'link') {
      if (val) x('createLink', val); else x('unlink');
    } else {
      selectedParas().forEach((p) => {
        if (key === 'al') p.style.textAlign = val;
        else if (key === 'bu') { const on = selectedParas().every((q) => q.dataset.bu === val); on ? delete p.dataset.bu : (p.dataset.bu = val); }
        else if (key === 'lv') { p.dataset.lv = clamp((+p.dataset.lv || 0) + val, 0, 5); p.style.setProperty('--lv', p.dataset.lv); }
        else if (key === 'ls') p.style.lineHeight = val;
        else if (key === 'sb') p.style.marginTop = val + 'px';
      });
    }
    t.focus();
    bus.emit('rich-sel');
  }

  // Current formatting for toolbar state.
  rich.state = function () {
    const e = ed.selEls()[0];
    if (!e) return null;
    const base = e.ts || { fs: 24, ff: 'Arial', c: '#000000', b: false, i: false, u: false, s: false };
    if (ed.editing) {
      const t = txtOf(ed.editing), s = getSelection();
      const node = s.anchorNode && (s.anchorNode.nodeType === 3 ? s.anchorNode.parentElement : s.anchorNode);
      if (t && node && t.contains(node)) {
        const cs = getComputedStyle(node);
        const p = node.closest('.p') || t.querySelector('.p');
        const bg = rgbToHex(cs.backgroundColor);
        return {
          fs: Math.round(parseFloat(cs.fontSize)), ff: firstFont(cs.fontFamily), c: rgbToHex(cs.color) || base.c,
          b: +cs.fontWeight >= 600, i: cs.fontStyle === 'italic', u: (cs.textDecorationLine || '').includes('underline'), s: (cs.textDecorationLine || '').includes('line-through'),
          al: (p && p.style.textAlign) || e.al, bu: p && p.dataset.bu || null, hl: bg && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' ? bg : null,
        };
      }
    }
    if (e.type === 'table') { const c = S.cells.first(e); return { ...base, b: c && c.b != null ? c.b : false, al: c ? c.al : 'left', bu: null }; }
    const p0 = e.paras && e.paras[0];
    return { ...base, al: e.al, bu: p0 ? p0.bu : null, hl: null };
  };

  // ---------- table cells ----------
  const cells = (S.cells = { active: null, sel: null });
  cells.first = (e) => { if (!cells.sel || cells.sel.id !== e.id) return e.rows[0].cells[0]; const r = e.rows[cells.sel.r0]; return r && r.cells[cells.sel.c0]; };
  cells.eachSel = (e, fn) => {
    const s = cells.sel && cells.sel.id === e.id ? cells.sel : { r0: 0, c0: 0, r1: e.rows.length - 1, c1: e.cols.length - 1 };
    for (let r = Math.min(s.r0, s.r1); r <= Math.max(s.r0, s.r1); r++) for (let c = Math.min(s.c0, s.c1); c <= Math.max(s.c0, s.c1); c++) if (e.rows[r] && e.rows[r].cells[c]) fn(e.rows[r].cells[c], r, c);
  };
  cells.paint = function () {
    $$('.cell-sel').forEach((n) => n.classList.remove('cell-sel'));
    const e = ed.selEls()[0];
    if (!e || e.type !== 'table' || !cells.sel || cells.sel.id !== e.id || ed.sel.length !== 1) return;
    const n = ed.nodeOf(e.id);
    if (!n) return;
    cells.eachSel(e, (c, r, cc) => n.querySelector(`td[data-r="${r}"][data-c="${cc}"]`)?.classList.add('cell-sel'));
  };
  document.addEventListener('pointerdown', (ev) => {
    const td = ev.target.closest && ev.target.closest('.slide > .t-table td');
    if (!td) return;
    const id = td.closest('.el').dataset.id, r = +td.dataset.r, c = +td.dataset.c;
    if (ev.shiftKey && cells.sel && cells.sel.id === id) { cells.sel.r1 = r; cells.sel.c1 = c; }
    else cells.sel = { id, r0: r, c0: c, r1: r, c1: c };
    setTimeout(() => { cells.paint(); bus.emit('sel'); }, 0);
  }, true);

  cells.start = function (e, td) {
    cells.finish();
    td = td || ed.nodeOf(e.id).querySelector('td');
    ed.select([e.id]);
    td = ed.nodeOf(e.id).querySelector(`td[data-r="${td.dataset.r}"][data-c="${td.dataset.c}"]`);
    cells.active = { id: e.id, r: +td.dataset.r, c: +td.dataset.c };
    cells.sel = { id: e.id, r0: cells.active.r, c0: cells.active.c, r1: cells.active.r, c1: cells.active.c };
    td.classList.add('cell-editing');
    td.contentEditable = 'true';
    td.focus();
    const r = document.createRange(); r.selectNodeContents(td); getSelection().removeAllRanges(); getSelection().addRange(r);
    td.addEventListener('keydown', cellKey);
    td.addEventListener('paste', onPaste);
  };
  function cellKey(ev) {
    const a = cells.active;
    if (!a) return;
    if (ev.key === 'Escape') { ev.stopPropagation(); cells.finish(); }
    else if (ev.key === 'Tab') { ev.preventDefault(); cells.move(0, ev.shiftKey ? -1 : 1); }
    else if (ev.key === 'Enter' && !ev.shiftKey && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); cells.finish(); }
  }
  cells.move = function (dr, dc) {
    const a = cells.active, e = ed.find(a.id);
    let r = a.r + dr, c = a.c + dc;
    if (c < 0) { c = e.cols.length - 1; r--; }
    if (c >= e.cols.length) { c = 0; r++; }
    const id = a.id;
    cells.finish();
    if (r < 0) return;
    if (r >= e.rows.length) { S.ui.run('table.addRowBelow'); }
    const n = ed.nodeOf(id);
    const td = n && n.querySelector(`td[data-r="${r}"][data-c="${c}"]`);
    if (td) cells.start(ed.find(id), td);
  };
  cells.finish = function () {
    const a = cells.active;
    if (!a) return;
    cells.active = null;
    const e = ed.find(a.id), n = ed.nodeOf(a.id);
    const td = n && n.querySelector(`td[data-r="${a.r}"][data-c="${a.c}"]`);
    if (e && td) { e.rows[a.r].cells[a.c].t = td.innerText.replace(/\n$/, ''); }
    if (e) ed.refreshEl(e);
    ed.commit(); ed.drawSel(); cells.paint(); bus.emit('sel');
  };
})(window.S);
