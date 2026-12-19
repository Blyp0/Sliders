// Spec builder + lint + CLI end to end.
const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const ok = (n, c) => console.log(c ? 'ok  ' : 'FAIL', n);
const cli = path.join(__dirname, '..', 'bin', 'sliders.js'), demo = path.join(__dirname, '..', 'examples', 'demo.json');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sl-'));
const run = (...a) => spawnSync('node', [cli, ...a], { encoding: 'utf8' });
let r = run('build', demo, '-o', path.join(tmp, 'd.pptx'), '-o', path.join(tmp, 'd.pdf'), '-o', path.join(tmp, 'd.html'), '-o', path.join(tmp, 'd.sliders.json'));
ok('build exits 0', r.status === 0);
ok('pptx is a zip', fs.readFileSync(path.join(tmp, 'd.pptx')).subarray(0, 2).toString() === 'PK');
ok('pdf written', fs.readFileSync(path.join(tmp, 'd.pdf')).subarray(0, 4).toString() === '%PDF');
ok('auto-fit reported', /auto-fit: slide 6/.test(r.stderr));
// round trip: pptx -> outline
r = run('outline', path.join(tmp, 'd.pptx'));
ok('pptx re-imports (6 slides)', r.status === 0 && (r.stdout.match(/^Slide \d/gm) || []).length === 6);
// lint catches real problems
const bad = { slides: [{ layout: 'blank', elements: [{ type: 'text', x: 800, y: 500, w: 400, h: 100, text: 'off the edge', color: '#eeeeee' }, { type: 'text', x: 10, y: 10, w: 300, h: 30, text: 'x '.repeat(200), size: 30 }, { type: 'bogus' }] }] };
fs.writeFileSync(path.join(tmp, 'bad.json'), JSON.stringify(bad));
r = run('check', path.join(tmp, 'bad.json'), '--no-fit', '--json');
const j = JSON.parse(r.stdout);
ok('check exits 1 on errors', r.status === 1);
ok('flags off-slide', j.issues.some((i) => i.code === 'off-slide'));
ok('flags overflow', j.issues.some((i) => i.code === 'overflow'));
ok('flags contrast', j.issues.some((i) => i.code === 'contrast'));
ok('warns on unknown element', j.warnings.some((w) => /unknown element type/.test(w)));
// image from file path
fs.writeFileSync(path.join(tmp, 'p.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'));
fs.writeFileSync(path.join(tmp, 'img.json'), JSON.stringify({ slides: [{ title: 'Pic', elements: [{ type: 'image', src: 'p.png', alt: 'a pixel', fit: 'contain' }] }] }));
r = run('outline', path.join(tmp, 'img.json'));
ok('image by file path', r.status === 0 && /image/.test(r.stdout));
r = run('schema');
ok('schema lists layouts', JSON.parse(r.stdout).layouts.includes('content'));
process.exit(0);
