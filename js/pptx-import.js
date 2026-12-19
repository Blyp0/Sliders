// PowerPoint (.pptx) importer. Reads slides, text (runs/bullets/alignment), shapes, pictures (crop), tables, simple charts,
// groups, lines, backgrounds, notes, transitions and the theme palette. Layout/master decorations are flattened onto slides.
(function (S) {
  const EMU = 9525;
  const RNS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

  async function inflateRaw(u8) {
    const ds = new DecompressionStream('deflate-raw');
    const w = ds.writable.getWriter();
    w.write(u8); w.close();
    return new Uint8Array(await new Response(ds.readable).arrayBuffer());
  }
  async function readZip(buf) {
    const u8 = new Uint8Array(buf), dv = new DataView(buf);
    let e = u8.length - 22;
    while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('Not a zip file');
    const n = dv.getUint16(e + 10, true);
    let p = dv.getUint32(e + 16, true);
    const entries = {};
    const dec = new TextDecoder();
    for (let i = 0; i < n; i++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nlen = dv.getUint16(p + 28, true), elen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
      entries[dec.decode(u8.subarray(p + 46, p + 46 + nlen))] = { method, csize, off };
      p += 46 + nlen + elen + clen;
    }
    const get = async (name) => {
      const en = entries[name];
      if (!en) return null;
      const lh = en.off, start = lh + 30 + dv.getUint16(lh + 26, true) + dv.getUint16(lh + 28, true);
      const data = u8.subarray(start, start + en.csize);
      return en.method === 0 ? data : inflateRaw(data);
    };
    return { names: Object.keys(entries), get, text: async (n) => { const d = await get(n); return d ? new TextDecoder().decode(d) : null; } };
  }

  // ---------- tiny XML helpers (namespace-agnostic) ----------
  const parseXml = (s) => new DOMParser().parseFromString(s, 'application/xml').documentElement;
  const kids = (n, name) => (n ? [...n.children].filter((c) => !name || c.localName === name) : []);
  const kid = (n, name) => kids(n, name)[0] || null;
  const path = (n, ...names) => names.reduce((c, nm) => (c ? kid(c, nm) : null), n);
  const at = (n, a, d = null) => (n && n.hasAttribute && n.hasAttribute(a) ? n.getAttribute(a) : d);
  const atn = (n, a, d = 0) => (n && n.hasAttribute && n.hasAttribute(a) && Number.isFinite(+n.getAttribute(a)) ? +n.getAttribute(a) : d);
  const rid = (n, a) => (n ? n.getAttributeNS(RNS, a) : null);

  // ---------- colour ----------
  const hex2 = (v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0');
  function hslAdjust(c, mod, off) {
    let r = parseInt(c.slice(1, 3), 16) / 255, g = parseInt(c.slice(3, 5), 16) / 255, b = parseInt(c.slice(5, 7), 16) / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    let hh = 0, s = 0, l = (mx + mn) / 2;
    if (mx !== mn) {
      const d = mx - mn;
      s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
      hh = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
      hh /= 6;
    }
    l = Math.max(0, Math.min(1, l * mod + off));
    const f = (p, q, t) => { if (t < 0) t += 1; if (t > 1) t -= 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
    if (s === 0) r = g = b = l;
    else { const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q; r = f(p, q, hh + 1 / 3); g = f(p, q, hh); b = f(p, q, hh - 1 / 3); }
    return '#' + hex2(r * 255) + hex2(g * 255) + hex2(b * 255);
  }
  // node: an element that contains srgbClr / schemeClr / sysClr / prstClr
  function colorOf(node, ctx) {
    const c = node && [...node.children].find((x) => /Clr$/.test(x.localName));
    if (!c) return null;
    let col = null;
    if (c.localName === 'srgbClr') col = '#' + at(c, 'val', '000000').toLowerCase();
    else if (c.localName === 'sysClr') col = '#' + at(c, 'lastClr', at(c, 'val') === 'window' ? 'ffffff' : '000000').toLowerCase();
    else if (c.localName === 'prstClr') col = { black: '#000000', white: '#ffffff', red: '#ff0000', green: '#008000', blue: '#0000ff', yellow: '#ffff00' }[at(c, 'val')] || '#000000';
    else if (c.localName === 'schemeClr') {
      let k = at(c, 'val');
      k = ctx.clrMap[k] || k;
      col = k === 'phClr' ? ctx.phClr || '#000000' : ctx.scheme[k] || null;
    }
    if (!col || !/^#[0-9a-f]{6}$/.test(col)) return null;
    let mod = 1, off = 0, alpha = 1;
    for (const m of c.children) {
      const v = atn(m, 'val', 0) / 100000;
      if (m.localName === 'lumMod') mod *= v;
      else if (m.localName === 'lumOff') off += v;
      else if (m.localName === 'tint') off += (1 - v) * 0.5;
      else if (m.localName === 'shade') mod *= v;
      else if (m.localName === 'alpha') alpha = v;
    }
    if (mod !== 1 || off) col = hslAdjust(col, mod, off);
    ctx.lastAlpha = alpha;
    return col;
  }
  function fillOf(spPr, ctx) {
    if (!spPr) return undefined;
    if (kid(spPr, 'noFill')) return { fill: null, op: 1 };
    const sf = kid(spPr, 'solidFill');
    if (sf) { const c = colorOf(sf, ctx); return { fill: c, op: ctx.lastAlpha ?? 1 }; }
    const gf = kid(spPr, 'gradFill');
    if (gf) {
      const gs = kids(path(gf, 'gsLst'), 'gs');
      if (gs.length) {
        const a = colorOf(gs[0], ctx), op = ctx.lastAlpha ?? 1, b = colorOf(gs[gs.length - 1], ctx);
        const lin = kid(gf, 'lin');
        return { fill: a && b ? { g: [a, b], a: Math.round(atn(lin, 'ang', 5400000) / 60000) } : a, op };
      }
    }
    return undefined;
  }
  const DASH = { dash: 'dash', lgDash: 'dash', sysDash: 'dash', dashDot: 'dash', sysDot: 'dot', dot: 'dot', lgDashDot: 'dash' };
  const ENDS = { triangle: 'arrow', stealth: 'arrow', arrow: 'open', oval: 'dot', diamond: 'dot' };
  function lineOf(spPr, ctx) {
    const ln = kid(spPr, 'ln');
    if (!ln) return undefined;
    if (kid(ln, 'noFill')) return { stroke: null, sw: 0 };
    const sf = kid(ln, 'solidFill');
    const out = { sw: Math.max(0.5, atn(ln, 'w', 12700) / EMU) };
    if (sf) out.stroke = colorOf(sf, ctx);
    const d = kid(ln, 'prstDash');
    if (d) out.dash = DASH[at(d, 'val')] || 'solid';
    const he = kid(ln, 'headEnd'), te = kid(ln, 'tailEnd');
    if (he && ENDS[at(he, 'type')]) out.ah = ENDS[at(he, 'type')];
    if (te && ENDS[at(te, 'type')]) out.at = ENDS[at(te, 'type')];
    return out;
  }

  // ---------- main ----------
  async function importPptx(buf) {
    const z = await readZip(buf);
    const report = { skipped: {} };
    const skip = (k) => (report.skipped[k] = (report.skipped[k] || 0) + 1);
    const relsOf = async (part) => {
      const dir = part.slice(0, part.lastIndexOf('/') + 1), file = part.slice(part.lastIndexOf('/') + 1);
      const x = await z.text(`${dir}_rels/${file}.rels`);
      const map = {};
      if (x) for (const r of kids(parseXml(x))) {
        let t = at(r, 'Target', '');
        const ext = at(r, 'TargetMode') === 'External';
        if (!ext) { const parts = (t.startsWith('/') ? t.slice(1) : dir + t).split('/'); const out = []; for (const p of parts) { if (p === '..') out.pop(); else if (p !== '.') out.push(p); } t = out.join('/'); }
        map[at(r, 'Id')] = { type: at(r, 'Type', '').split('/').pop(), target: t, ext };
      }
      return map;
    };

    const presXml = await z.text('ppt/presentation.xml');
    if (!presXml) throw new Error('Not a PowerPoint file');
    const pres = parseXml(presXml);
    const sz = kid(pres, 'sldSz');
    const sw = atn(sz, 'cx', 9144000) / EMU, sh = atn(sz, 'cy', 5143500) / EMU;
    const k = Math.min(960 / sw, 540 / sh), ox = (960 - sw * k) / 2, oy = (540 - sh * k) / 2;
    const presRels = await relsOf('ppt/presentation.xml');
    const slideParts = kids(path(pres, 'sldIdLst'), 'sldId').map((s) => presRels[rid(s, 'id')]).filter(Boolean).map((r) => r.target);
    if (!slideParts.length) throw new Error('No slides found');

    // theme
    const themePart = Object.values(presRels).find((r) => r.type === 'theme');
    const scheme = {};
    let fonts = { hf: 'Arial', bf: 'Arial' };
    if (themePart) {
      const th = parseXml(await z.text(themePart.target));
      const cs = path(th, 'themeElements', 'clrScheme');
      for (const c of kids(cs)) { const v = kid(c); if (v) scheme[c.localName] = '#' + (at(v, 'lastClr') || at(v, 'val', '000000')).toLowerCase(); }
      const fs = path(th, 'themeElements', 'fontScheme');
      fonts = { hf: at(path(fs, 'majorFont', 'latin'), 'typeface', 'Arial'), bf: at(path(fs, 'minorFont', 'latin'), 'typeface', 'Arial') };
    }
    const baseCtx = { scheme, clrMap: { bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2' } };
    const theme = { bg: scheme.lt1 || '#ffffff', text: scheme.dk1 || '#000000', acc: [1, 2, 3, 4, 5, 6].map((i) => scheme['accent' + i] || '#4f6df5'), hf: fonts.hf, bf: fonts.bf };

    const assets = {};
    let assetN = 0;
    const imgCache = {};
    const loadImage = async (part) => {
      if (imgCache[part] !== undefined) return imgCache[part];
      const ext = part.split('.').pop().toLowerCase();
      const mime = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' }[ext];
      const data = mime && (await z.get(part));
      if (!data) { skip('unsupported images (' + ext + ')'); return (imgCache[part] = null); }
      let bin = '';
      for (let i = 0; i < data.length; i += 0x8000) bin += String.fromCharCode.apply(null, data.subarray(i, i + 0x8000));
      const id = 'a' + ++assetN;
      assets[id] = `data:${mime};base64,${btoa(bin)}`;
      return (imgCache[part] = id);
    };

    const masterCache = {};
    const loadMaster = async (part) => {
      if (masterCache[part]) return masterCache[part];
      const root = parseXml(await z.text(part));
      const rels = await relsOf(part);
      const clrMap = { ...baseCtx.clrMap };
      const cm = kid(root, 'clrMap');
      if (cm) for (const a of cm.attributes) clrMap[a.name] = a.value;
      return (masterCache[part] = { root, rels, clrMap, tx: path(root, 'txStyles') });
    };

    const shapeMap = S.shapes.byPpt;
    const mapPrst = (p) => (shapeMap[p] ? shapeMap[p].k : 'rect');
    const inheritedText = (master, phType) => {
      const style = phType === 'title' || phType === 'ctrTitle' ? 'titleStyle' : phType === 'body' || phType === 'subTitle' || phType === 'obj' ? 'bodyStyle' : 'otherStyle';
      return path(master.tx, style, 'lvl1pPr', 'defRPr');
    };
    const plainStyle = () => ({ fs: 16, ff: theme.bf, c: theme.text, b: false, i: false, u: false, s: false });

    const out = [];
    for (const part of slideParts) {
      const root = parseXml(await z.text(part));
      const rels = await relsOf(part);
      const layoutRel = Object.values(rels).find((r) => r.type === 'slideLayout');
      const layoutRoot = layoutRel ? parseXml(await z.text(layoutRel.target)) : null;
      const layoutRels = layoutRel ? await relsOf(layoutRel.target) : {};
      const masterRel = Object.values(layoutRels).find((r) => r.type === 'slideMaster');
      const master = masterRel ? await loadMaster(masterRel.target) : { root: null, rels: {}, clrMap: baseCtx.clrMap, tx: null };
      const ctx = { ...baseCtx, clrMap: { ...master.clrMap } };
      const ov = path(root, 'clrMapOvr', 'overrideClrMapping');
      if (ov) for (const a of ov.attributes) ctx.clrMap[a.name] = a.value;

      const findPh = (r, type, idx) => {
        if (!r) return null;
        const tree = path(r, 'cSld', 'spTree');
        return kids(tree, 'sp').find((sp) => { const ph = path(sp, 'nvSpPr', 'nvPr', 'ph'); return ph && ((idx != null && at(ph, 'idx') === idx) || (at(ph, 'type', 'body') === type)); }) || null;
      };
      const sx = (v) => ox + (v / EMU) * k, sy = (v) => oy + (v / EMU) * k, sl = (v) => (v / EMU) * k;
      const xfrmOf = (spPr, layoutSp, masterSp) => {
        const x = path(spPr, 'xfrm') || path(layoutSp, 'spPr', 'xfrm') || path(masterSp, 'spPr', 'xfrm');
        if (!x) return null;
        const off = kid(x, 'off'), ext = kid(x, 'ext');
        return { x: atn(off, 'x'), y: atn(off, 'y'), w: atn(ext, 'cx'), h: atn(ext, 'cy'), rot: atn(x, 'rot') / 60000, fx: at(x, 'flipH') === '1', fy: at(x, 'flipV') === '1' };
      };

      function parseText(txBody, rels2, phInfo) {
        if (!txBody) return null;
        const bodyPr = kid(txBody, 'bodyPr');
        const inh = phInfo && phInfo.defRPr;
        const raw = [];
        for (const p of kids(txBody, 'p')) {
          const pPr = kid(p, 'pPr');
          const defR = path(pPr, 'defRPr');
          const para = { al: ({ l: 'left', ctr: 'center', r: 'right', just: 'justify' })[at(pPr, 'algn')] || null, lv: Math.min(5, atn(pPr, 'lvl', 0)), bu: null, ls: null, sb: 0, runs: [] };
          if (kid(pPr, 'buChar')) para.bu = 'dot'; else if (kid(pPr, 'buAutoNum')) para.bu = 'num';
          else if (phInfo && phInfo.bullet && !kid(pPr, 'buNone')) para.bu = 'dot';
          const ls = path(pPr, 'lnSpc', 'spcPct');
          if (ls) para.ls = (atn(ls, 'val', 100000) / 100000) * 1.2;
          const sb = path(pPr, 'spcBef', 'spcPts');
          if (sb) para.sb = Math.round(atn(sb, 'val', 0) / 100 / 0.75);
          const addRun = (t, rPr, link) => {
            const st = {};
            for (const r of [inh, defR, rPr]) {
              if (!r) continue;
              if (r.hasAttribute('sz')) st.fs = Math.round(atn(r, 'sz') / 100 / 0.75);
              if (r.hasAttribute('b')) st.b = at(r, 'b') === '1';
              if (r.hasAttribute('i')) st.i = at(r, 'i') === '1';
              if (r.hasAttribute('u')) st.u = at(r, 'u') !== 'none';
              if (r.hasAttribute('strike')) st.s = at(r, 'strike') !== 'noStrike';
              const sf = kid(r, 'solidFill');
              if (sf) { const c = colorOf(sf, ctx); if (c) st.c = c; }
              const lat = kid(r, 'latin');
              if (lat) { let f = at(lat, 'typeface'); f = f === '+mj-lt' ? theme.hf : f === '+mn-lt' ? theme.bf : f; if (f) st.ff = f; }
              const hl = kid(r, 'highlight');
              if (hl) { const c = colorOf(hl, ctx); if (c) st.hl = c; }
            }
            para.runs.push({ t, st, link });
          };
          for (const r of p.children) {
            if (r.localName === 'r' || r.localName === 'fld') {
              const rPr = kid(r, 'rPr');
              const hl = rPr && kid(rPr, 'hlinkClick');
              const link = hl && rels2[rid(hl, 'id')];
              addRun(kid(r, 't') ? kid(r, 't').textContent : '', rPr, link && link.ext ? link.target : null);
            } else if (r.localName === 'br') addRun('\n', kid(r, 'rPr'));
          }
          raw.push(para);
        }
        const tally = new Map();
        let total = 0;
        for (const p of raw) for (const r of p.runs) { const key = JSON.stringify({ fs: r.st.fs, ff: r.st.ff, c: r.st.c, b: r.st.b, i: r.st.i, u: r.st.u, s: r.st.s }); tally.set(key, (tally.get(key) || 0) + r.t.length); total += r.t.length; }
        let best = null, bn = -1;
        for (const [key, n] of tally) if (n > bn) { best = JSON.parse(key); bn = n; }
        const dflt = inheritedText(master, phInfo && phInfo.type);
        const fallbackSz = dflt ? Math.round(atn(dflt, 'sz', 1800) / 100 / 0.75) : 24;
        const dc = dflt && colorOf(kid(dflt, 'solidFill'), ctx);
        const base = { fs: (best && best.fs) || fallbackSz, ff: (best && best.ff) || theme.bf, c: (best && best.c) || dc || theme.text, b: !!(best && best.b), i: !!(best && best.i), u: !!(best && best.u), s: !!(best && best.s) };
        const algCount = {};
        const paras = raw.map((p) => {
          if (p.al) algCount[p.al] = (algCount[p.al] || 0) + 1;
          const runs = [];
          for (const r of p.runs) {
            const d = { t: r.t };
            if (r.st.b != null && !!r.st.b !== base.b) d.b = !!r.st.b;
            if (r.st.i != null && !!r.st.i !== base.i) d.i = !!r.st.i;
            if (r.st.u != null && !!r.st.u !== base.u) d.u = !!r.st.u;
            if (r.st.s != null && !!r.st.s !== base.s) d.s = !!r.st.s;
            if (r.st.c && r.st.c !== base.c) d.c = r.st.c;
            if (r.st.hl) d.hl = r.st.hl;
            if (r.st.fs && r.st.fs !== base.fs) d.fs = r.st.fs;
            if (r.st.ff && r.st.ff !== base.ff) d.ff = r.st.ff;
            if (r.link && /^https?:/.test(r.link)) d.link = r.link;
            const last = runs[runs.length - 1];
            if (last && JSON.stringify({ ...last, t: 0 }) === JSON.stringify({ ...d, t: 0 })) last.t += d.t; else runs.push(d);
          }
          return { al: p.al, bu: p.bu, lv: p.lv, ls: p.ls, sb: p.sb, runs: runs.filter((r) => r.t) };
        });
        const al = Object.entries(algCount).sort((a, b) => b[1] - a[1])[0];
        const ea = al ? al[0] : phInfo && phInfo.type === 'ctrTitle' ? 'center' : 'left';
        paras.forEach((p) => { if (p.al === ea) p.al = null; });
        return {
          paras, ts: base, al: ea, hasText: total > 0,
          va: ({ t: 'top', ctr: 'middle', b: 'bottom' })[at(bodyPr, 'anchor')] || (phInfo && phInfo.anchor) || 'top',
          pad: Math.round((atn(bodyPr, 'lIns', 91440) / EMU) * k), autoh: !!kid(bodyPr, 'spAutoFit'),
        };
      }

      async function walkTree(tree, source, isSlide) {
        const els = [];
        for (const n of kids(tree)) {
          if (!['sp', 'pic', 'graphicFrame', 'grpSp', 'cxnSp'].includes(n.localName)) continue;
          const el = await shape(n, source, isSlide);
          if (el) els.push(el);
        }
        return els;
      }

      function parseChart(cr) {
        const plot = path(cr, 'chart', 'plotArea');
        if (!plot) return null;
        const types = { barChart: 'column', bar3DChart: 'column', lineChart: 'line', line3DChart: 'line', areaChart: 'area', pieChart: 'pie', pie3DChart: 'pie', doughnutChart: 'donut', scatterChart: 'scatter' };
        const pc = kids(plot).find((c) => types[c.localName]);
        if (!pc) return null;
        let ck = types[pc.localName];
        if (ck === 'column' && at(kid(pc, 'barDir'), 'val') === 'bar') ck = 'bar';
        const sers = kids(pc, 'ser');
        const cache = (n) => (n ? kids(path(n, 'strCache') || path(n, 'numCache'), 'pt').map((p) => kid(p, 'v').textContent) : []);
        const catRef = (s) => path(s, 'cat', 'strRef') || path(s, 'cat', 'numRef') || path(s, 'xVal', 'numRef');
        const cats = sers[0] ? cache(catRef(sers[0])) : [];
        const series = sers.map((s, i) => {
          const sf = path(s, 'spPr', 'solidFill');
          return { n: cache(path(s, 'tx', 'strRef'))[0] || 'Series ' + (i + 1), v: cache(path(s, 'val', 'numRef') || path(s, 'yVal', 'numRef')).map(Number), c: (sf && colorOf(sf.parentNode && { children: [sf] }, ctx)) || theme.acc[i % 6] };
        });
        if (!series.length) return null;
        const title = path(cr, 'chart', 'title');
        const tt = title ? [...title.getElementsByTagNameNS('*', 't')].map((t) => t.textContent).join('') : '';
        return { ck, cats: cats.length ? cats : series[0].v.map((_, i) => String(i + 1)), series, title: tt, legend: !!path(cr, 'chart', 'legend'), grid: true, labels: false, stack: at(kid(pc, 'grouping'), 'val') === 'stacked', ts: { fs: 14, ff: theme.bf, c: theme.text, b: false, i: false, u: false, s: false } };
      }

      async function shape(n, source, isSlide) {
        const name = n.localName;
        const nv = kid(n, { sp: 'nvSpPr', pic: 'nvPicPr', cxnSp: 'nvCxnSpPr', grpSp: 'nvGrpSpPr', graphicFrame: 'nvGraphicFramePr' }[name]);
        const cNv = kid(nv, 'cNvPr');
        if (at(cNv, 'hidden') === '1') return null;
        const base = { name: at(cNv, 'name', ''), alt: at(cNv, 'descr', '') };
        const spPr = name === 'graphicFrame' ? null : kid(n, 'spPr');
        const ph = path(nv, 'nvPr', 'ph');
        const phType = ph ? at(ph, 'type', 'body') : null, phIdx = ph ? at(ph, 'idx') : null;
        if (ph && ['sldNum', 'dt', 'ftr', 'hdr'].includes(phType)) return null;
        if (!isSlide && ph) return null;
        const layoutSp = ph && isSlide ? findPh(layoutRoot, phType, phIdx) : null;
        const masterSp = ph ? findPh(master.root, phType === 'ctrTitle' ? 'title' : phType === 'subTitle' ? 'body' : phType, null) : null;
        let xf;
        if (name === 'graphicFrame') { const x = kid(n, 'xfrm'); xf = { x: atn(kid(x, 'off'), 'x'), y: atn(kid(x, 'off'), 'y'), w: atn(kid(x, 'ext'), 'cx'), h: atn(kid(x, 'ext'), 'cy'), rot: 0, fx: false, fy: false }; }
        else if (name === 'grpSp') { const gx = path(n, 'grpSpPr', 'xfrm'); xf = { x: atn(kid(gx, 'off'), 'x'), y: atn(kid(gx, 'off'), 'y'), w: atn(kid(gx, 'ext'), 'cx'), h: atn(kid(gx, 'ext'), 'cy'), rot: atn(gx, 'rot') / 60000, fx: false, fy: false }; }
        else xf = xfrmOf(spPr, layoutSp, masterSp);
        if (!xf) return null;
        const geo = { x: sx(xf.x), y: sy(xf.y), w: sl(xf.w), h: sl(xf.h), rot: xf.rot, fx: xf.fx, fy: xf.fy };
        Object.assign(base, geo);

        if (name === 'grpSp') {
          const gx = path(n, 'grpSpPr', 'xfrm'), cOff = kid(gx, 'chOff'), cExt = kid(gx, 'chExt');
          const cw = atn(cExt, 'cx', xf.w) || xf.w, ch = atn(cExt, 'cy', xf.h) || xf.h;
          const inner = [];
          for (const c of kids(n)) {
            if (!['sp', 'pic', 'graphicFrame', 'grpSp', 'cxnSp'].includes(c.localName)) continue;
            const e = await shape(c, source, isSlide);
            if (e) inner.push(e);
          }
          if (!inner.length) return null;
          // children were mapped as if the child space were the slide; re-express them inside the group's box
          const kx = geo.w / (sl(cw) || 1), ky = geo.h / (sl(ch) || 1);
          const gcx = sx(atn(cOff, 'x')), gcy = sy(atn(cOff, 'y'));
          for (const e of inner) { e.x = (e.x - gcx) * kx; e.y = (e.y - gcy) * ky; e.w *= kx; e.h = e.type === 'line' ? 0 : e.h * ky; }
          return { ...base, type: 'group', kids: inner, cw: geo.w, ch: geo.h };
        }
        if (name === 'pic') {
          const blip = path(n, 'blipFill', 'blip');
          const rel = blip && source.rels[rid(blip, 'embed')];
          const asset = rel ? await loadImage(rel.target) : null;
          if (!asset) return null;
          const src = path(n, 'blipFill', 'srcRect');
          const prst = at(path(spPr, 'prstGeom'), 'prst');
          const ln = lineOf(spPr, ctx) || {};
          return { ...base, type: 'image', asset, crop: { l: atn(src, 'l') / 100000, t: atn(src, 't') / 100000, r: atn(src, 'r') / 100000, b: atn(src, 'b') / 100000 }, mask: prst === 'ellipse' ? 'ellipse' : 'rect', rad: prst === 'roundRect' ? Math.min(geo.w, geo.h) * 0.1667 : 0, stroke: ln.stroke || null, sw: ln.sw || 0 };
        }
        if (name === 'graphicFrame') {
          const gd = path(n, 'graphic', 'graphicData');
          const tbl = kid(gd, 'tbl');
          if (tbl) {
            const cols = kids(kid(tbl, 'tblGrid'), 'gridCol').map((c) => Math.max(20, sl(atn(c, 'w', 914400))));
            const rows = [];
            let ts0 = null;
            for (const tr of kids(tbl, 'tr')) {
              const cells = [];
              for (const tc of kids(tr, 'tc')) {
                const t = parseText(kid(tc, 'txBody'), source.rels, null);
                const f = fillOf(kid(tc, 'tcPr'), ctx);
                if (t && t.hasText && !ts0) ts0 = t.ts;
                cells.push({ t: t ? t.paras.map((p) => p.runs.map((r) => r.t).join('')).join('\n') : '', al: t && ['left', 'center', 'right'].includes(t.al) ? t.al : 'left', fill: f && typeof f.fill === 'string' ? f.fill : null, b: t && t.ts.b ? true : null, c: null });
              }
              rows.push({ h: Math.max(16, sl(atn(tr, 'h', 370840))), cells });
            }
            if (!rows.length || !cols.length) return null;
            rows.forEach((r) => { while (r.cells.length < cols.length) r.cells.push({ t: '', al: 'left', fill: null, b: null, c: null }); });
            return { ...base, type: 'table', cols, rows, hdr: at(kid(tbl, 'tblPr'), 'firstRow') === '1', band: at(kid(tbl, 'tblPr'), 'bandRow') === '1', bc: '#bfc4cf', ac: (rows[0].cells[0] && rows[0].cells[0].fill) || theme.acc[0], ts: { ...(ts0 || plainStyle()), b: false } };
          }
          const chartRef = kid(gd, 'chart');
          if (chartRef) {
            const rel = source.rels[rid(chartRef, 'id')];
            const cx = rel && (await z.text(rel.target));
            const c = cx && parseChart(parseXml(cx));
            if (c) return { ...base, type: 'chart', ...c };
          }
          skip('SmartArt / embedded objects / unsupported charts');
          return null;
        }

        // sp / cxnSp
        const prstEl = path(spPr, 'prstGeom');
        const custom = kid(spPr, 'custGeom');
        const prst = at(prstEl, 'prst', custom ? 'rect' : 'rect');
        if (custom) skip('freeform shapes (shown as rectangles)');
        const styleEl = kid(n, 'style');
        const ln = lineOf(spPr, ctx);
        const isLine = name === 'cxnSp' || prst === 'line' || prst === 'straightConnector1';
        if (isLine) {
          const cxm = geo.x + geo.w / 2, cym = geo.y + geo.h / 2;
          const x1 = geo.fx ? geo.x + geo.w : geo.x, y1 = geo.fy ? geo.y + geo.h : geo.y, x2 = geo.fx ? geo.x : geo.x + geo.w, y2 = geo.fy ? geo.y : geo.y + geo.h;
          const len = Math.hypot(x2 - x1, y2 - y1), ang = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI + geo.rot;
          let lc = ln && ln.stroke;
          if (!lc && styleEl) lc = colorOf(path(styleEl, 'lnRef'), ctx);
          return { ...base, type: 'line', w: Math.max(1, len), h: 0, x: cxm - len / 2, y: cym, rot: (ang + 360) % 360, fx: false, fy: false, stroke: lc || theme.text, sw: (ln && ln.sw) || 1.5, dash: (ln && ln.dash) || 'solid', ah: (ln && ln.ah) || 'none', at: (ln && ln.at) || 'none' };
        }
        const fl = fillOf(spPr, ctx);
        const phInfo = ph ? {
          type: phType, bullet: phType === 'body' || phType === 'obj',
          defRPr: path(layoutSp, 'txBody', 'lstStyle', 'lvl1pPr', 'defRPr') || path(masterSp, 'txBody', 'lstStyle', 'lvl1pPr', 'defRPr'),
          anchor: ({ ctr: 'middle', b: 'bottom' })[at(path(layoutSp || masterSp, 'txBody', 'bodyPr'), 'anchor')] || null,
        } : null;
        const tx = parseText(kid(n, 'txBody'), source.rels, phInfo);
        const txBox = at(path(nv, 'cNvSpPr'), 'txBox') === '1';
        let fill = fl ? fl.fill : undefined;
        const op = fl ? fl.op : 1;
        if (fill === undefined) { const fr = styleEl && !ph ? path(styleEl, 'fillRef') : null; fill = fr && atn(fr, 'idx') > 0 ? colorOf(fr, ctx) : null; }
        let stroke = ln ? ln.stroke : undefined, sw = ln ? ln.sw : undefined;
        if (stroke === undefined && styleEl && !ph) { const lr = path(styleEl, 'lnRef'); if (lr && atn(lr, 'idx') > 0) { stroke = colorOf(lr, ctx); sw = 1.5; } }
        if (ph && (!tx || !tx.hasText) && !fill && !stroke) return null;
        const e = { ...base, type: txBox || ph || (!fill && !stroke && prst === 'rect') ? 'text' : 'shape', shape: mapPrst(prst), adj: null, fill: fill || null, stroke: stroke || null, sw: stroke ? sw || 1.5 : 0, dash: (ln && ln.dash) || 'solid', op: op ?? 1,
          paras: tx ? tx.paras : [{ al: null, bu: null, lv: 0, ls: null, sb: 0, runs: [] }], ts: tx ? tx.ts : plainStyle(), al: tx ? tx.al : 'left', va: tx ? tx.va : 'top', pad: tx ? tx.pad : 8, autoh: false };
        if (prst === 'roundRect') { const gd = path(prstEl, 'avLst', 'gd'); if (gd) { const v = parseInt((at(gd, 'fmla', '') || '').replace(/[^\d]/g, ''), 10); if (Number.isFinite(v)) e.adj = Math.min(0.5, v / 100000); } }
        return e;
      }

      // background: slide -> layout -> master
      let bg = null;
      for (const [r, src] of [[root, rels], [layoutRoot, layoutRels], [master.root, master.rels]]) {
        if (!r || bg) continue;
        const bgPr = path(r, 'cSld', 'bg', 'bgPr');
        if (bgPr) {
          const bi = kid(bgPr, 'blipFill');
          if (bi) { const rel = src[rid(path(bi, 'blip'), 'embed')]; const a = rel && (await loadImage(rel.target)); if (a) { bg = { img: a, c: theme.bg }; continue; } }
          const f = fillOf(bgPr, ctx);
          if (f && f.fill) { bg = typeof f.fill === 'string' ? { c: f.fill } : { c: f.fill.g[0], g: f.fill.g, a: f.fill.a }; continue; }
        }
        const bgRef = path(r, 'cSld', 'bg', 'bgRef');
        if (bgRef) { const c = colorOf(bgRef, ctx); if (c) bg = { c }; }
      }
      bg = bg || { c: theme.bg };

      const deco = [];
      if (master.root) deco.push(...(await walkTree(path(master.root, 'cSld', 'spTree'), { rels: master.rels }, false)));
      if (layoutRoot) deco.push(...(await walkTree(path(layoutRoot, 'cSld', 'spTree'), { rels: layoutRels }, false)));
      const slideEls = await walkTree(path(root, 'cSld', 'spTree'), { rels }, true);

      let notes = '';
      const nrel = Object.values(rels).find((r) => r.type === 'notesSlide');
      if (nrel) {
        const nr = parseXml(await z.text(nrel.target));
        for (const sp of kids(path(nr, 'cSld', 'spTree'), 'sp')) {
          const phn = path(sp, 'nvSpPr', 'nvPr', 'ph');
          if (phn && at(phn, 'type') === 'body') notes = kids(path(sp, 'txBody'), 'p').map((p) => kids(p).filter((c) => c.localName === 'r' || c.localName === 'fld').map((c) => (kid(c, 't') ? kid(c, 't').textContent : '')).join('')).join('\n');
        }
      }
      const tk = kids(kid(root, 'transition'))[0];
      const tmap = { fade: 'fade', push: 'push', wipe: 'wipe', zoom: 'zoom', cover: 'push', pull: 'push', split: 'wipe', flip: 'flip', cube: 'cube' };
      out.push({ bg, els: [...deco, ...slideEls], notes, hidden: at(root, 'show') === '0', trans: { k: (tk && tmap[tk.localName]) || 'none', d: 500 } });
    }

    const raw = { doc: { title: 'Imported presentation', theme: 'Custom', ct: theme, footer: { num: false, text: '' }, slides: out }, assets };
    const norm = S.model.normalize(raw);
    return { ...norm, report };
  }

  S.pptxImport = { importPptx, readZip };
})(window.S);
