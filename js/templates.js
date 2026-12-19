// Starter templates shown in File > New. Each builds a fully designed deck using the theme palette.
(function (S) {
  const M = S.model;
  const mkDoc = (theme) => { const d = M.newDoc(); d.theme = theme; d.slides = []; return d; };
  function kit(doc) {
    const t = M.themeOf(doc), A = t.acc;
    const text = (x, y, w, h, str, o = {}) => {
      const e = M.mk(doc, 'text', { x, y, w, h, autoh: false, va: o.va || 'top', al: o.al || 'left', pad: 0, ph: o.ph });
      e.paras = String(str).split('\n').map((l) => M.mkPara(l, o.bu ? { bu: 'dot' } : {}));
      Object.assign(e.ts, { fs: o.fs || 24, b: !!o.b, c: o.c || t.text, ff: o.head ? t.hf : t.bf });
      if (o.i) e.ts.i = true;
      return e;
    };
    const box = (shape, x, y, w, h, fill, o = {}) => M.mk(doc, 'shape', { shape, x, y, w, h, fill, paras: o.text ? [M.mkPara(o.text)] : [], ...o.props, ...(o.text ? {} : {}), ...(o.ts ? {} : {}) });
    const boxT = (shape, x, y, w, h, fill, str, o = {}) => { const e = box(shape, x, y, w, h, fill); e.paras = [M.mkPara(str)]; Object.assign(e.ts, { fs: o.fs || 24, b: o.b !== false, c: o.c || (S.isDark(typeof fill === 'string' ? fill : fill.g[0]) ? '#ffffff' : '#111111'), ff: t.hf }); return e; };
    const slide = (bg) => { const s = M.newSlide(doc, 'blank'); s.layout = 'blank'; if (bg) s.bg = typeof bg === 'string' ? { c: bg } : { c: bg.g[0], g: bg.g, a: bg.a }; doc.slides.push(s); return s; };
    const title = (s, str, o = {}) => { const e = text(o.x ?? 60, o.y ?? 40, o.w ?? 840, o.h ?? 80, str, { fs: o.fs || 40, b: true, head: true, va: o.va || 'middle', ph: 'title', c: o.c, al: o.al }); s.els.push(e); return e; };
    return { t, A, text, box, boxT, slide, title };
  }

  const T = [];
  T.push({ name: 'Blank', theme: 'Light', build() { const d = M.newDoc(); return d; } });

  T.push({ name: 'Pitch deck', theme: 'Midnight', build() {
    const d = mkDoc('Midnight'), { t, A, text, box, boxT, slide, title } = kit(d);
    let s = slide({ g: ['#0b1b3a', '#1d3f8f'], a: 135 });
    s.els.push(box('circle' in S.shapes.byKey ? 'ellipse' : 'ellipse', 620, -120, 520, 520, { g: [A[0], '#ff6b6b'], a: 45 }, { props: { op: 0.9 } }), box('ellipse', 700, 300, 300, 300, A[1], { props: { op: 0.35 } }));
    s.els.push(text(60, 160, 620, 130, 'Your big idea,\nin one line', { fs: 54, b: true, head: true, va: 'bottom', ph: 'title' }), text(60, 310, 520, 60, 'Company name \u2022 Seed round 2027', { fs: 24, c: A[0], ph: 'sub' }));
    s.trans = { k: 'fade', d: 600 };
    s = slide(); title(s, 'The problem');
    ['Teams waste hours on slow tools', 'Existing tools lock your work in', 'Nobody owns their own data'].forEach((x, i) => { s.els.push(boxT('ellipse', 60, 160 + i * 110, 70, 70, A[i], String(i + 1), { fs: 30 }), text(160, 160 + i * 110, 700, 70, x, { fs: 30, va: 'middle' })); });
    s = slide(); title(s, 'Our solution');
    ['Fast', 'Open', 'Yours'].forEach((x, i) => { s.els.push(boxT('round', 60 + i * 290, 170, 260, 250, { g: [A[i], A[(i + 1) % 6]], a: 135 }, x, { fs: 40 })); });
    s.els.push(text(60, 450, 840, 40, 'One sentence that explains why this is different.', { fs: 22, c: S.mix(t.bg, t.text, 0.7) }));
    s = slide(); title(s, 'Traction');
    [['12k', 'Active users'], ['38%', 'Monthly growth'], ['$1.2M', 'ARR']].forEach(([n, l], i) => { s.els.push(text(60 + i * 290, 190, 260, 110, n, { fs: 72, b: true, c: A[i], al: 'center', va: 'bottom', head: true }), text(60 + i * 290, 305, 260, 40, l, { fs: 22, al: 'center', c: S.mix(t.bg, t.text, 0.7) })); });
    s.els.push(box('rect', 60, 400, 840, 3, S.mix(t.bg, t.text, 0.25)));
    s = slide({ g: ['#1d3f8f', '#0b1b3a'], a: 45 });
    s.els.push(text(60, 170, 840, 120, 'Let\u2019s build it together', { fs: 56, b: true, head: true, al: 'center', va: 'middle', ph: 'title' }), text(60, 300, 840, 50, 'hello@example.com', { fs: 26, al: 'center', c: A[0] }));
    d.footer = { num: false, text: '' };
    return d;
  } });

  T.push({ name: 'Report', theme: 'Paper', build() {
    const d = mkDoc('Paper'), { t, A, text, box, boxT, slide, title } = kit(d);
    let s = slide();
    s.els.push(box('rect', 0, 0, 24, 540, A[0]), text(80, 130, 780, 150, 'Quarterly\nbusiness review', { fs: 60, b: true, head: true, va: 'bottom', ph: 'title' }), box('rect', 82, 300, 120, 6, A[0]), text(80, 325, 700, 40, 'Prepared by the strategy team \u2022 Q4', { fs: 22, c: S.mix(t.bg, t.text, 0.6), ph: 'sub' }));
    s = slide(); title(s, 'Executive summary');
    s.els.push(box('rect', 60, 124, 80, 4, A[0]), text(60, 150, 520, 320, 'Revenue grew 24% year over year\nMargins improved by 3 points\nTwo new markets launched\nHeadcount held flat', { fs: 26, bu: true, ph: 'body' }));
    s.els.push(boxT('round', 620, 150, 280, 150, A[0], '+24%', { fs: 54 }), text(620, 310, 280, 40, 'Revenue growth', { fs: 20, al: 'center', c: S.mix(t.bg, t.text, 0.6) }));
    s = slide(); title(s, 'Revenue by region');
    const ch = M.mk(d, 'chart', { x: 60, y: 130, w: 540, h: 360, ck: 'bar', title: '' }); ch.cats = ['North', 'South', 'East', 'West']; ch.series = [{ n: '2026', v: [42, 31, 55, 38], c: A[0] }]; ch.labels = true; ch.legend = false;
    s.els.push(ch, text(640, 160, 260, 280, 'East leads, driven by two enterprise renewals.\n\nSouth is the main opportunity next quarter.', { fs: 22 }));
    s = slide(); title(s, 'Scorecard');
    const tb = M.mk(d, 'table', { x: 60, y: 140, w: 840, h: 250, ac: A[0], bc: '#cfc8b8' }); tb.cols = [300, 180, 180, 180];
    tb.rows = [['Metric', 'Target', 'Actual', 'Status'], ['Revenue', '$4.0M', '$4.4M', 'Ahead'], ['Margin', '31%', '34%', 'Ahead'], ['NPS', '45', '41', 'Behind']].map((r, i) => ({ h: 56, cells: r.map((c, j) => ({ t: c, al: j ? 'center' : 'left', fill: null, b: null, c: i && j === 3 ? (c === 'Ahead' ? '#2b8a3e' : '#c92a2a') : null })) }));
    tb.ts.fs = 22; tb.h = 224; s.els.push(tb);
    d.footer = { num: true, text: 'Quarterly business review' };
    return d;
  } });

  T.push({ name: 'Lesson', theme: 'Sunrise', build() {
    const d = mkDoc('Sunrise'), { t, A, text, box, boxT, slide, title } = kit(d);
    let s = slide();
    s.els.push(box('rect', 0, 0, 960, 540, { g: ['#ffe8cc', '#ffd8a8'], a: 135 }), box('ellipse', 640, 60, 340, 340, A[0], { props: { op: 0.9 } }), box('ellipse', 760, 330, 200, 200, A[1], { props: { op: 0.8 } }), text(60, 150, 640, 150, 'Photosynthesis', { fs: 66, b: true, head: true, va: 'bottom', ph: 'title' }), text(60, 315, 560, 50, 'Biology \u2022 Grade 9', { fs: 26, c: A[0], ph: 'sub' }));
    s = slide(); title(s, 'Today you will learn');
    ['What plants need to make food', 'Where the reaction happens', 'Why it matters for life on Earth'].forEach((x, i) => s.els.push(boxT('ellipse', 60, 160 + i * 105, 64, 64, A[i], String(i + 1), { fs: 28 }), text(150, 160 + i * 105, 740, 64, x, { fs: 30, va: 'middle' })));
    s = slide({ g: ['#fff4e6', '#ffe8cc'], a: 90 });
    s.els.push(text(100, 110, 760, 230, '\u201CIn nature, nothing exists alone.\u201D', { fs: 48, head: true, al: 'center', va: 'middle', i: true, ph: 'title' }), text(100, 360, 760, 40, '\u2014 Rachel Carson', { fs: 24, al: 'center', c: A[0] }));
    s = slide(); title(s, 'The equation');
    s.els.push(boxT('round', 60, 190, 220, 120, A[2], 'CO\u2082 + H\u2082O', { fs: 32 }), text(285, 190, 60, 120, '+', { fs: 54, al: 'center', va: 'middle', b: true }), boxT('round', 350, 190, 220, 120, A[1], 'Light', { fs: 32 }), text(575, 190, 60, 120, '\u2192', { fs: 54, al: 'center', va: 'middle', b: true }), boxT('round', 640, 190, 260, 120, A[0], 'Glucose + O\u2082', { fs: 32 }));
    s.els.push(text(60, 350, 840, 90, 'Plants turn light, water and carbon dioxide into food and oxygen.', { fs: 26, c: S.mix(t.bg, t.text, 0.7) }));
    s = slide(); title(s, 'Quick check');
    s.els.push(text(60, 150, 840, 80, 'Which gas do plants release during photosynthesis?', { fs: 30 }));
    ['Nitrogen', 'Oxygen', 'Helium'].forEach((x, i) => s.els.push(boxT('round', 60 + i * 290, 270, 260, 110, A[i + 1], x, { fs: 30 })));
    return d;
  } });

  T.push({ name: 'Minimal', theme: 'Mono', build() {
    const d = mkDoc('Mono'), { t, A, text, box, slide, title } = kit(d);
    let s = slide();
    s.els.push(text(80, 170, 800, 120, 'Less, but better.', { fs: 72, b: true, head: true, va: 'bottom', ph: 'title' }), box('rect', 82, 310, 60, 4, '#111111'), text(80, 330, 700, 40, 'A short subtitle', { fs: 24, c: '#777777', ph: 'sub' }));
    s = slide(); s.els.push(text(80, 90, 800, 80, '01', { fs: 28, c: '#999999', head: true }), title(s, 'One idea per slide', { x: 80, y: 150, h: 120, fs: 54, va: 'top' }), text(80, 290, 640, 160, 'Use space. Use contrast. Let the content breathe.', { fs: 30, c: '#444444' }));
    s = slide({ g: ['#111111', '#2b2b2b'], a: 135 }); s.els.push(text(80, 150, 800, 240, 'Say it once.\nSay it clearly.', { fs: 64, b: true, head: true, c: '#ffffff', va: 'middle', ph: 'title' }));
    return d;
  } });

  S.templates = T;
  S.templateDialog = function (onPick) {
    const ui = S.ui, { h } = S;
    const grid = h('div', { class: 'tpl-grid' });
    T.forEach((tp) => {
      let thumb;
      try { const d = tp.build(); thumb = S.render.slide(d, d.slides[0], {}, {}); } catch (err) { thumb = h('div'); }
      grid.append(h('button', { class: 'tpl', onclick: () => { dlg.close(); onPick(tp.build()); } }, h('div', { class: 'tpl-thumb' }, thumb), h('span', {}, tp.name)));
    });
    const dlg = ui.dialog({ title: 'Start a presentation', wide: true, body: grid, buttons: [['Cancel']] });
    return dlg;
  };
})(window.S);
