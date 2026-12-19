// Builds a .pptx (OOXML) from a Sliders document: rich text, bullets, shapes, gradients, shadows, images (crop/mask),
// tables, groups, lines with arrowheads, notes, transitions, hidden slides. No dependencies besides zip.js.
// Slide space is 960x540 px; 1 px = 9525 EMU -> 10in x 5.625in (16:9).
(function (root) {
  const Zip = typeof require === 'function' && typeof module !== 'undefined' ? require('./zip.js') : root.Zip;
  const EMU = 9525;
  const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const GRP = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';
  const PRESET = { rect: 'rect', round: 'roundRect', ellipse: 'ellipse', triangle: 'triangle', rtriangle: 'rtTriangle', diamond: 'diamond', para: 'parallelogram', trap: 'trapezoid', pentagon: 'pentagon', hexagon: 'hexagon', octagon: 'octagon', star4: 'star4', star5: 'star5', star6: 'star6', star8: 'star8', arrowR: 'rightArrow', arrowL: 'leftArrow', arrowU: 'upArrow', arrowD: 'downArrow', chevron: 'chevron', homePlate: 'homePlate', plus: 'mathPlus', heart: 'heart', cloud: 'cloud', callout: 'wedgeRectCallout', speech: 'wedgeEllipseCallout', can: 'can', donut: 'donut', frame: 'frame', moon: 'moon', bolt: 'lightningBolt' };

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const clean = (s) => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '');
  const emu = (px) => Math.round(px * EMU);
  const hex = (c) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c.slice(1).toUpperCase() : '000000');
  const rgb = (c) => { const n = parseInt(hex(c), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
  const mix = (a, b, t) => '#' + rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * t).toString(16).padStart(2, '0')).join('');
  const isDark = (c) => { const [r, g, b] = rgb(c); return 0.299 * r + 0.587 * g + 0.114 * b < 140; };
  const alphaTag = (a) => (a != null && a < 1 ? `<a:alpha val="${Math.round(a * 100000)}"/>` : '');
  const clr = (c, a) => `<a:srgbClr val="${hex(c)}">${alphaTag(a)}</a:srgbClr>`;
  const solid = (c, a) => `<a:solidFill>${clr(c, a)}</a:solidFill>`;

  function fillXml(f, op) {
    if (!f) return '<a:noFill/>';
    if (typeof f === 'string') return solid(f, op);
    return `<a:gradFill rotWithShape="1"><a:gsLst><a:gs pos="0">${clr(f.g[0], op)}</a:gs><a:gs pos="100000">${clr(f.g[1], op)}</a:gs></a:gsLst><a:lin ang="${Math.round((((f.a % 360) + 360) % 360) * 60000)}" scaled="0"/></a:gradFill>`;
  }
  const ARROW = { arrow: 'triangle', open: 'arrow', dot: 'oval' };
  function lnXml(e, force) {
    const sw = e.type === 'line' ? Math.max(e.sw, 1) : e.sw;
    if (!(sw > 0 && e.stroke)) return '<a:ln><a:noFill/></a:ln>';
    const dash = e.dash === 'dash' ? '<a:prstDash val="dash"/>' : e.dash === 'dot' ? '<a:prstDash val="sysDot"/>' : '';
    const ends = (e.ah && ARROW[e.ah] ? `<a:headEnd type="${ARROW[e.ah]}"/>` : '') + (e.at && ARROW[e.at] ? `<a:tailEnd type="${ARROW[e.at]}"/>` : '');
    return `<a:ln w="${emu(sw)}" cap="${e.dash === 'dot' ? 'rnd' : 'flat'}">${solid(e.stroke, e.op)}${dash}<a:miter lim="800000"/>${ends}</a:ln>`;
  }
  function shadowXml(s) {
    if (!s) return '';
    const dist = Math.hypot(s.x, s.y), dir = ((Math.atan2(s.y, s.x) * 180) / Math.PI + 360) % 360;
    return `<a:effectLst><a:outerShdw blurRad="${emu(s.b)}" dist="${emu(dist)}" dir="${Math.round(dir * 60000)}" algn="ctr" rotWithShape="0">${clr(s.c, s.o)}</a:outerShdw></a:effectLst>`;
  }
  function xfrm(e, tag = 'a:xfrm') {
    const rot = e.rot ? ` rot="${Math.round((((e.rot % 360) + 360) % 360) * 60000)}"` : '';
    const flip = (e.fx ? ' flipH="1"' : '') + (e.fy ? ' flipV="1"' : '');
    const flat = e.type === 'line';
    const y = flat ? e.y + e.h / 2 : e.y;
    return `<${tag}${rot}${flip}><a:off x="${emu(e.x)}" y="${emu(y)}"/><a:ext cx="${emu(e.w)}" cy="${flat ? 0 : emu(e.h)}"/></${tag}>`;
  }
  const cNvPr = (e, id, name) => `<p:cNvPr id="${id}" name="${esc(name || e.name || e.type + ' ' + id)}"${e.alt ? ` descr="${esc(clean(e.alt))}"` : ''}/>`;

  // ---------- text ----------
  function runProps(tag, base, r, ctx) {
    const b = r.b ?? base.b, i = r.i ?? base.i, u = r.u ?? base.u, s = r.s ?? base.s;
    const sz = Math.max(100, Math.round((r.fs || base.fs) * 0.75 * 100));
    const ff = esc(r.ff || base.ff);
    let link = '';
    if (r.link && ctx) { const rid = ctx.link(r.link); link = `<a:hlinkClick r:id="${rid}"/>`; }
    return `<a:${tag} lang="en-US" sz="${sz}" b="${b ? 1 : 0}" i="${i ? 1 : 0}"${u ? ' u="sng"' : ''}${s ? ' strike="sngStrike"' : ''} dirty="0">${solid(r.c || base.c, 1)}${r.hl ? `<a:highlight>${clr(r.hl)}</a:highlight>` : ''}<a:latin typeface="${ff}"/><a:cs typeface="${ff}"/>${link}</a:${tag}>`;
  }
  function paragraphsXml(e, ctx) {
    const base = e.ts;
    return e.paras.map((p) => {
      const al = { left: 'l', center: 'ctr', right: 'r', justify: 'just' }[p.al || e.al] || 'l';
      const ind = 28 * (p.lv + 1), pp = [];
      let attrs = `algn="${al}"`;
      if (p.bu) attrs += ` marL="${emu(ind)}" indent="${-emu(28)}"`; else if (p.lv) attrs += ` marL="${emu(28 * p.lv)}" indent="0"`;
      if (p.ls) pp.push(`<a:lnSpc><a:spcPct val="${Math.round((p.ls / 1.2) * 100000)}"/></a:lnSpc>`);
      if (p.sb) pp.push(`<a:spcBef><a:spcPts val="${Math.round(p.sb * 75)}"/></a:spcBef>`);
      pp.push(p.bu === 'dot' ? '<a:buFont typeface="Arial"/><a:buChar char="&#8226;"/>' : p.bu === 'num' ? '<a:buFont typeface="+mj-lt"/><a:buAutoNum type="arabicPeriod"/>' : '<a:buNone/>');
      const ppr = `<a:pPr ${attrs}>${pp.join('')}</a:pPr>`;
      let runs = '';
      for (const r of p.runs) {
        clean(r.t).split('\n').forEach((part, k) => {
          if (k) runs += `<a:br>${runProps('rPr', base, r)}</a:br>`;
          if (part) runs += `<a:r>${runProps('rPr', base, r, ctx)}<a:t>${esc(part)}</a:t></a:r>`;
        });
      }
      return `<a:p>${ppr}${runs}${runProps('endParaRPr', base, {})}</a:p>`;
    }).join('');
  }

  function shapeXml(e, id, ctx) {
    const isText = e.type === 'text';
    const prst = PRESET[e.shape] || 'rect';
    let av = '<a:avLst/>';
    if (e.shape === 'round') av = `<a:avLst><a:gd name="adj" fmla="val ${Math.round((e.adj ?? 0.1667) * 100000)}"/></a:avLst>`;
    if (/^arrow[RLUD]$/.test(e.shape)) av = `<a:avLst><a:gd name="adj1" fmla="val ${Math.round((e.adj ?? 0.5) * 100000)}"/><a:gd name="adj2" fmla="val 50000"/></a:avLst>`;
    const anchor = { top: 't', middle: 'ctr', bottom: 'b' }[e.va] || 't';
    const pad = emu(e.pad);
    const fit = e.autoh ? '<a:spAutoFit/>' : '<a:noAutofit/>';
    const body = `<a:bodyPr wrap="square" lIns="${pad}" tIns="${pad}" rIns="${pad}" bIns="${pad}" anchor="${anchor}" rtlCol="0">${fit}</a:bodyPr><a:lstStyle/>${paragraphsXml(e, ctx)}`;
    return `<p:sp><p:nvSpPr>${cNvPr(e, id)}<p:cNvSpPr${isText ? ' txBox="1"' : ''}/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(e)}<a:prstGeom prst="${prst}">${av}</a:prstGeom>${fillXml(e.fill, e.op)}${lnXml(e)}${shadowXml(e.shadow)}</p:spPr><p:txBody>${body}</p:txBody></p:sp>`;
  }
  function lineXml(e, id) {
    return `<p:cxnSp><p:nvCxnSpPr>${cNvPr(e, id)}<p:cNvCxnSpPr/><p:nvPr/></p:nvCxnSpPr><p:spPr>${xfrm(e)}<a:prstGeom prst="line"><a:avLst/></a:prstGeom>${lnXml(e)}${shadowXml(e.shadow)}</p:spPr></p:cxnSp>`;
  }
  function picXml(e, id, rid) {
    const c = e.crop, src = c.l || c.t || c.r || c.b ? `<a:srcRect l="${Math.round(c.l * 100000)}" t="${Math.round(c.t * 100000)}" r="${Math.round(c.r * 100000)}" b="${Math.round(c.b * 100000)}"/>` : '';
    const geom = e.mask === 'ellipse' ? 'ellipse' : e.rad > 0 ? 'roundRect' : 'rect';
    const av = geom === 'roundRect' ? `<a:avLst><a:gd name="adj" fmla="val ${Math.round(Math.min(50000, (e.rad / Math.max(1, Math.min(e.w, e.h))) * 100000))}"/></a:avLst>` : '<a:avLst/>';
    return `<p:pic><p:nvPicPr>${cNvPr(e, id, 'Picture ' + id)}<p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${rid}"/>${src}<a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${xfrm(e)}<a:prstGeom prst="${geom}">${av}</a:prstGeom>${lnXml({ ...e, type: 'image' })}${shadowXml(e.shadow)}</p:spPr></p:pic>`;
  }
  function tableXml(e, id) {
    const bandTint = (c) => mix(c, '#ffffff', 0.88);
    const ln = (tag) => `<a:${tag} w="${emu(1)}">${solid(e.bc, 1)}</a:${tag}>`;
    const rows = e.rows.map((r, ri) => {
      const hdr = e.hdr && ri === 0;
      const cells = r.cells.map((c) => {
        const fill = c.fill || (hdr ? e.ac : e.band && (ri - (e.hdr ? 1 : 0)) % 2 === 1 ? bandTint(e.bc) : null);
        const ink = c.c || (hdr ? (isDark(e.ac) ? '#ffffff' : '#111111') : e.ts.c);
        const run = { b: c.b ?? hdr, c: ink };
        const para = { al: c.al, bu: null, lv: 0, ls: null, sb: 0, runs: c.t ? [{ ...run, t: c.t }] : [] };
        const cellText = paragraphsXml({ ts: e.ts, al: c.al, paras: String(c.t).split('\n').map((t) => ({ ...para, runs: t ? [{ ...run, t }] : [] })) });
        return `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/>${cellText}</a:txBody><a:tcPr marL="${emu(10)}" marR="${emu(10)}" marT="${emu(6)}" marB="${emu(6)}" anchor="ctr">${ln('lnL')}${ln('lnR')}${ln('lnT')}${ln('lnB')}${fill ? solid(fill, 1) : '<a:noFill/>'}</a:tcPr></a:tc>`;
      }).join('');
      return `<a:tr h="${emu(r.h)}">${cells}</a:tr>`;
    }).join('');
    return `<p:graphicFrame><p:nvGraphicFramePr>${cNvPr(e, id, 'Table ' + id)}<p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="${emu(e.x)}" y="${emu(e.y)}"/><a:ext cx="${emu(e.w)}" cy="${emu(e.h)}"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="${e.hdr ? 1 : 0}" bandRow="${e.band ? 1 : 0}"/><a:tblGrid>${e.cols.map((w) => `<a:gridCol w="${emu(w)}"/>`).join('')}</a:tblGrid>${rows}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
  }

  function dataUrlToBytes(url) {
    const m = /^data:([^;,]+)(;base64)?,(.*)$/s.exec(url || '');
    if (!m) return null;
    let bytes;
    if (m[2]) { const bin = atob(m[3]); bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i); }
    else bytes = new TextEncoder().encode(decodeURIComponent(m[3]));
    const ext = { 'image/png': 'png', 'image/jpeg': 'jpeg', 'image/jpg': 'jpeg', 'image/gif': 'gif' }[m[1]];
    return ext ? { bytes, ext } : null;
  }

  const rels = (items) => HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + items.map(([id, type, target, ext]) => `<Relationship Id="${id}" Type="${type.startsWith('http') ? type : REL + '/' + type}" Target="${esc(target)}"${ext ? ' TargetMode="External"' : ''}/>`).join('') + '</Relationships>';

  function themeXml(t) {
    const c = (v) => `<a:srgbClr val="${hex(v)}"/>`;
    return HEAD + `<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Sliders"><a:themeElements><a:clrScheme name="Sliders"><a:dk1>${c(t.text)}</a:dk1><a:lt1>${c(t.bg)}</a:lt1><a:dk2>${c(mix(t.text, t.bg, 0.2))}</a:dk2><a:lt2>${c(mix(t.bg, t.text, 0.08))}</a:lt2>` +
      t.acc.map((a, i) => `<a:accent${i + 1}>${c(a)}</a:accent${i + 1}>`).join('') + `<a:hlink>${c('#1c7ed6')}</a:hlink><a:folHlink>${c('#7048e8')}</a:folHlink></a:clrScheme>` +
      `<a:fontScheme name="Sliders"><a:majorFont><a:latin typeface="${esc(t.hf)}"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="${esc(t.bf)}"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme>` +
      '<a:fmtScheme name="Sliders"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>' +
      '<a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst>' +
      '<a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>' +
      '<a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>';
  }
  const CLRMAP = '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>';
  const MASTER = HEAD + `<p:sldMaster ${NS}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>${GRP}</p:spTree></p:cSld>${CLRMAP}<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>`;
  const LAYOUT = HEAD + `<p:sldLayout ${NS} type="blank" preserve="1"><p:cSld name="Blank"><p:spTree>${GRP}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;
  const ph = (id, name, type, idx, x, y, w, h) => `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr><a:spLocks noGrp="1"${type === 'sldImg' ? ' noRot="1" noChangeAspect="1"' : ''}/></p:cNvSpPr><p:nvPr><p:ph type="${type}"${idx ? ` idx="${idx}"` : ''}/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>${type === 'body' ? '<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="en-US"/></a:p></p:txBody>' : ''}</p:sp>`;
  const NOTES_MASTER = HEAD + `<p:notesMaster ${NS}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>${GRP}${ph(2, 'Slide Image Placeholder 1', 'sldImg', 2, 685800, 1143000, 5486400, 3086100)}${ph(3, 'Notes Placeholder 2', 'body', 3, 685800, 4400550, 5486400, 3600450)}</p:spTree></p:cSld>${CLRMAP}</p:notesMaster>`;

  const TRANS = { fade: '<p:fade/>', push: '<p:push dir="l"/>', wipe: '<p:wipe dir="l"/>', zoom: '<p:zoom dir="in"/>', flip: '<p:fade/>', cube: '<p:fade/>' };

  // doc: { title, theme(obj), footer, slides }, assets: { id: dataURL }, raster: { elId|assetId: pngDataURL } (charts, svg/webp images)
  function buildPptx(doc, assets, raster = {}) {
    const enc = new TextEncoder();
    const files = [];
    const add = (name, data) => files.push({ name, data: typeof data === 'string' ? enc.encode(data) : data });
    const exts = new Set();
    let mediaN = 0, notesN = 0;
    const theme = doc.themeObj || { bg: '#ffffff', text: '#1f2430', acc: ['#4f6df5', '#e8590c', '#2f9e44', '#f59f00', '#7048e8', '#0c8599'], hf: 'Arial', bf: 'Arial' };
    const media = new Map(); // dataUrl -> target
    const addMedia = (url) => {
      if (media.has(url)) return media.get(url);
      const img = dataUrlToBytes(url);
      if (!img) return null;
      mediaN++; exts.add(img.ext);
      const name = `image${mediaN}.${img.ext}`;
      add('ppt/media/' + name, img.bytes);
      media.set(url, name);
      return name;
    };

    doc.slides.forEach((slide, si) => {
      const n = si + 1;
      const srels = [['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml']];
      const rid = (type, target, ext) => { const id = `rId${srels.length + 1}`; srels.push([id, type, target, ext]); return id; };
      const links = new Map();
      const ctx = { link: (url) => { if (!links.has(url)) links.set(url, rid('hyperlink', url, true)); return links.get(url); } };
      let nextId = 1;
      const emit = (e) => {
        const id = ++nextId;
        if (e.type === 'image') {
          const url = raster[e.asset] || assets[e.asset];
          const m = url && addMedia(url);
          return m ? picXml(e, id, rid('image', '../media/' + m)) : '';
        }
        if (e.type === 'chart') { const url = raster[e.id]; const m = url && addMedia(url); return m ? picXml({ ...e, crop: { l: 0, t: 0, r: 0, b: 0 }, mask: 'rect', rad: 0, sw: 0 }, id, rid('image', '../media/' + m)) : ''; }
        if (e.type === 'table') return tableXml(e, id);
        if (e.type === 'line') return lineXml(e, id);
        if (e.type === 'group') {
          const kids = e.kids.map(emit).join('');
          const rot = e.rot ? ` rot="${Math.round((((e.rot % 360) + 360) % 360) * 60000)}"` : '';
          return `<p:grpSp><p:nvGrpSpPr>${cNvPr(e, id, 'Group ' + id)}<p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm${rot}><a:off x="${emu(e.x)}" y="${emu(e.y)}"/><a:ext cx="${emu(e.w)}" cy="${emu(e.h)}"/><a:chOff x="0" y="0"/><a:chExt cx="${emu(e.cw)}" cy="${emu(e.ch)}"/></a:xfrm></p:grpSpPr>${kids}</p:grpSp>`;
        }
        return shapeXml(e, id, ctx);
      };
      let shapes = slide.els.map(emit).join('');
      // footer + slide number as plain text boxes
      const foot = (text, align, x) => { const id = ++nextId; return shapeXml({ type: 'text', shape: 'rect', x, y: 500, w: 400, h: 28, rot: 0, fill: null, stroke: null, sw: 0, op: 1, pad: 0, va: 'middle', al: align, autoh: false, ts: { fs: 14, ff: theme.bf, c: mix(theme.bg, theme.text, 0.55), b: false, i: false, u: false, s: false }, paras: [{ al: null, bu: null, lv: 0, ls: null, sb: 0, runs: [{ t: text }] }] }, id, ctx); };
      if (doc.footer && doc.footer.text) shapes += foot(doc.footer.text, 'left', 40);
      if (doc.footer && doc.footer.num) shapes += foot(String(si + 1), 'right', 520);

      let bg;
      const b = slide.bg || {};
      if (b.img && assets[b.img] && addMedia(raster[b.img] || assets[b.img])) bg = `<a:blipFill dpi="0" rotWithShape="1"><a:blip r:embed="${rid('image', '../media/' + addMedia(raster[b.img] || assets[b.img]))}"/><a:stretch><a:fillRect/></a:stretch></a:blipFill>`;
      else bg = fillXml(b.g ? { g: b.g, a: b.a ?? 90 } : b.c || '#ffffff', 1);

      let notes = '';
      if (slide.notes && slide.notes.trim()) {
        notesN++;
        const paras = clean(slide.notes).split('\n').map((l) => `<a:p><a:r><a:rPr lang="en-US" dirty="0"/><a:t>${esc(l)}</a:t></a:r></a:p>`).join('');
        add(`ppt/notesSlides/notesSlide${notesN}.xml`, HEAD + `<p:notes ${NS}><p:cSld><p:spTree>${GRP}<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image Placeholder 1"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp><p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes Placeholder 2"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/>${paras}</p:txBody></p:sp></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>`);
        add(`ppt/notesSlides/_rels/notesSlide${notesN}.xml.rels`, rels([['rId1', 'notesMaster', '../notesMasters/notesMaster1.xml'], ['rId2', 'slide', `../slides/slide${n}.xml`]]));
        rid('notesSlide', `../notesSlides/notesSlide${notesN}.xml`);
        notes = String(notesN);
      }
      const tr = slide.trans && slide.trans.k !== 'none' && TRANS[slide.trans.k] ? `<p:transition spd="${slide.trans.d <= 400 ? 'fast' : slide.trans.d >= 1000 ? 'slow' : 'med'}">${TRANS[slide.trans.k]}</p:transition>` : '';
      add(`ppt/slides/slide${n}.xml`, HEAD + `<p:sld ${NS}${slide.hidden ? ' show="0"' : ''}><p:cSld><p:bg><p:bgPr>${bg}<a:effectLst/></p:bgPr></p:bg><p:spTree>${GRP}${shapes}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>${tr}</p:sld>`);
      add(`ppt/slides/_rels/slide${n}.xml.rels`, rels(srels));
    });

    const count = doc.slides.length;
    const hasNotes = notesN > 0;
    add('[Content_Types].xml', HEAD + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      [...exts].map((x) => `<Default Extension="${x}" ContentType="image/${x}"/>`).join('') +
      '<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
      (hasNotes ? '<Override PartName="/ppt/notesMasters/notesMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesMaster+xml"/><Override PartName="/ppt/theme/theme2.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>' + Array.from({ length: notesN }, (_, i) => `<Override PartName="/ppt/notesSlides/notesSlide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml"/>`).join('') : '') +
      doc.slides.map((_, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`).join('') + '</Types>');
    add('_rels/.rels', HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + `<Relationship Id="rId1" Type="${REL}/officeDocument" Target="ppt/presentation.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`);
    add('docProps/core.xml', HEAD + '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' + `<dc:title>${esc(clean(doc.title || 'Untitled'))}</dc:title><dc:creator>Sliders</dc:creator></cp:coreProperties>`);
    const nmRid = `rId${count + 3}`;
    add('ppt/presentation.xml', HEAD + `<p:presentation ${NS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>${hasNotes ? `<p:notesMasterIdLst><p:notesMasterId r:id="${nmRid}"/></p:notesMasterIdLst>` : ''}<p:sldIdLst>` + doc.slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`).join('') + '</p:sldIdLst><p:sldSz cx="9144000" cy="5143500"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>');
    add('ppt/_rels/presentation.xml.rels', rels([['rId1', 'slideMaster', 'slideMasters/slideMaster1.xml'], ...doc.slides.map((_, i) => [`rId${i + 2}`, 'slide', `slides/slide${i + 1}.xml`]), [`rId${count + 2}`, 'theme', 'theme/theme1.xml'], ...(hasNotes ? [[nmRid, 'notesMaster', 'notesMasters/notesMaster1.xml']] : [])]));
    add('ppt/slideMasters/slideMaster1.xml', MASTER);
    add('ppt/slideMasters/_rels/slideMaster1.xml.rels', rels([['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'], ['rId2', 'theme', '../theme/theme1.xml']]));
    add('ppt/slideLayouts/slideLayout1.xml', LAYOUT);
    add('ppt/slideLayouts/_rels/slideLayout1.xml.rels', rels([['rId1', 'slideMaster', '../slideMasters/slideMaster1.xml']]));
    add('ppt/theme/theme1.xml', themeXml(theme));
    if (hasNotes) {
      add('ppt/notesMasters/notesMaster1.xml', NOTES_MASTER);
      add('ppt/notesMasters/_rels/notesMaster1.xml.rels', rels([['rId1', 'theme', '../theme/theme2.xml']]));
      add('ppt/theme/theme2.xml', themeXml(theme));
    }
    return Zip.zip(files);
  }

  const api = { buildPptx, dataUrlToBytes, PRESET };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Pptx = api;
})(typeof self !== 'undefined' ? self : this);
