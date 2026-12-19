// Offline cache for the app shell (cache-first, update in background).
const CACHE = 'sliders-v2-6';
const SHELL = ['./', 'index.html', 'styles.css', 'manifest.webmanifest', 'icon.svg', ...['util', 'shapes', 'model', 'charts', 'render', 'rendercss', 'editor', 'richtext', 'zip', 'pptx', 'pptx-import', 'present', 'files', 'sample', 'templates', 'spec', 'ui', 'collab', 'collab-ui', 'commands', 'panels', 'main'].map((n) => `js/${n}.js`)];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => {
    const net = fetch(e.request).then((r) => { if (r.ok) caches.open(CACHE).then((c) => c.put(e.request, r.clone())); return r; }).catch(() => hit);
    return hit || net;
  }));
});
