const CACHE_NAME = 'hk-trail-atlas-offline-v17-r2';
const CORE_ASSETS = [
  './',
  './index.html',
  './hk100_peaks_v2_clean.json',
  './peaks_v2_clean.json',
  './trails_4_v3.json',
  './challenge_routes_v4.json',
  './seasonal_spots.json',
  './distance_posts_clean.json',
  './osm_routing_graph.json',
  './japan_300_peaks.json',
  './japan_layers.json',
  './icon-512.png',
  './icon-192.png',
  './apple-touch-icon.png',
  './brand-icon.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(CORE_ASSETS).catch(() => {}))
  );
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(
      keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))
    )).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const url = event.request.url;
  if (
    url.includes('geodata.gov.hk') ||
    url.includes('arcgisonline.com') ||
    url.includes('unpkg.com') ||
    url.includes('cyberjapandata.gsi.go.jp') ||
    url.endsWith('.json') ||
    url.endsWith('.html') ||
    url.endsWith('.png')
  ) {
    event.respondWith(
      caches.match(event.request).then(cached => {
        const fetchPromise = fetch(event.request).then(networkRes => {
          if (networkRes && networkRes.status === 200) {
            const clone = networkRes.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(event.request, clone));
          }
          return networkRes;
        }).catch(() => cached);
        return cached || fetchPromise;
      })
    );
  }
});
