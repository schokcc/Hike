const CACHE_NAME = 'hk100-atlas-offline-v1';
const CORE_ASSETS = [
  './',
  './index.html',
  './hk100_peaks_v2.json',
  './peaks_v2.json',
  './trails_4_v3.json',
  './challenge_routes_v3.json',
  './seasonal_spots.json',
  './distance_posts_clean.json'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(CORE_ASSETS).catch(() => {}))
  );
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', event => {
  const url = event.request.url;
  // 快取地政總署圖磚、Leaflet CDN 與本地 JSON 資料
  if (
    url.includes('geodata.gov.hk') ||
    url.includes('arcgisonline.com') ||
    url.includes('unpkg.com') ||
    url.endsWith('.json') ||
    url.endsWith('.html')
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
