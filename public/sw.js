// Offline support. App files: network first, so updates arrive, with the saved copy as fallback.
// Shipped tiles: saved copy first, since they never change (raise TILES if they are ever rebaked).
// Live tiles from other sites are left to the browser.
const APP = 'mars-app-1', TILES = 'mars-tiles-1';
const shell = ['./', 'style.css', 'app.js', 'glass.js', 'sources.js', 'geo-worker.js', 'sheet-worker.js', 'rover-worker.js', 'manifest.webmanifest', 'data/names.json', 'data/landings.json', 'data/rovers.json', 'data/hirise.png', 'data/hirise-gale.png',
  'vendor/maplibre-gl.js', 'vendor/lerc.min.js', 'vendor/maplibre-gl.css', 'thumbs/elevation.webp', 'thumbs/color.webp', 'thumbs/ctx.webp', 'icons/icon-192.png',
  ...['normal', 'italic'].flatMap(s => ['', '-ext'].map(e => `fonts/instrument-sans-latin${e}-wght-${s}.woff2`))];
// The whole globe at overview zoom works offline from the first visit (about 7 MB); closer tiles are saved as they are seen.
const globe = ['elevation', 'color', 'ctx', 'dem'].flatMap(l => [0, 1, 2, 3].map(z => `tiles/${l}/${z}/0_0.webp`));

addEventListener('install', e => {
  skipWaiting();
  e.waitUntil(Promise.all([caches.open(APP).then(c => c.addAll(shell.map(u => new Request(u, { cache: 'reload' })))), caches.open(TILES).then(async c => { const have = await Promise.all(globe.map(u => c.match(u))); return c.addAll(globe.filter((u, i) => !have[i])); })]));
});
addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(ks => Promise.all(ks.filter(k => k.startsWith('mars-') && k !== APP && k !== TILES).map(k => caches.delete(k)))).then(() => clients.claim())));

const save = (cache, req, res) => { if (res.ok && res.status === 200) { const copy = res.clone(); return caches.open(cache).then(c => c.put(req, copy)).catch(() => { }); } };
addEventListener('fetch', e => {
  const { request: r } = e, url = new URL(r.url);
  if (r.method !== 'GET' || url.origin !== location.origin || !url.href.startsWith(registration.scope)) return;
  if (url.pathname.includes('/tiles/')) e.respondWith(caches.match(r).then(hit => hit || fetch(r).then(res => { e.waitUntil(Promise.resolve(save(TILES, r, res))); return res; })));
  else e.respondWith(fetch(r).then(res => { e.waitUntil(Promise.resolve(save(APP, r, res))); return res; })
    .catch(async err => await caches.match(r, { ignoreSearch: true }) || (r.mode === 'navigate' && await caches.match('./')) || Promise.reject(err)));
});
