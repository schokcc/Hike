const CACHE_NAME = 'hk-trail-atlas-offline-v6';
const CORE_SHELL = [
  './',
  './index.html',
  './hk100_peaks_v2_clean.json',
  './peaks_v2_clean.json',
  './trails_4_v3.json',
  './challenge_routes_v4.json',
  './seasonal_spots.json',
  './distance_posts_clean.json'
];
const LAZY_ASSETS = [
  './osm_routing_graph.json'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async cache => {
      await cache.addAll(CORE_SHELL).catch(() => {});
      // Pre-warm lazy routing graph in background without blocking install
      LAZY_ASSETS.forEach(url => {
        fetch(url).then(res => {
          if (res && res.status === 200) cache.put(url, res);
        }).catch(() => {});
      });
    })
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

function fetchWithTimeout(request, timeoutMs = 2500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(request, { signal: controller.signal }).finally(() => clearTimeout(timer));
}

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = event.request.url;

  // 1. Static JSON data & CDN libs -> Cache-First (instant offline load, no Lie-Fi hang)
  if (
    url.endsWith('.json') ||
    url.includes('unpkg.com')
  ) {
    event.respondWith(
      caches.match(event.request).then(cached => {
        if (cached) return cached;
        return fetch(event.request).then(networkRes => {
          if (networkRes && networkRes.status === 200) {
            const clone = networkRes.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(event.request, clone));
          }
          return networkRes;
        });
      })
    );
    return;
  }

  // 2. HTML shell -> Stale-While-Revalidate with 2.5s timeout fallback
  if (url.endsWith('.html') || event.request.mode === 'navigate') {
    event.respondWith(
      caches.match(event.request).then(cached => {
        const networkFetch = fetchWithTimeout(event.request, 2500).then(networkRes => {
          if (networkRes && networkRes.status === 200) {
            const clone = networkRes.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(event.request, clone));
          }
          return networkRes;
        }).catch(() => cached);
        return cached || networkFetch;
      })
    );
    return;
  }

  // 3. Map tiles -> Cache-First with silent background refresh
  if (
    url.includes('geodata.gov.hk') ||
    url.includes('arcgisonline.com') ||
    url.includes('opentopomap.org')
  ) {
    event.respondWith(
      caches.match(event.request).then(cached => {
        const fetchPromise = fetchWithTimeout(event.request, 4000).then(networkRes => {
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
