// Free image search for decks. Uses Openverse (no API key): openly licensed photos, including Wikimedia Commons.
// Every result carries the data needed to credit it: author, licence, source page.
const fs = require('fs'), path = require('path');
const API = 'https://api.openverse.org/v1/images/';
const UA = { 'User-Agent': 'SlidersCLI/1.0 (open-source presentation tool)' };
const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' };

const licName = (r) => (r.license === 'cc0' ? 'CC0 1.0' : r.license === 'pdm' ? 'Public Domain Mark 1.0' : `CC ${r.license.toUpperCase()} ${r.license_version || ''}`.trim());

// -> [{ title, author, license, licenseUrl, page, url, thumb, width, height, provider }]
async function search(query, { n = 5, orientation } = {}) {
  const q = new URLSearchParams({ q: query, page_size: String(Math.min(20, Math.max(1, n * 2))), license_type: 'commercial,modification', mature: 'false' });
  if (orientation) q.set('aspect_ratio', { wide: 'wide', tall: 'tall', square: 'square' }[orientation] || orientation);
  let r;
  for (let i = 0; i < 3; i++) { r = await fetch(`${API}?${q}`, { headers: UA }); if (r.status !== 429 && r.status < 500) break; await new Promise((f) => setTimeout(f, 1500 * (i + 1))); }
  if (!r.ok) throw new Error(`image search "${query}": HTTP ${r.status}`);
  const j = await r.json();
  return j.results
    .filter((x) => x.url && /\.(jpe?g|png|webp|gif)(\?|$)/i.test(x.url))
    .map((x) => ({ title: x.title || query, author: x.creator || '', license: licName(x), licenseUrl: x.license_url || '', page: x.foreign_landing_url || x.url, url: x.url, thumb: x.thumbnail, width: x.width || 0, height: x.height || 0, provider: x.source || x.provider || '' }))
    .sort((a, b) => (b.width >= 800) - (a.width >= 800)) // stable: usable resolution first, relevance order kept
    .slice(0, n);
}

// Fetch the image bytes of a hit: { buf, ext }.
async function fetchImage(hit) {
  const r = await fetch(hit.url, { headers: UA });
  if (!r.ok) throw new Error(`download ${hit.url}: HTTP ${r.status}`);
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > 15e6) throw new Error(`${hit.url}: larger than 15 MB`);
  return { buf, ext: EXT[(r.headers.get('content-type') || '').split(';')[0]] || 'jpg' };
}

// Save a hit into dir; returns the file path.
async function download(hit, dir, name) {
  fs.mkdirSync(dir, { recursive: true });
  const { buf, ext } = await fetchImage(hit);
  const f = path.join(dir, `${name}.${ext}`);
  fs.writeFileSync(f, buf);
  return f;
}

// The "sources" entry for a hit (see docs/SPEC.md, Citations).
const toSource = (hit) => ({ author: hit.author, title: hit.title, publisher: hit.provider ? hit.provider[0].toUpperCase() + hit.provider.slice(1) : '', url: hit.page, license: hit.license, kind: 'image' });
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'image';

module.exports = { search, fetchImage, download, toSource, slug };
