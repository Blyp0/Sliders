// Builds a .pptx (OOXML) package from a Sliders document. No dependencies besides zip.js.
// Slide space is 960x540 px; 1 px = 9525 EMU, giving a 10in x 5.625in (16:9) slide.
(function (root) {
  const Zip = typeof require === 'function' && typeof module !== 'undefined' ? require('./zip.js') : root.Zip;
  const EMU = 9525;
  const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const GRP = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // Strip characters that are illegal in XML 1.0.
  const clean = (s) => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '');
  const emu = (px) => Math.round(px * EMU);
  const hex = (c) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c.slice(1).toUpperCase() : '000000');

  function solid(color, alpha) {
    const a = alpha < 1 ? `<a:alpha val="${Math.round(alpha * 100000)}"/>` : '';
    return `<a:solidFill><a:srgbClr val="${hex(color)}">${a}</a:srgbClr></a:solidFill>`;
  }

  const PRESET = { text: 'rect', rect: 'rect', round: 'roundRect', ellipse: 'ellipse', triangle: 'triangle', arrow: 'rightArrow', line: 'line' };

  function xfrm(e) {
    const rot = e.rot ? ` rot="${Math.round((((e.rot % 360) + 360) % 360) * 60000)}"` : '';
    // A preset "line" runs corner to corner, so flatten it to a horizontal line through the box centre.
    const flat = e.type === 'line';
    const y = flat ? e.y + e.h / 2 : e.y;
    return `<a:xfrm${rot}><a:off x="${emu(e.x)}" y="${emu(y)}"/><a:ext cx="${emu(e.w)}" cy="${flat ? 0 : emu(e.h)}"/></a:xfrm>`;
  }

  function paragraphs(e) {
    const algn = { left: 'l', center: 'ctr', right: 'r' }[e.al] || 'l';
    const sz = Math.max(100, Math.round(e.fs * 0.75 * 100));
    const font = `<a:latin typeface="${esc(e.ff)}"/><a:cs typeface="${esc(e.ff)}"/>`;
    const rpr = (tag) =>
      `<a:${tag} lang="en-US" sz="${sz}" b="${e.b ? 1 : 0}" i="${e.i ? 1 : 0}"${e.u ? ' u="sng"' : ''} dirty="0">${solid(e.color, 1)}${font}</a:${tag}>`;
    return clean(e.text || '')
      .split('\n')
      .map((line) =>
        line === ''
          ? `<a:p><a:pPr algn="${algn}"/>${rpr('endParaRPr')}</a:p>`
          : `<a:p><a:pPr algn="${algn}"/><a:r>${rpr('rPr')}<a:t>${esc(line)}</a:t></a:r></a:p>`
      )
      .join('');
  }

  function shapeXml(e, id) {
    const isLine = e.type === 'line';
    const fill = !isLine && e.fill ? solid(e.fill, e.op) : '<a:noFill/>';
    const sw = isLine ? Math.max(e.sw, 1) : e.sw;
    const ln = sw > 0 && e.stroke ? `<a:ln w="${emu(sw)}">${solid(e.stroke, e.op)}</a:ln>` : '<a:ln><a:noFill/></a:ln>';
    const anchor = { top: 't', middle: 'ctr', bottom: 'b' }[e.va] || 't';
    const body = isLine
      ? '<a:bodyPr/><a:lstStyle/><a:p><a:endParaRPr lang="en-US"/></a:p>'
      : `<a:bodyPr wrap="square" lIns="76200" tIns="76200" rIns="76200" bIns="76200" anchor="${anchor}" rtlCol="0"><a:noAutofit/></a:bodyPr><a:lstStyle/>${paragraphs(e)}`;
    const adj = e.type === 'round' ? '<a:avLst><a:gd name="adj" fmla="val 16667"/></a:avLst>' : '<a:avLst/>';
    return (
      `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${esc(e.type)} ${id}"/><p:cNvSpPr${e.type === 'text' ? ' txBox="1"' : ''}/><p:nvPr/></p:nvSpPr>` +
      `<p:spPr>${xfrm(e)}<a:prstGeom prst="${PRESET[e.type]}">${adj}</a:prstGeom>${fill}${ln}</p:spPr>` +
      `<p:txBody>${body}</p:txBody></p:sp>`
    );
  }

  function picXml(e, id, rid) {
    return (
      `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="Picture ${id}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>` +
      `<p:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>` +
      `<p:spPr>${xfrm(e)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`
    );
  }

  function dataUrlToBytes(url) {
    const m = /^data:([^;,]+)(;base64)?,(.*)$/s.exec(url);
    if (!m) return null;
    const mime = m[1];
    let bytes;
    if (m[2]) {
      const bin = atob(m[3]);
      bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    } else {
      bytes = new TextEncoder().encode(decodeURIComponent(m[3]));
    }
    const ext = { 'image/png': 'png', 'image/jpeg': 'jpeg', 'image/jpg': 'jpeg', 'image/gif': 'gif' }[mime];
    return ext ? { bytes, ext } : null;
  }

  const rels = (items) =>
    HEAD + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    items.map(([id, type, target]) => `<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}"/>`).join('') +
    '</Relationships>';

  const THEME = HEAD +
    '<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Sliders"><a:themeElements>' +
    '<a:clrScheme name="Sliders"><a:dk1><a:srgbClr val="000000"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="1F2430"/></a:dk2><a:lt2><a:srgbClr val="F2F3F7"/></a:lt2>' +
    '<a:accent1><a:srgbClr val="4F6DF5"/></a:accent1><a:accent2><a:srgbClr val="E8590C"/></a:accent2><a:accent3><a:srgbClr val="51CF66"/></a:accent3><a:accent4><a:srgbClr val="FFB347"/></a:accent4><a:accent5><a:srgbClr val="7AA2FF"/></a:accent5><a:accent6><a:srgbClr val="9775FA"/></a:accent6>' +
    '<a:hlink><a:srgbClr val="1C7ED6"/></a:hlink><a:folHlink><a:srgbClr val="7048E8"/></a:folHlink></a:clrScheme>' +
    '<a:fontScheme name="Sliders"><a:majorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme>' +
    '<a:fmtScheme name="Sliders">' +
    '<a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>' +
    '<a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst>' +
    '<a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>' +
    '<a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst>' +
    '</a:fmtScheme></a:themeElements></a:theme>';

  const MASTER = HEAD +
    `<p:sldMaster ${NS}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>${GRP}</p:spTree></p:cSld>` +
    '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>' +
    '<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>';

  const LAYOUT = HEAD +
    `<p:sldLayout ${NS} type="blank" preserve="1"><p:cSld name="Blank"><p:spTree>${GRP}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;

  // doc: { title, slides: [{ bg, els: [...] }] }, assets: { id: dataURL }  ->  Uint8Array
  function buildPptx(doc, assets) {
    const enc = new TextEncoder();
    const files = [];
    const add = (name, data) => files.push({ name, data: typeof data === 'string' ? enc.encode(data) : data });
    const exts = new Set();
    let mediaN = 0;

    doc.slides.forEach((slide, si) => {
      const n = si + 1;
      const srels = [['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml']];
      let shapes = '';
      slide.els.forEach((e, ei) => {
        const id = ei + 2;
        if (e.type === 'image') {
          const img = assets[e.asset] && dataUrlToBytes(assets[e.asset]);
          if (!img) return;
          mediaN++;
          exts.add(img.ext);
          add(`ppt/media/image${mediaN}.${img.ext}`, img.bytes);
          const rid = `rId${srels.length + 1}`;
          srels.push([rid, 'image', `../media/image${mediaN}.${img.ext}`]);
          shapes += picXml(e, id, rid);
        } else if (PRESET[e.type]) {
          shapes += shapeXml(e, id);
        }
      });
      add(`ppt/slides/slide${n}.xml`, HEAD +
        `<p:sld ${NS}><p:cSld><p:bg><p:bgPr>${solid(slide.bg, 1)}<a:effectLst/></p:bgPr></p:bg><p:spTree>${GRP}${shapes}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`);
      add(`ppt/slides/_rels/slide${n}.xml.rels`, rels(srels));
    });

    const count = doc.slides.length;
    add('[Content_Types].xml', HEAD +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      [...exts].map((x) => `<Default Extension="${x}" ContentType="image/${x}"/>`).join('') +
      '<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>' +
      '<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>' +
      '<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>' +
      '<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>' +
      '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
      doc.slides.map((_, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`).join('') +
      '</Types>');
    add('_rels/.rels', HEAD +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      `<Relationship Id="rId1" Type="${REL}/officeDocument" Target="ppt/presentation.xml"/>` +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>');
    add('docProps/core.xml', HEAD +
      '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
      `<dc:title>${esc(clean(doc.title || 'Untitled'))}</dc:title><dc:creator>Sliders</dc:creator></cp:coreProperties>`);
    add('ppt/presentation.xml', HEAD +
      `<p:presentation ${NS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>` +
      doc.slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`).join('') +
      '</p:sldIdLst><p:sldSz cx="9144000" cy="5143500"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>');
    add('ppt/_rels/presentation.xml.rels', rels([
      ['rId1', 'slideMaster', 'slideMasters/slideMaster1.xml'],
      ...doc.slides.map((_, i) => [`rId${i + 2}`, 'slide', `slides/slide${i + 1}.xml`]),
      [`rId${count + 2}`, 'theme', 'theme/theme1.xml'],
    ]));
    add('ppt/slideMasters/slideMaster1.xml', MASTER);
    add('ppt/slideMasters/_rels/slideMaster1.xml.rels', rels([['rId1', 'slideLayout', '../slideLayouts/slideLayout1.xml'], ['rId2', 'theme', '../theme/theme1.xml']]));
    add('ppt/slideLayouts/slideLayout1.xml', LAYOUT);
    add('ppt/slideLayouts/_rels/slideLayout1.xml.rels', rels([['rId1', 'slideMaster', '../slideMasters/slideMaster1.xml']]));
    add('ppt/theme/theme1.xml', THEME);
    return Zip.zip(files);
  }

  const api = { buildPptx, dataUrlToBytes };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Pptx = api;
})(typeof self !== 'undefined' ? self : this);
