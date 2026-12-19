// Run: node test/pptx.test.js  -> writes the given path (default: test/out.pptx) and checks the zip structure.
const fs = require('fs');
const path = require('path');
const { buildPptx } = require('../js/pptx.js');
const { crc32 } = require('../js/zip.js');

const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const base = { rot: 0, fill: null, stroke: null, sw: 0, op: 1, text: '', fs: 24, ff: 'Arial', color: '#112233', b: false, i: false, u: false, al: 'left', va: 'top' };
const doc = {
  title: 'Test & <deck>',
  slides: [
    { bg: '#ffffff', els: [
      { ...base, type: 'text', x: 60, y: 40, w: 800, h: 80, text: 'Hello & <world>\n\nSecond "line"', b: true, al: 'center' },
      { ...base, type: 'rect', x: 100, y: 200, w: 200, h: 100, fill: '#4f6df5', stroke: '#000000', sw: 2, op: 0.5, text: 'Box', al: 'center', va: 'middle' },
      { ...base, type: 'round', x: 320, y: 200, w: 200, h: 100, fill: '#e8590c' },
      { ...base, type: 'ellipse', x: 540, y: 200, w: 100, h: 100, fill: '#51cf66', rot: 30 },
      { ...base, type: 'triangle', x: 660, y: 200, w: 100, h: 100, fill: '#ffb347' },
      { ...base, type: 'arrow', x: 100, y: 340, w: 240, h: 120, fill: '#7aa2ff' },
      { ...base, type: 'line', x: 400, y: 380, w: 300, h: 12, stroke: '#1f2430', sw: 4 },
      { ...base, type: 'image', x: 760, y: 340, w: 100, h: 100, asset: 'a1' },
    ] },
    { bg: '#14161c', els: [] },
  ],
};
const out = buildPptx(doc, { a1: png });
const dest = process.argv[2] || path.join(__dirname, 'out.pptx');
fs.writeFileSync(dest, out);

// crc32 sanity (known vector) and zip signature
if (crc32(new TextEncoder().encode('123456789')) !== 0xcbf43926) throw new Error('crc32 broken');
if (out[0] !== 0x50 || out[1] !== 0x4b) throw new Error('not a zip');
console.log('wrote', dest, out.length, 'bytes');
