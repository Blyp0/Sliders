// Built-in demo deck (File > Sample presentation). Also used for README screenshots and tests.
(function (S) {
  const M = S.model;
  S.sample = function () {
    const doc = M.newDoc();
    doc.theme = 'Midnight';
    const t = M.themeOf(doc);
    doc.slides = [];
    const T = (s, ph, text, o = {}) => { const e = s.els.find((x) => x.ph === ph); if (e) { e.paras = M.fromPlain(text); Object.assign(e, o); } return e; };
    const slide = (kind) => { const s = M.newSlide(doc, kind); s.layout = kind; doc.slides.push(s); return s; };
    const run = (...r) => M.mkPara('', { runs: r });

    let s = slide('title');
    T(s, 'title', 'Sliders').paras = [run({ t: 'Slid', c: '#ffffff' }, { t: 'ers', c: t.acc[0] })];
    T(s, 'sub', 'A free, open-source presentation editor that runs in your browser');
    s.els.push(M.mk(doc, 'shape', { shape: 'star5', x: 424, y: 70, w: 112, h: 106, fill: { g: [t.acc[0], '#ff6b6b'], a: 45 }, shadow: { x: 0, y: 8, b: 24, c: '#000000', o: 0.4 }, paras: [], ph: 'deco' }));
    s.notes = 'Welcome! Press F5 to present. Press L for a laser pointer, D to draw.';
    s.trans = { k: 'fade', d: 600 };

    s = slide('content');
    T(s, 'title', 'Everything in one place');
    const body = T(s, 'body', 'Rich text with mixed fonts, sizes and colours\nTables, charts, 30+ shapes, images with crop and masks\nThemes, layouts, transitions and animations\nExport to PowerPoint, PDF, PNG and a standalone web page\nOpen existing .pptx files');
    body.paras.forEach((p) => (p.bu = 'dot'));
    body.paras[0].runs = [{ t: 'Rich text', b: true, c: t.acc[0] }, { t: ' with mixed fonts, sizes and colours' }];
    body.w = 520;
    s.els.push(M.mk(doc, 'shape', { shape: 'round', x: 620, y: 150, w: 280, h: 300, fill: { g: [t.acc[1], t.acc[4]], a: 135 }, paras: [run({ t: 'Free forever', b: true, fs: 34 })], adj: 0.08, shadow: { x: 0, y: 10, b: 30, c: '#000000', o: 0.45 } }));
    s.trans = { k: 'push', d: 500 };

    s = slide('titleonly');
    T(s, 'title', 'Data, drawn properly');
    const ch = M.mk(doc, 'chart', { x: 60, y: 130, w: 520, h: 360, ck: 'column', title: 'Revenue by quarter ($M)' });
    ch.cats = ['Q1', 'Q2', 'Q3', 'Q4']; ch.series = [{ n: '2025', v: [4.2, 5.1, 5.8, 7.4], c: t.acc[1] }, { n: '2026', v: [5.5, 6.9, 8.1, 9.6], c: t.acc[0] }]; ch.labels = true;
    const pie = M.mk(doc, 'chart', { x: 600, y: 130, w: 300, h: 360, ck: 'donut', title: 'Share' });
    pie.cats = ['Web', 'Mobile', 'API']; pie.series = [{ n: 'Share', v: [52, 31, 17], c: t.acc[0] }];
    s.els.push(ch, pie);
    ch.anim = { k: 'wipe', trig: 'click', d: 700, dl: 0, dir: 'l', out: false }; pie.anim = { k: 'zoom', trig: 'click', d: 500, dl: 0, dir: 'l', out: false };
    s.trans = { k: 'zoom', d: 500 };

    s = slide('titleonly');
    T(s, 'title', 'Tables that behave');
    const tb = M.mk(doc, 'table', { x: 60, y: 140, w: 840, h: 220, ac: t.acc[0], bc: '#2a3b66' });
    tb.cols = [260, 190, 190, 200];
    tb.rows = [['Plan', 'Slides', 'Exports', 'Price'], ['Sliders', 'Unlimited', 'PPTX, PDF, PNG, HTML', '$0'], ['Others', 'Unlimited', 'Varies', '$$'], ['Offline', 'Yes', 'Yes', 'Always']].map((r, i) => ({ h: 52, cells: r.map((c, j) => ({ t: c, al: j ? 'center' : 'left', fill: null, b: i && j === 3 ? true : null, c: i === 1 ? t.acc[0] : null })) }));
    tb.ts.fs = 20; tb.h = 208;
    s.els.push(tb);

    s = slide('two');
    T(s, 'title', 'Shapes and diagrams');
    s.els = s.els.filter((e) => e.ph === 'title');
    const names = ['Plan', 'Build', 'Ship'];
    names.forEach((n, i) => s.els.push(M.mk(doc, 'shape', { shape: 'chevron', x: 70 + i * 280, y: 200, w: 270, h: 110, fill: t.acc[i], paras: [run({ t: n, b: true, fs: 28 })] })));
    s.els.push(M.mk(doc, 'shape', { shape: 'heart', x: 120, y: 360, w: 90, h: 80, fill: '#ff6b81', paras: [] }), M.mk(doc, 'shape', { shape: 'cloud', x: 260, y: 350, w: 140, h: 100, fill: '#74c0fc', paras: [] }), M.mk(doc, 'shape', { shape: 'bolt', x: 450, y: 350, w: 80, h: 100, fill: '#ffd43b', paras: [] }), M.mk(doc, 'shape', { shape: 'hexagon', x: 580, y: 355, w: 110, h: 95, fill: t.acc[2], paras: [] }), M.mk(doc, 'shape', { shape: 'speech', x: 730, y: 345, w: 170, h: 110, fill: '#ffffff', paras: [run({ t: 'Hello!', fs: 28, c: '#111111' })] }));
    s.els.push(M.mk(doc, 'line', { x: 70, y: 335, w: 830, stroke: t.acc[0], sw: 3, dash: 'dash', at: 'arrow' }));
    s.trans = { k: 'wipe', d: 500 };

    s = slide('quote');
    T(s, 'title', '\u201CThe best slide tool is the one that gets out of your way.\u201D');
    T(s, 'sub', '\u2014 You, hopefully');
    s.bg = { c: t.bg, g: [t.bg, '#1c3a73'], a: 160 };

    doc.footer = { num: true, text: 'Sliders demo' };
    return doc;
  };
})(window.S);
