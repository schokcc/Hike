const CACHE_NAME = 'hk-trail-atlas-offline-v59';
const TILE_CACHE = 'hk-tiles-v1';
const TILE_LIMIT = 450;

// 僅預先快取首屏必備輕量資源（約 500 KB），其餘按需載入的資料集（郊遊徑、標高柱、標距柱、日本、連走路網）
// 將於首次使用時由下方 SWR 策略自動寫入離線快取，避免首次開啟搶佔地圖圖磚頻寬
const CORE_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './manifest.json',
  './hk100_peaks_v2_clean.json',
  './trails_core.json',
  './challenge_routes_v4.json',
  './seasonal_spots.json',
  './icon-192.png',
  './apple-touch-icon.png',
  './brand-icon.png'
];

const TILE_HOSTS = [
  'geodata.gov.hk',
  'arcgisonline.com',
  'cyberjapandata.gsi.go.jp',
  'tile.opentopomap.org',
  'tile.openstreetmap.org'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache =>
      Promise.allSettled(CORE_ASSETS.map(url => cache.add(url)))
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys
          .filter(k => k !== CACHE_NAME && k !== TILE_CACHE)
          .map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

let trimTimer = null;
function scheduleTrimTileCache() {
  if (trimTimer) return;
  trimTimer = setTimeout(async () => {
    trimTimer = null;
    try {
      const cache = await caches.open(TILE_CACHE);
      const keys = await cache.keys();
      if (keys.length > TILE_LIMIT) {
        const removeCount = keys.length - TILE_LIMIT;
        for (let i = 0; i < removeCount; i++) {
          await cache.delete(keys[i]);
        }
      }
    } catch (_) {}
  }, 4000);
}

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;

  const url = event.request.url;
  const isTile = TILE_HOSTS.some(h => url.includes(h));
  const isAppShell =
    event.request.mode === 'navigate' ||
    /\.(html|css|js|webmanifest)(\?.*)?$/i.test(url) ||
    url.endsWith('/manifest.json');
  const isStaticAsset =
    /\.(json|png|jpg|jpeg|svg|webp|woff2?)(\?.*)?$/i.test(url) ||
    url.includes('unpkg.com');

  if (isAppShell) {
    // Network-First for HTML/CSS/JS so updates arrive immediately while keeping offline support
    event.respondWith(
      fetch(event.request)
        .then(networkRes => {
          if (networkRes && networkRes.status === 200) {
            const clone = networkRes.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(event.request, clone));
          }
          return networkRes;
        })
        .catch(() => caches.match(event.request).then(res => res || caches.match('./index.html')))
    );
    return;
  }

  if (isTile || isStaticAsset) {
    // Stale-While-Revalidate for tiles and static datasets
    event.respondWith(
      caches.match(event.request).then(cached => {
        const fetchPromise = fetch(event.request)
          .then(networkRes => {
            if (networkRes && (networkRes.status === 200 || networkRes.type === 'opaque')) {
              const clone = networkRes.clone();
              const targetCache = isTile ? TILE_CACHE : CACHE_NAME;
              caches.open(targetCache).then(cache => {
                cache.put(event.request, clone);
                if (isTile) scheduleTrimTileCache();
              });
            }
            return networkRes;
          })
          .catch(() => cached);
        return cached || fetchPromise;
      })
    );
  }
});
