const CACHE_NAME = 'baeknyeon-baseball-v62';
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/styles.css',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './assets/logos/BUS.png',
  './assets/logos/DAE.png',
  './assets/logos/SEO.png',
  './assets/logos/DGU.png',
  './assets/logos/HAN.png',
  './assets/logos/CHW.png',
  './assets/logos/SUW.png',
  './assets/logos/INC.png',
  './assets/logos/WST.png',
  './assets/logos/GWJ.png',
  './js/data/constants.js',
  './js/engine/rng.js',
  './js/engine/storage.js',
  './js/engine/player.js',
  './js/engine/manager.js',
  './js/engine/simulator.js',
  './js/engine/international.js',
  './js/engine/offseason.js',
  './js/engine/bingo.js',
  './js/engine/league.js',
  './js/ui/helpers.js',
  './js/ui/portrait.js',
  './js/ui/views/matchView.js',
  './js/ui/views/rosterView.js',
  './js/ui/views/frontOfficeView.js',
  './js/ui/views/leagueView.js',
  './js/ui/views/historyView.js',
  './js/ui/views/playerModal.js',
  './js/ui/app.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// Network-first strategy: always loads freshest JS/CSS online, falls back to cache offline!
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    fetch(event.request, { cache: 'no-store' })
      .then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});
