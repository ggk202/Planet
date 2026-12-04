// Offline support: network-first (so updates arrive without version bumps), cache as fallback.
const CACHE = 'planet-v1';
const PRECACHE = [
  './',
  './index.html',
  './style.css',
  './manifest.webmanifest',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon.svg',
  './src/main.js',
  './src/render/globe.js',
  './src/render/scene.js',
  './src/sim/biomes.js',
  './src/sim/grid.js',
  './src/sim/noise3.js',
  './src/sim/planet.js',
  './src/sim/rng.js',
  './src/sim/save.js',
  './src/sim/tools.js',
  './src/sim/worker.js',
  './src/storage.js',
  './src/ui/dom.js',
  './src/ui/inspector.js',
  './src/ui/toolbar.js',
  './src/ui/topbar.js',
  './vendor/OrbitControls.js',
  './vendor/three.module.min.js',
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  // no-cache: revalidate with the server, so a stale HTTP cache can't keep serving old code while online.
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((res) => {
    if (res.ok && new URL(e.request.url).origin === location.origin) {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy));
    }
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
