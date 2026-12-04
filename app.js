/* ============================================================================
 * 山遊誌 Trail Journal · v5.1 Core Application
 * ============================================================================ */

/**
 * 0. 通用工具函式（XSS 防護、防抖、非阻塞 Toast、剪貼簿相容、距離計算）
 */
function escapeHtml(str) {
  return String(str == null ? "" : str).replace(/[&<>"']/g, m => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[m]));
}

function escapeXml(str) {
  return String(str == null ? "" : str).replace(/[<>&'"]/g, c => ({
    "<": "&lt;",
    ">": "&gt;",
    "&": "&amp;",
    "'": "&apos;",
    '"': "&quot;"
  }[c]));
}

function debounce(fn, waitMs = 150) {
  let timer = null;
  return function(...args) {
    clearTimeout(timer);
    timer = setTimeout(() => fn.apply(this, args), waitMs);
  };
}

function showToast(message, type = "info", durationMs = 3200) {
  const container = document.getElementById("toast-container");
  if (!container) return;
  const item = document.createElement("div");
  item.className = `toast-item ${type}`;
  item.textContent = message;
  container.appendChild(item);

  while (container.children.length > 3) {
    container.firstElementChild.remove();
  }

  setTimeout(() => {
    item.classList.add("fade-out");
    setTimeout(() => item.remove(), 240);
  }, durationMs);
}

async function copyTextWithFallback(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (_) {}
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.cssText = "position:fixed;left:-9999px;top:0;";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch (_) {
    return false;
  }
}

function getDistanceMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatDuration(hours) {
  const h = Number(hours) || 0;
  if (h < 1) return `${Math.max(5, Math.round(h * 60))} 分鐘`;
  return `${Number(h.toFixed(1))} 小時`;
}

function formatStars(val) {
  const n = Number(val);
  if (!isFinite(n)) return "★ (–)";
  const full = Math.floor(n);
  const half = (n % 1) >= 0.5 ? "½" : "";
  return "★".repeat(full) + half + ` (${n.toFixed(1)})`;
}

function cleanRegionLabel(reg) {
  const r = String(reg || "").split("·")[0].trim();
  return r === "西貢" ? "新界東" : r;
}

function matchRegionStrict(peakRegion, filterRegion) {
  if (!filterRegion || filterRegion === "all") return true;
  return cleanRegionLabel(peakRegion) === filterRegion;
}

function splitSupplyToilet(raw) {
  if (!raw || raw === "沒有資料 / 待補") {
    return { supply: "沒有資料 / 待補", toilet: "沒有資料 / 待補" };
  }
  const s = String(raw);
  let supply = s;
  let toilet = "沒有資料 / 待補";
  const toiletMatch = s.match(/廁所[：:]?\s*([^；;。\n]+)/);
  const supplyMatch = s.match(/補給[：:]?\s*([^；;。\n]+)/);
  if (toiletMatch) toilet = toiletMatch[1].trim();
  if (supplyMatch) {
    supply = supplyMatch[1].trim();
  } else if (toiletMatch) {
    supply = s.replace(/[；;]?\s*廁所[：:]?[^；;。\n]*/g, "").replace(/補給[：:]?/g, "").trim() || "沒有資料 / 待補";
  }
  if (!supply) supply = "沒有資料 / 待補";
  if (!toilet) toilet = "沒有資料 / 待補";
  return { supply, toilet };
}

function renderInfoCard(ico, label, text) {
  const raw = String(text == null ? "" : text).trim();
  const isMissing = !raw || raw === "沒有資料 / 待補" || raw === "沒有資料";
  const display = isMissing ? "暫缺（可點下方「補充資料」自行編輯）" : raw;
  return `
    <div class="info-item-card ${isMissing ? "muted-info" : ""}">
      <span class="info-item-ico" aria-hidden="true">${ico}</span>
      <div class="info-item-content"><strong>${escapeHtml(label)}：</strong>${escapeHtml(display)}</div>
    </div>
  `;
}

function setSheetTrustBadge(kind, label) {
  const el = document.getElementById("sheet-trust-row");
  if (!el) return;
  if (!label) { el.innerHTML = ""; return; }
  el.innerHTML = `<span class="trust-pill ${escapeHtml(kind)}">${escapeHtml(label)}</span>`;
}

/**
 * 1. iOS PWA Standalone 安全區域處理（全螢幕滿版地圖 + 柔和漸層遮罩，杜絕頂部大片灰條）
 */
(function detectPwaStandalone() {
  try {
    const standalone = (window.navigator.standalone === true)
      || (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches)
      || (window.matchMedia && window.matchMedia("(display-mode: fullscreen)").matches);
    if (!standalone) return;

    document.documentElement.classList.add("pwa-standalone");
    if (document.body) document.body.classList.add("pwa-standalone");

    function measureSafeTop() {
      const probe = document.createElement("div");
      probe.style.cssText = "position:fixed;top:0;left:0;width:0;height:env(safe-area-inset-top);visibility:hidden;pointer-events:none;";
      document.body.appendChild(probe);
      let h = probe.getBoundingClientRect().height || 0;
      probe.remove();
      // 僅當 WebView 真正滿版延伸至動態島／瀏海下方（screen.height 與 innerHeight 幾乎相等）且 env() 回傳 0 時才套用備援值；
      // 若系統已自動在上方預留狀態列，則維持 0，絕不重複墊高產生大片灰塊
      if (h < 1 && window.screen) {
        const shortSide = Math.min(window.screen.width, window.screen.height);
        const longSide = Math.max(window.screen.width, window.screen.height);
        const ratio = longSide / Math.max(shortSide, 1);
        const isPortrait = window.innerHeight >= window.innerWidth;
        const expectedFull = isPortrait ? longSide : shortSide;
        const spansFullScreen = Math.abs(expectedFull - window.innerHeight) < 20;
        if (spansFullScreen && isPortrait && ratio > 1.9 && shortSide >= 375) {
          h = (shortSide >= 390) ? 54 : 44;
        }
      }
      return Math.round(h);
    }

    function applyInset() {
      const h = measureSafeTop();
      document.documentElement.style.setProperty("--safe-top", `${h}px`);
      document.documentElement.classList.toggle("has-safe-top", h > 0);
      try {
        if (typeof map !== "undefined" && map && map.invalidateSize) {
          map.invalidateSize({ pan: false });
        }
      } catch (_) {}
    }

    applyInset();
    setTimeout(applyInset, 120);
    window.addEventListener("resize", applyInset, { passive: true });
    window.addEventListener("orientationchange", () => setTimeout(applyInset, 280), { passive: true });
  } catch (_) {}
})();

/**
 * 2. 全域資料、狀態與 IndexedDB 雙重備份防丟失機制
 */
let HK100_DATA = [];
let PEAKS_DATA = [];
let ALL_PEAKS_ELEV = [];
let TRAILS_4_DATA = [];
let CHALLENGE_DATA = [];
let POSTS_DATA = [];
let SEASONAL_DATA = [];
let JAPAN_LAYERS = {};

let hkCoreLoaded = false;
let hkCoreLoadingPromise = null;
let secondaryHkLoaded = false;
let secondaryHkLoadingPromise = null;
let countryTrailsLoaded = false;
let countryTrailsLoadingPromise = null;
let japanLayersLoaded = false;
let japanLayersLoadingPromise = null;

const JP_ALLOWED_CATS = ["hyaku", "nihyaku", "sanbyaku", "shiro", "onsen"];
const HK_REGIONS_ORDER = ["新界中", "新界東", "新界東北", "新界北", "新界西", "離島", "香港島", "九龍"];
const HK_LAYER_CHECKBOX_IDS = [
  "toggle-hk100", "toggle-peaks", "toggle-seasonal",
  "toggle-maclehose", "toggle-wilson", "toggle-lantau", "toggle-hktrail",
  "toggle-ancient", "toggle-country",
  "toggle-ch-ridge", "toggle-ch-scenic", "toggle-ch-rock", "toggle-ch-cliff",
  "toggle-my-gpx",
  "toggle-posts"
];

const CH_THEME_META = {
  ridge:  { label: "經典連走", color: "#dc2626", dash: "8, 7", layerKey: "ch_ridge" },
  scenic: { label: "山野賞景", color: "#0284c7", dash: "8, 7", layerKey: "ch_scenic" },
  rock:   { label: "奇石秘境", color: "#b45309", dash: "7, 6", layerKey: "ch_rock" },
  cliff:  { label: "險脊棧道", color: "#881337", dash: "5, 6", layerKey: "ch_cliff" }
};

function getModeFlagSvg(region) {
  if (region === "hk") {
    // 香港特區區旗（五瓣白洋紫荊）向量 SVG，於 Windows/macOS/iOS 均清晰顯示
    const petal = `<g><path d="M18 18 C15.2 14.4 14.5 9.2 18 6.4 C21.2 8.2 21.4 13.6 18 18 Z" fill="#ffffff"/><circle cx="18" cy="11.2" r="0.85" fill="#de2910"/></g>`;
    return `<svg class="flag-svg" viewBox="0 0 36 36" aria-hidden="true">
      <rect width="36" height="36" rx="18" fill="#de2910"/>
      ${petal}
      <g transform="rotate(72 18 18)">${petal}</g>
      <g transform="rotate(144 18 18)">${petal}</g>
      <g transform="rotate(216 18 18)">${petal}</g>
      <g transform="rotate(288 18 18)">${petal}</g>
      <circle cx="18" cy="18" r="1.4" fill="#de2910"/>
    </svg>`;
  }
  // 日本國旗（日之丸）向量 SVG
  return `<svg class="flag-svg" viewBox="0 0 36 36" aria-hidden="true">
    <rect width="36" height="36" rx="18" fill="#ffffff"/>
    <circle cx="18" cy="18" r="8.5" fill="#bc002d"/>
  </svg>`;
}

function inlineFlagSvg(region) {
  return getModeFlagSvg(region).replace('class="flag-svg"', 'class="inline-flag-svg"');
}

let japanLayerVisibility = (() => {
  try {
    const saved = JSON.parse(localStorage.getItem("jp_layer_vis") || "null");
    if (saved && typeof saved === "object") {
      const clean = {};
      JP_ALLOWED_CATS.forEach(k => { clean[k] = saved[k] !== false; });
      return clean;
    }
  } catch (_) {}
  return { hyaku: true, nihyaku: true, sanbyaku: true, shiro: true, onsen: true };
})();

function saveHkLayerPreferences() {
  try {
    const prefs = {};
    HK_LAYER_CHECKBOX_IDS.forEach(id => {
      const cb = document.getElementById(id);
      if (cb) prefs[id] = !!cb.checked;
    });
    localStorage.setItem("hk_layer_vis", JSON.stringify(prefs));
  } catch (_) {}
}

function restoreHkLayerPreferences() {
  try {
    const saved = JSON.parse(localStorage.getItem("hk_layer_vis") || "null");
    if (saved && typeof saved === "object") {
      HK_LAYER_CHECKBOX_IDS.forEach(id => {
        const cb = document.getElementById(id);
        if (cb && typeof saved[id] === "boolean") cb.checked = saved[id];
      });
    }
    const contourOn = localStorage.getItem("hk_contour_overlay") === "1";
    const contourCb = document.getElementById("toggle-contour-overlay");
    if (contourCb) contourCb.checked = contourOn;
    if (contourOn && appMode === "hk") toggleContourOverlay(true, true);
  } catch (_) {}
}

let appMode = localStorage.getItem("hk_atlas_mode") === "jp" ? "jp" : "hk";
const HK_DEFAULT_VP = { center: [22.3529, 114.1869], zoom: 12 };
const JP_DEFAULT_VP = { center: [35.3606, 138.7274], zoom: 6 };
const JP_MAX_BOUNDS = [[20.0, 121.0], [47.5, 155.0]];

const savedModeViewports = {
  hk: { center: [...HK_DEFAULT_VP.center], zoom: HK_DEFAULT_VP.zoom },
  jp: { center: [...JP_DEFAULT_VP.center], zoom: JP_DEFAULT_VP.zoom }
};

const STORAGE_KEY = "hk_hiking_atlas_v3";
const IDB_NAME = "TrailJournalDB";
const IDB_STORE = "stateBackup";

function defaultAppState() {
  return {
    climbDates: {},
    peakMemos: {},
    completedTrails: [],
    completedChallenges: [],
    wishlist: [],
    gpxLogs: [],
    customOverrides: {},
    savedPlans: []
  };
}

let appState = (() => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = Object.assign(defaultAppState(), JSON.parse(raw));
      if (!Array.isArray(parsed.wishlist)) parsed.wishlist = [];
      return parsed;
    }
  } catch (_) {}
  return defaultAppState();
})();

function isWishlisted(id) {
  return Array.isArray(appState.wishlist) && appState.wishlist.includes(id);
}

function toggleWishlist(id, label = "") {
  if (!id) return;
  if (!Array.isArray(appState.wishlist)) appState.wishlist = [];
  const idx = appState.wishlist.indexOf(id);
  const added = idx === -1;
  if (added) appState.wishlist.unshift(id);
  else appState.wishlist.splice(idx, 1);

  saveState({ skipMap: appMode === "jp" });
  if (activeItem && activeItem.data && activeItem.data.id === id) {
    if (activeItem.type === "peak") openPeakDetail(activeItem.data, activeItem.isHk100);
    else if (activeItem.type === "trail" || activeItem.type === "challenge") openRouteSheet(activeItem.data, activeItem.type);
    else if (activeItem.type === "japan") openJapanPoiSheet(activeItem.data);
  }
  const modal = document.getElementById("roster-modal");
  if (modal && modal.classList.contains("open")) switchRosterTab(currentRosterTab);
  showToast(added ? `⭐ 已加入想去清單${label ? `：${label}` : ""}` : `已從想去清單移除${label ? `：${label}` : ""}`, added ? "success" : "info", 2000);
}

function openIdb() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) return reject();
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = e => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
    };
    req.onsuccess = e => resolve(e.target.result);
    req.onerror = () => reject();
  });
}

async function mirrorStateToIdb(stateObj) {
  try {
    const db = await openIdb();
    const tx = db.transaction(IDB_STORE, "readwrite");
    tx.objectStore(IDB_STORE).put(JSON.stringify(stateObj), STORAGE_KEY);
  } catch (_) {}
}

async function tryRecoverFromIdbIfEmpty() {
  if (localStorage.getItem(STORAGE_KEY)) return;
  try {
    const db = await openIdb();
    await new Promise(resolve => {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get(STORAGE_KEY);
      req.onsuccess = () => {
        if (req.result) {
          try {
            appState = Object.assign(defaultAppState(), JSON.parse(req.result));
            if (!Array.isArray(appState.wishlist)) appState.wishlist = [];
            localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));
          } catch (_) {}
        }
        resolve();
      };
      req.onerror = () => resolve();
    });
  } catch (_) {}
}

function isPeakDone(id) {
  return Array.isArray(appState.climbDates[id]) && appState.climbDates[id].length > 0;
}

function saveState(opts = {}) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));
  } catch (_) {
    showToast("⚠️ 儲存空間已滿，請在「名冊 → 軌跡/備份」刪除舊軌跡或匯出備份。", "error", 5000);
  }
  mirrorStateToIdb(appState);
  updateDashboard();
  if (opts.skipMap) return;
  if (appMode === "jp") {
    renderJapanLayers();
    return;
  }
  if (opts.peaksOnly) {
    renderPeakMarkers();
  } else if (opts.trailsOnly) {
    renderTrailLayers();
    renderChallengeLayer();
  } else {
    renderAllLayers();
  }
}

/**
 * 3. 初始化地圖、獨立 Pane 與專用 Canvas 渲染器（徹底解決香港⇄日本切換後路徑點擊失效）
 */
const bootVp = appMode === "jp" ? JP_DEFAULT_VP : HK_DEFAULT_VP;
const map = L.map("map", {
  center: bootVp.center,
  zoom: bootVp.zoom,
  minZoom: appMode === "jp" ? 5 : 10,
  maxZoom: 18,
  zoomControl: false
});

// 建立專屬圖層 Pane，避免香港路徑與日本點位的 Canvas 互相遮擋命中事件
map.createPane("hkRoutesPane");
map.getPane("hkRoutesPane").style.zIndex = 410;
map.createPane("hkHighlightPane");
map.getPane("hkHighlightPane").style.zIndex = 430;
map.createPane("jpMarkersPane");
map.getPane("jpMarkersPane").style.zIndex = 420;

let trailCanvasRenderer = L.canvas({ pane: "hkRoutesPane", padding: 0.5, tolerance: 14 });
let jpCanvasRenderer = L.canvas({ pane: "jpMarkersPane", padding: 0.5, tolerance: 8 });

const landsdTopoBase = L.tileLayer("https://mapapi.geodata.gov.hk/gs/api/v1.0.0/xyz/basemap/wgs84/{z}/{x}/{y}.png", {
  maxNativeZoom: 17, maxZoom: 18, attribution: "&copy; 香港地政總署"
});
const landsdLabelTC = L.tileLayer("https://mapapi.geodata.gov.hk/gs/api/v1.0.0/xyz/label/hk/tc/wgs84/{z}/{x}/{y}.png", {
  maxNativeZoom: 17, maxZoom: 18
});
const landsdTopoGroup = L.layerGroup([landsdTopoBase, landsdLabelTC]);

const openTopoBase = L.tileLayer("https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png", {
  maxNativeZoom: 16, maxZoom: 18, attribution: "&copy; OpenTopoMap (CC-BY-SA)"
});
const openTopoGroup = L.layerGroup([openTopoBase, landsdLabelTC]);

const landsdImageryBase = L.tileLayer("https://mapapi.geodata.gov.hk/gs/api/v1.0.0/xyz/imagery/wgs84/{z}/{x}/{y}.png", {
  maxNativeZoom: 17, maxZoom: 18, attribution: "&copy; 香港地政總署"
});
const landsdImageryGroup = L.layerGroup([landsdImageryBase, landsdLabelTC]);

const esriBase = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}", {
  maxNativeZoom: 15, maxZoom: 18, attribution: "&copy; Esri"
});
const esriHill = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Elevation/World_Hillshade/MapServer/tile/{z}/{y}/{x}", {
  maxNativeZoom: 15, maxZoom: 18, opacity: 0.48
});
const esriGroup = L.layerGroup([esriBase, esriHill, landsdLabelTC]);

const gsiStd = L.tileLayer("https://cyberjapandata.gsi.go.jp/xyz/std/{z}/{x}/{y}.png", {
  maxNativeZoom: 18, maxZoom: 18, attribution: "&copy; 国土地理院"
});
const gsiPale = L.tileLayer("https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png", {
  maxNativeZoom: 18, maxZoom: 18, attribution: "&copy; 国土地理院"
});
const osmWorld = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxNativeZoom: 19, maxZoom: 19, attribution: "&copy; OpenStreetMap"
});
const gsiGroup = L.layerGroup([gsiStd]);
const gsiPaleGroup = L.layerGroup([gsiPale]);
const osmGroup = L.layerGroup([osmWorld]);
const openTopoWorldGroup = L.layerGroup([openTopoBase]);

const contourHillshadeOverlay = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Elevation/World_Hillshade/MapServer/tile/{z}/{y}/{x}", {
  maxNativeZoom: 15, maxZoom: 18, opacity: 0.34
});

const ALL_BASEMAPS = [landsdTopoGroup, openTopoGroup, landsdImageryGroup, esriGroup, gsiGroup, gsiPaleGroup, osmGroup, openTopoWorldGroup];

function switchBasemap(val, skipSave = false) {
  ALL_BASEMAPS.forEach(g => { if (map.hasLayer(g)) map.removeLayer(g); });
  const mapping = {
    landsd_topo: landsdTopoGroup,
    opentopo_contour: openTopoGroup,
    landsd_imagery: landsdImageryGroup,
    esri: esriGroup,
    gsi_std: gsiGroup,
    gsi_pale: gsiPaleGroup,
    osm: osmGroup,
    opentopo_world: openTopoWorldGroup
  };
  const active = mapping[val] || (appMode === "jp" ? gsiGroup : landsdTopoGroup);
  map.addLayer(active);
  if (active.eachLayer) {
    active.eachLayer(sub => { if (sub && typeof sub.redraw === "function") sub.redraw(); });
  }
  if (!skipSave) {
    try {
      localStorage.setItem(appMode === "jp" ? "jp_basemap" : "hk_basemap", val);
    } catch (_) {}
  }
}

// 啟動即按記憶偏好套用初始底圖
(() => {
  const savedBm = localStorage.getItem(appMode === "jp" ? "jp_basemap" : "hk_basemap");
  switchBasemap(savedBm || (appMode === "jp" ? "gsi_std" : "landsd_topo"), true);
})();

function toggleLayerPanel(forceState) {
  const panel = document.getElementById("layer-panel");
  const btn = document.getElementById("btn-layer-toggle");
  if (!panel) return;
  const open = typeof forceState === "boolean" ? forceState : !panel.classList.contains("open");
  panel.classList.toggle("open", open);
  if (btn) btn.setAttribute("aria-expanded", String(open));
}

function toggleContourOverlay(checked, skipSave = false) {
  if (checked) {
    if (!map.hasLayer(contourHillshadeOverlay)) map.addLayer(contourHillshadeOverlay);
  } else {
    if (map.hasLayer(contourHillshadeOverlay)) map.removeLayer(contourHillshadeOverlay);
  }
  if (!skipSave) {
    try { localStorage.setItem("hk_contour_overlay", checked ? "1" : "0"); } catch (_) {}
  }
}

const layers = {
  hk100: L.markerClusterGroup({
    maxClusterRadius: 32,
    spiderfyOnMaxZoom: true,
    showCoverageOnHover: false,
    iconCreateFunction: c => L.divIcon({
      html: `<div>${c.getChildCount()}</div>`,
      className: "cluster-hk100",
      iconSize: [40, 40]
    })
  }),
  peaks: L.markerClusterGroup({
    maxClusterRadius: 36,
    spiderfyOnMaxZoom: true,
    showCoverageOnHover: false
  }),
  seasonal: L.layerGroup(),
  maclehose: L.layerGroup(),
  wilson: L.layerGroup(),
  lantau: L.layerGroup(),
  hktrail: L.layerGroup(),
  ancient: L.layerGroup(),
  country: L.layerGroup(),
  posts: L.layerGroup(),
  ch_ridge: L.layerGroup(),
  ch_scenic: L.layerGroup(),
  ch_rock: L.layerGroup(),
  ch_cliff: L.layerGroup(),
  planner: L.layerGroup(),
  plannerNodes: L.layerGroup(),
  gpxTrack: L.layerGroup(),
  userLoc: L.layerGroup().addTo(map)
};

function syncLayers(opts = {}) {
  if (appMode === "jp") return;
  const mapPairs = [
    ["toggle-hk100", "hk100"],
    ["toggle-peaks", "peaks"],
    ["toggle-seasonal", "seasonal"],
    ["toggle-maclehose", "maclehose"],
    ["toggle-wilson", "wilson"],
    ["toggle-lantau", "lantau"],
    ["toggle-hktrail", "hktrail"],
    ["toggle-ancient", "ancient"],
    ["toggle-country", "country"],
    ["toggle-ch-ridge", "ch_ridge"],
    ["toggle-ch-scenic", "ch_scenic"],
    ["toggle-ch-rock", "ch_rock"],
    ["toggle-ch-cliff", "ch_cliff"],
    ["toggle-my-gpx", "gpxTrack"],
    ["toggle-posts", "posts"]
  ];
  mapPairs.forEach(([cbId, layerKey]) => {
    const cb = document.getElementById(cbId);
    const layer = layers[layerKey];
    if (!cb || !layer) return;
    if (cb.checked) {
      if (!map.hasLayer(layer)) map.addLayer(layer);
    } else {
      if (map.hasLayer(layer)) map.removeLayer(layer);
    }
  });
  if (!opts.skipSave) saveHkLayerPreferences();

  // 按需延遲載入郊遊徑／標高柱／標距柱，避免首屏浪費頻寬
  const countryCb = document.getElementById("toggle-country");
  if (countryCb && countryCb.checked && !countryTrailsLoaded) {
    ensureCountryTrailsLoaded();
  }
  const peaksCb = document.getElementById("toggle-peaks");
  const postsCb = document.getElementById("toggle-posts");
  if (((peaksCb && peaksCb.checked) || (postsCb && postsCb.checked)) && !secondaryHkLoaded) {
    ensureSecondaryHkDataLoaded();
  }
  renderVisibleGpxTracks();
  renderVisiblePosts();
}

function setAllLayers(on) {
  if (appMode === "jp") {
    JP_ALLOWED_CATS.forEach(lid => {
      const cb = document.getElementById("jp-toggle-" + lid);
      if (cb) cb.checked = !!on;
      toggleJapanLayer(lid, !!on);
    });
    return;
  }
  HK_LAYER_CHECKBOX_IDS.forEach(id => {
    const cb = document.getElementById(id);
    if (cb) cb.checked = !!on;
  });
  syncLayers();
}

function applyHkLayerPreset(preset) {
  const presets = {
    hk100_default: {
      "toggle-hk100": true, "toggle-peaks": false, "toggle-posts": false, "toggle-seasonal": true,
      "toggle-maclehose": true, "toggle-wilson": true, "toggle-lantau": true, "toggle-hktrail": true,
      "toggle-ancient": true, "toggle-country": false,
      "toggle-ch-ridge": true, "toggle-ch-scenic": true, "toggle-ch-rock": false, "toggle-ch-cliff": false
    },
    all_trails: {
      "toggle-hk100": false, "toggle-peaks": false, "toggle-posts": false, "toggle-seasonal": false,
      "toggle-maclehose": true, "toggle-wilson": true, "toggle-lantau": true, "toggle-hktrail": true,
      "toggle-ancient": true, "toggle-country": true,
      "toggle-ch-ridge": true, "toggle-ch-scenic": true, "toggle-ch-rock": true, "toggle-ch-cliff": true
    },
    peaks_only: {
      "toggle-hk100": true, "toggle-peaks": true, "toggle-posts": false, "toggle-seasonal": false,
      "toggle-maclehose": false, "toggle-wilson": false, "toggle-lantau": false, "toggle-hktrail": false,
      "toggle-ancient": false, "toggle-country": false,
      "toggle-ch-ridge": false, "toggle-ch-scenic": false, "toggle-ch-rock": false, "toggle-ch-cliff": false
    }
  };
  const cfg = presets[preset];
  if (!cfg) return;
  Object.entries(cfg).forEach(([id, checked]) => {
    const cb = document.getElementById(id);
    if (cb) cb.checked = checked;
  });
  syncLayers();
  const names = { hk100_default: "🏔️ 百登打卡", all_trails: "🥾 全路線探索", peaks_only: "▲ 純山峰測站" };
  showToast(`已切換圖層預設：${names[preset]}`);
}

function resetModeViewport() {
  const vp = appMode === "jp" ? JP_DEFAULT_VP : HK_DEFAULT_VP;
  savedModeViewports[appMode] = { center: [...vp.center], zoom: vp.zoom };
  map.setView(vp.center, vp.zoom);
}

// 地圖事件：點擊規劃點 + 視口移動更新標距柱／連走交匯點／記憶視角
map.on("click", function(e) {
  const panel = document.getElementById("layer-panel");
  if (panel && panel.classList.contains("open")) {
    toggleLayerPanel(false);
  }
  if (plannerMode && appMode !== "jp") {
    addCustomMapClickPoint(e.latlng);
  }
});

let suppressViewportSave = false;

function isHkViewport(lat, lng) {
  return isFinite(lat) && isFinite(lng) && lat >= 21.8 && lat <= 22.8 && lng >= 113.6 && lng <= 114.7;
}

function isJpViewport(lat, lng) {
  return isFinite(lat) && isFinite(lng) && lat >= 20.0 && lat <= 48.0 && lng >= 121.0 && lng <= 155.0;
}

function saveCurrentModeViewport(mode) {
  if (suppressViewportSave) return;
  try {
    const c = map.getCenter();
    const z = map.getZoom();
    if (mode === "hk" && isHkViewport(c.lat, c.lng)) {
      savedModeViewports.hk = { center: [c.lat, c.lng], zoom: z };
    } else if (mode === "jp" && isJpViewport(c.lat, c.lng)) {
      savedModeViewports.jp = { center: [c.lat, c.lng], zoom: z };
    }
  } catch (_) {}
}

const handleViewportChange = debounce(() => {
  saveCurrentModeViewport(appMode);
  if (appMode === "hk") {
    renderVisiblePosts();
    if (plannerMode) renderPlannerJunctionNodes();
  }
}, 140);

map.on("moveend zoomend", handleViewportChange);

// 點擊外部關閉圖層面板
document.addEventListener("click", function(e) {
  const panel = document.getElementById("layer-panel");
  const btn = document.getElementById("btn-layer-toggle");
  if (!panel || !panel.classList.contains("open")) return;
  if (!panel.contains(e.target) && (!btn || !btn.contains(e.target))) {
    toggleLayerPanel(false);
  }
});

// 全域鍵盤快捷鍵（Esc 關閉，/ 或 Cmd/Ctrl+K 開啟搜山）
document.addEventListener("keydown", function(e) {
  const tag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : "";
  const isTyping = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";

  if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey)) {
    e.preventDefault();
    openQuickSearchModal();
    return;
  }
  if (e.key === "/" && !isTyping) {
    e.preventDefault();
    openQuickSearchModal();
    return;
  }
  if (e.key !== "Escape") return;

  const quickSearch = document.getElementById("quick-search-modal");
  const sosModal = document.getElementById("sos-modal");
  const rosterModal = document.getElementById("roster-modal");
  const mobileFilter = document.getElementById("mobile-filter-modal");
  const layerPanel = document.getElementById("layer-panel");

  if (quickSearch && quickSearch.classList.contains("open")) return closeQuickSearchModal();
  if (sosModal && sosModal.classList.contains("open")) return closeSosModal();
  if (rosterModal && rosterModal.classList.contains("open")) return closeRosterModal();
  if (mobileFilter && mobileFilter.classList.contains("open")) return closeMobileFilterModal();
  if (layerPanel && layerPanel.classList.contains("open")) return toggleLayerPanel(false);
  if (sheetState !== "closed") closeSheet();
});

/**
 * 4. 真實拓撲山徑網格（背景預載 + 預篩交匯點索引 + 連通分量預檢 + 1.15x Weighted A*）
 */
let trailGraphNodes = [];
let trailGraphAdj = [];
let trailGraphComp = null;
let trailGraphHash = null;
let trailJunctionIndices = [];
let routingGraphLoaded = false;
let routingGraphLoadingPromise = null;
const GRAPH_CELL = 0.00025;
const MAX_SNAP_RADIUS_M = 300;

function graphCellKey(lat, lng) {
  return `${Math.floor(lat / GRAPH_CELL)},${Math.floor(lng / GRAPH_CELL)}`;
}

function computeGraphComponents() {
  const n = trailGraphNodes.length;
  trailGraphComp = new Int32Array(n).fill(-1);
  let compId = 0;
  const queue = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    if (trailGraphComp[i] !== -1) continue;
    let head = 0, tail = 0;
    trailGraphComp[i] = compId;
    queue[tail++] = i;
    while (head < tail) {
      const u = queue[head++];
      const edges = trailGraphAdj[u] || [];
      for (let e = 0; e < edges.length; e++) {
        const v = edges[e].to;
        if (trailGraphComp[v] === -1) {
          trailGraphComp[v] = compId;
          queue[tail++] = v;
        }
      }
    }
    compId++;
  }
}

function buildTrailGraphHash() {
  trailGraphHash = new Map();
  trailJunctionIndices = [];
  for (let i = 0; i < trailGraphNodes.length; i++) {
    const n = trailGraphNodes[i];
    const k = graphCellKey(n.lat, n.lng);
    let bucket = trailGraphHash.get(k);
    if (!bucket) {
      bucket = [];
      trailGraphHash.set(k, bucket);
    }
    bucket.push(i);
    if (n.trails.size >= 2 || n.isEndpoint) {
      trailJunctionIndices.push(i);
    }
  }
  computeGraphComponents();
}

async function loadPrecompiledRoutingGraph() {
  try {
    const g = await fetchFirstAvailable(["./osm_routing_graph.json"]);
    if (!g || !Array.isArray(g.nodes) || !Array.isArray(g.adj)) return false;
    trailGraphNodes = g.nodes.map(p => ({
      lat: p[0],
      lng: p[1],
      trails: new Set(),
      isEndpoint: false
    }));
    trailGraphAdj = g.adj.map((edges, idx) => {
      const mapped = (edges || []).map(e => {
        if (e.n) trailGraphNodes[idx].trails.add(e.n);
        return { to: e.t, w: e.w, trailName: e.n || "" };
      });
      if (mapped.length === 1) trailGraphNodes[idx].isEndpoint = true;
      return mapped;
    });
    buildTrailGraphHash();
    return true;
  } catch (_) {
    return false;
  }
}

function buildTrailRoutingGraphFallback() {
  trailGraphNodes = [];
  trailGraphAdj = [];
  const MERGE = 28;
  const allTrails = [
    ...TRAILS_4_DATA.map(t => ({ name: t.trailName || t.section, coords: t.coords || [] })),
    ...CHALLENGE_DATA.map(c => ({ name: c.name, coords: c.coords || [] }))
  ];
  allTrails.forEach(tr => {
    const coords = tr.coords || [];
    let prevIdx = -1;
    for (let i = 0; i < coords.length; i++) {
      const lat = coords[i][0], lng = coords[i][1];
      let nodeIdx = -1;
      for (let j = 0; j < trailGraphNodes.length; j++) {
        if (Math.abs(trailGraphNodes[j].lat - lat) < 0.00035 &&
            Math.abs(trailGraphNodes[j].lng - lng) < 0.00035 &&
            getDistanceMeters(trailGraphNodes[j].lat, trailGraphNodes[j].lng, lat, lng) <= MERGE) {
          nodeIdx = j;
          break;
        }
      }
      if (nodeIdx === -1) {
        nodeIdx = trailGraphNodes.length;
        trailGraphNodes.push({
          lat,
          lng,
          trails: new Set([tr.name]),
          isEndpoint: i === 0 || i === coords.length - 1
        });
        trailGraphAdj.push([]);
      } else {
        trailGraphNodes[nodeIdx].trails.add(tr.name);
      }
      if (prevIdx !== -1 && prevIdx !== nodeIdx) {
        const w = getDistanceMeters(
          trailGraphNodes[prevIdx].lat, trailGraphNodes[prevIdx].lng,
          trailGraphNodes[nodeIdx].lat, trailGraphNodes[nodeIdx].lng
        );
        if (w <= 800) {
          trailGraphAdj[prevIdx].push({ to: nodeIdx, w, trailName: tr.name });
          trailGraphAdj[nodeIdx].push({ to: prevIdx, w, trailName: tr.name });
        }
      }
      prevIdx = nodeIdx;
    }
  });
  buildTrailGraphHash();
}

async function ensureRoutingGraphReady() {
  if (routingGraphLoaded) return true;
  if (routingGraphLoadingPromise) return routingGraphLoadingPromise;
  routingGraphLoadingPromise = (async () => {
    const listEl = document.getElementById("planner-peaks-list");
    if (plannerMode && listEl && !plannedPoints.length) {
      listEl.innerHTML = `<span class="planner-loading-pill">⏳ 正在載入全港山徑路網拓撲...</span>`;
    }
    const ok = await loadPrecompiledRoutingGraph();
    if (!ok) buildTrailRoutingGraphFallback();
    routingGraphLoaded = true;
    if (plannerMode) {
      updatePlannerUI();
      renderPlannerJunctionNodes();
    }
    return true;
  })();
  return routingGraphLoadingPromise;
}

function findNearestGraphNode(lat, lng, maxSearchM = MAX_SNAP_RADIUS_M) {
  if (!trailGraphNodes.length) return { idx: -1, dist: Infinity };
  if (!trailGraphHash) buildTrailGraphHash();
  const maxCell = Math.ceil(maxSearchM / 28) + 1;
  const baseI = Math.floor(lat / GRAPH_CELL);
  const baseJ = Math.floor(lng / GRAPH_CELL);
  let bestIdx = -1, bestDist = Infinity;
  for (let rad = 0; rad <= maxCell; rad++) {
    for (let di = -rad; di <= rad; di++) {
      for (let dj = -rad; dj <= rad; dj++) {
        if (rad > 0 && Math.abs(di) !== rad && Math.abs(dj) !== rad) continue;
        const bucket = trailGraphHash.get(`${baseI + di},${baseJ + dj}`);
        if (!bucket) continue;
        for (let b = 0; b < bucket.length; b++) {
          const i = bucket[b];
          const d = getDistanceMeters(lat, lng, trailGraphNodes[i].lat, trailGraphNodes[i].lng);
          if (d < bestDist) { bestDist = d; bestIdx = i; }
        }
      }
    }
    if (bestIdx >= 0 && bestDist <= maxSearchM) break;
  }
  if (bestDist > maxSearchM) return { idx: -1, dist: bestDist };
  return { idx: bestIdx, dist: bestDist };
}

function findTrailPathBetweenPoints(ptA, ptB) {
  const directM = getDistanceMeters(ptA.lat, ptA.lng, ptB.lat, ptB.lng);
  const start = ptA.nodeIdx !== undefined ? { idx: ptA.nodeIdx, dist: 0 } : findNearestGraphNode(ptA.lat, ptA.lng, MAX_SNAP_RADIUS_M);
  const end = ptB.nodeIdx !== undefined ? { idx: ptB.nodeIdx, dist: 0 } : findNearestGraphNode(ptB.lat, ptB.lng, MAX_SNAP_RADIUS_M);

  if (start.idx < 0 || end.idx < 0) {
    return { coords: [[ptA.lat, ptA.lng], [ptB.lat, ptB.lng]], distM: directM, disconnected: true, reason: "附近 300m 無已知山徑", trailsUsed: [] };
  }
  if (start.idx === end.idx) {
    return { coords: [[ptA.lat, ptA.lng], [ptB.lat, ptB.lng]], distM: Math.max(directM, 20), disconnected: false, trailsUsed: [] };
  }
  if (trailGraphComp && trailGraphComp[start.idx] !== trailGraphComp[end.idx]) {
    return { coords: [[ptA.lat, ptA.lng], [ptB.lat, ptB.lng]], distM: directM, disconnected: true, reason: "兩點山徑互不連通", trailsUsed: [] };
  }

  const n = trailGraphNodes.length;
  const gScore = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const prevTrail = new Array(n).fill("");
  const closed = new Uint8Array(n);
  const goalLat = trailGraphNodes[end.idx].lat;
  const goalLng = trailGraphNodes[end.idx].lng;
  const HEURISTIC_WEIGHT = 1.15;

  gScore[start.idx] = 0;

  const heapF = [HEURISTIC_WEIGHT * getDistanceMeters(trailGraphNodes[start.idx].lat, trailGraphNodes[start.idx].lng, goalLat, goalLng)];
  const heapN = [start.idx];

  function heapPush(f, node) {
    let i = heapN.length;
    heapF.push(f);
    heapN.push(node);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heapF[p] <= f) break;
      heapF[i] = heapF[p];
      heapN[i] = heapN[p];
      i = p;
    }
    heapF[i] = f;
    heapN[i] = node;
  }

  function heapPop() {
    const top = heapN[0];
    const lastF = heapF.pop();
    const lastN = heapN.pop();
    if (heapN.length > 0) {
      let i = 0;
      const half = heapN.length >> 1;
      while (i < half) {
        let child = (i << 1) + 1;
        const right = child + 1;
        if (right < heapN.length && heapF[right] < heapF[child]) child = right;
        if (lastF <= heapF[child]) break;
        heapF[i] = heapF[child];
        heapN[i] = heapN[child];
        i = child;
      }
      heapF[i] = lastF;
      heapN[i] = lastN;
    }
    return top;
  }

  while (heapN.length > 0) {
    const u = heapPop();
    if (closed[u]) continue;
    closed[u] = 1;
    if (u === end.idx) break;

    const curG = gScore[u];
    const edges = trailGraphAdj[u] || [];
    for (let e = 0; e < edges.length; e++) {
      const edge = edges[e];
      const v = edge.to;
      if (closed[v]) continue;
      const tentativeG = curG + edge.w;
      if (tentativeG < gScore[v]) {
        gScore[v] = tentativeG;
        prev[v] = u;
        prevTrail[v] = edge.trailName || "";
        const h = HEURISTIC_WEIGHT * getDistanceMeters(trailGraphNodes[v].lat, trailGraphNodes[v].lng, goalLat, goalLng);
        heapPush(tentativeG + h, v);
      }
    }
  }

  if (gScore[end.idx] === Infinity || gScore[end.idx] <= 0) {
    return { coords: [[ptA.lat, ptA.lng], [ptB.lat, ptB.lng]], distM: directM, disconnected: true, trailsUsed: [] };
  }

  const pathIdx = [];
  const trailsUsed = [];
  for (let cur = end.idx; cur !== -1; cur = prev[cur]) {
    pathIdx.push(cur);
    if (prevTrail[cur] && !trailsUsed.includes(prevTrail[cur])) {
      trailsUsed.unshift(prevTrail[cur]);
    }
    if (pathIdx.length > n) break;
  }
  pathIdx.reverse();

  let coords = pathIdx.map(i => [trailGraphNodes[i].lat, trailGraphNodes[i].lng]);
  if (getDistanceMeters(ptA.lat, ptA.lng, coords[0][0], coords[0][1]) > 25) {
    coords = [[ptA.lat, ptA.lng], ...coords];
  }
  if (getDistanceMeters(ptB.lat, ptB.lng, coords[coords.length - 1][0], coords[coords.length - 1][1]) > 25) {
    coords = [...coords, [ptB.lat, ptB.lng]];
  }
  return {
    coords,
    distM: gScore[end.idx] + start.dist + end.dist,
    disconnected: false,
    trailsUsed
  };
}

/**
 * 5. 分階段高速資料載入（首屏僅下載 ~440 KB 核心圖資，郊遊徑／日本／連走路網均真正按需載入）
 */
async function fetchFirstAvailable(urls) {
  for (const u of urls) {
    try {
      const res = await fetch(u);
      if (res.ok) return await res.json();
    } catch (_) {}
  }
  return [];
}

function hideBootLoadingPill() {
  const pill = document.getElementById("boot-loading-pill");
  if (!pill) return;
  pill.classList.add("hidden");
  setTimeout(() => { if (pill.parentNode) pill.style.display = "none"; }, 260);
}

function applyCustomOverrides() {
  const ov = appState.customOverrides || {};
  TRAILS_4_DATA.forEach(tr => { if (ov[tr.id]) Object.assign(tr, ov[tr.id]); });
  CHALLENGE_DATA.forEach(ch => { if (ov[ch.id]) Object.assign(ch, ov[ch.id]); });
}

async function ensureHkCoreDataLoaded() {
  if (hkCoreLoaded) return true;
  if (hkCoreLoadingPromise) return hkCoreLoadingPromise;
  hkCoreLoadingPromise = (async () => {
    const [hk100, coreTrails, challenge, seasonal] = await Promise.all([
      fetchFirstAvailable(["./hk100_peaks_v2_clean.json"]),
      fetchFirstAvailable(["./trails_core.json", "./trails_4_v3.json"]),
      fetchFirstAvailable(["./challenge_routes_v4.json"]),
      fetchFirstAvailable(["./seasonal_spots.json"])
    ]);
    HK100_DATA = hk100 || [];
    HK100_DATA.forEach(h => { h.region = cleanRegionLabel(h.region); });

    const existingIds = new Set(TRAILS_4_DATA.map(t => t.id));
    (coreTrails || []).forEach(tr => {
      if (!existingIds.has(tr.id)) {
        TRAILS_4_DATA.push(tr);
        existingIds.add(tr.id);
      }
    });
    CHALLENGE_DATA = challenge || [];
    SEASONAL_DATA = seasonal || [];
    ALL_PEAKS_ELEV = PEAKS_DATA.concat(HK100_DATA);
    applyCustomOverrides();
    hkCoreLoaded = true;
    return true;
  })();
  return hkCoreLoadingPromise;
}

async function ensureSecondaryHkDataLoaded() {
  if (secondaryHkLoaded) return true;
  if (secondaryHkLoadingPromise) return secondaryHkLoadingPromise;
  secondaryHkLoadingPromise = (async () => {
    const [peaks, rawPosts] = await Promise.all([
      fetchFirstAvailable(["./peaks_v2_clean.json"]),
      fetchFirstAvailable(["./distance_posts_clean.json"])
    ]);
    PEAKS_DATA = peaks || [];
    PEAKS_DATA.forEach(p => { p.region = cleanRegionLabel(p.region); });
    ALL_PEAKS_ELEV = PEAKS_DATA.concat(HK100_DATA);

    POSTS_DATA = (rawPosts || []).filter(p =>
      !String(p.trailId || "").startsWith("mb_") &&
      !String(p.id || "").startsWith("BW") &&
      !String(p.id || "").startsWith("LX") &&
      !String(p.trailName || "").includes("越野單車")
    );
    secondaryHkLoaded = true;

    if (appMode === "hk") {
      const peaksCb = document.getElementById("toggle-peaks");
      if (peaksCb && peaksCb.checked) renderPeakMarkers();
      const postsCb = document.getElementById("toggle-posts");
      if (postsCb && postsCb.checked) renderVisiblePosts();
    }
    const modal = document.getElementById("roster-modal");
    if (modal && modal.classList.contains("open")) {
      if (currentRosterTab === "trig") renderTrigRoster();
      else if (currentRosterTab === "stats") renderStatsRoster();
    }
    return true;
  })();
  return secondaryHkLoadingPromise;
}

async function ensureCountryTrailsLoaded() {
  if (countryTrailsLoaded) return true;
  if (countryTrailsLoadingPromise) return countryTrailsLoadingPromise;
  countryTrailsLoadingPromise = (async () => {
    const extra = await fetchFirstAvailable(["./trails_country.json"]);
    const existingIds = new Set(TRAILS_4_DATA.map(t => t.id));
    (extra || []).forEach(tr => {
      if (!existingIds.has(tr.id)) {
        TRAILS_4_DATA.push(tr);
        existingIds.add(tr.id);
      }
    });
    applyCustomOverrides();
    countryTrailsLoaded = true;
    if (appMode === "hk") renderTrailLayers();
    const modal = document.getElementById("roster-modal");
    if (modal && modal.classList.contains("open") && currentRosterTab === "trail") {
      renderTrailRoster();
    }
    return true;
  })();
  return countryTrailsLoadingPromise;
}

async function ensureJapanLayersLoaded() {
  if (japanLayersLoaded) return JAPAN_LAYERS;
  if (japanLayersLoadingPromise) return japanLayersLoadingPromise;
  japanLayersLoadingPromise = (async () => {
    const rawJpLayers = await fetchFirstAvailable(["./japan_layers.json"]);
    JAPAN_LAYERS = {};
    JP_ALLOWED_CATS.forEach(lid => {
      if (rawJpLayers && rawJpLayers[lid]) {
        const items = (rawJpLayers[lid].items || []).map(it => {
          if (lid === "shiro" || lid === "onsen") {
            const copy = Object.assign({}, it);
            delete copy.height;
            return copy;
          }
          return it;
        });
        JAPAN_LAYERS[lid] = { label: rawJpLayers[lid].label, items };
      }
    });
    japanLayersLoaded = true;
    updateDashboard();
    return JAPAN_LAYERS;
  })();
  return japanLayersLoadingPromise;
}

async function loadDatabases() {
  await tryRecoverFromIdbIfEmpty();
  restoreHkLayerPreferences();
  renderSavedPlansUI();

  if (appMode === "jp") {
    // 日本首屏僅載入 82 KB 日本圖資，秒速開啟
    await ensureJapanLayersLoaded();
    applyAppMode({ isInitialBoot: true });
    hideBootLoadingPill();
  } else {
    // 香港首屏僅載入 440 KB 核心圖資，首屏繪製立即完成
    await ensureHkCoreDataLoaded();
    applyAppMode({ isInitialBoot: true });
    hideBootLoadingPill();

    // 繪製完成後於背景靜默補齊標高柱與標距柱，完全不阻塞首屏；
    // 1.7 MB 連走路網與 249 KB 郊遊徑則保持純按需載入，不搶佔任何首屏頻寬
    setTimeout(() => {
      ensureSecondaryHkDataLoaded();
    }, 450);
  }
}

/**
 * 6. 正交三軸篩選系統（個人狀態 × 路線條件 × 賞景專區，互不干擾＋即時命中數）
 */
let currentStatusFilter = "all"; // "all" | "wishlist" | "unclimbed" | "completed"
let currentDiffFilter = "all";   // "all" | "easy" | "medium" | "hard"
let currentDistFilter = "all";   // "all" | "short" | "mid" | "long"
let currentTimeFilter = "all";   // "all" | "3h" | "5h" | "5h+"
let currentSeasonFilter = "current"; // "current" | "off" | "all" | "sunrise_sunset" | "sunrise" | "sunset" | "春季" | "夏季" | "秋季" | "冬季"

let lastFilterCounts = { peaks: 0, routes: 0, seasonal: 0 };

function isRouteOnlyFilterActive() {
  return (
    currentDiffFilter !== "all" ||
    currentDistFilter !== "all" ||
    currentTimeFilter !== "all"
  );
}

function isSeasonSpotlightActive() {
  return currentSeasonFilter !== "current" && currentSeasonFilter !== "off";
}

function isAnyFilterActive() {
  return (
    currentStatusFilter !== "all" ||
    isRouteOnlyFilterActive() ||
    currentSeasonFilter !== "current"
  );
}

function syncFilterUiState() {
  document.querySelectorAll(".desktop-filter-bar .filter-chip").forEach(c => {
    c.classList.toggle("active", c.dataset.status === currentStatusFilter);
  });
  document.querySelectorAll("#m-status-chips .m-chip").forEach(c => {
    c.classList.toggle("active", c.dataset.val === currentStatusFilter);
  });
  document.querySelectorAll("#m-diff-chips .m-chip").forEach(c => {
    c.classList.toggle("active", c.dataset.val === currentDiffFilter);
  });
  document.querySelectorAll("#m-dist-chips .m-chip").forEach(c => {
    c.classList.toggle("active", c.dataset.val === currentDistFilter);
  });
  document.querySelectorAll("#m-time-chips .m-chip").forEach(c => {
    c.classList.toggle("active", c.dataset.val === currentTimeFilter);
  });
  document.querySelectorAll("#m-season-chips .m-chip").forEach(c => {
    c.classList.toggle("active", c.dataset.val === currentSeasonFilter);
  });

  const diffSel = document.getElementById("diff-filter");
  const distSel = document.getElementById("dist-filter");
  const timeSel = document.getElementById("time-filter");
  const seasonSel = document.getElementById("season-filter");
  if (diffSel) { diffSel.value = currentDiffFilter; diffSel.classList.toggle("is-filtered", currentDiffFilter !== "all"); }
  if (distSel) { distSel.value = currentDistFilter; distSel.classList.toggle("is-filtered", currentDistFilter !== "all"); }
  if (timeSel) { timeSel.value = currentTimeFilter; timeSel.classList.toggle("is-filtered", currentTimeFilter !== "all"); }
  if (seasonSel) { seasonSel.value = currentSeasonFilter; seasonSel.classList.toggle("is-filtered", currentSeasonFilter !== "current"); }
}

function setStatusFilter(val) {
  currentStatusFilter = val;
  // 啟用個人狀態篩選時若處於賞景專區聚焦，自動切回正常模式以免衝突
  if (val !== "all" && isSeasonSpotlightActive()) {
    currentSeasonFilter = "current";
  }
  syncFilterUiState();
  renderAllLayers();

  if (val === "wishlist" && (lastFilterCounts.peaks + lastFilterCounts.routes) === 0) {
    showToast("⭐ 想去清單目前為空，點選任何山峰或路線詳情即可加入收藏！", "info", 2800);
  }
}

// 兼容舊稱呼
function setDiffFilter(val) {
  if (["all", "wishlist", "unclimbed", "completed"].includes(val)) {
    setStatusFilter(val);
  } else {
    syncFilterControls("diff", val);
  }
}

function syncFilterControls(type, val) {
  if (type === "diff") {
    currentDiffFilter = val;
    if (val !== "all" && isSeasonSpotlightActive()) currentSeasonFilter = "current";
  } else if (type === "dist") {
    currentDistFilter = val;
    if (val !== "all" && isSeasonSpotlightActive()) currentSeasonFilter = "current";
  } else if (type === "time") {
    currentTimeFilter = val;
    if (val !== "all" && isSeasonSpotlightActive()) currentSeasonFilter = "current";
  } else if (type === "season") {
    currentSeasonFilter = val;
    if (isSeasonSpotlightActive()) {
      // 主動選擇特定賞景／日出日落主題時，自動清除狀態與路線篩選並開啟賞景圖層，純粹聚焦熱點
      currentStatusFilter = "all";
      currentDiffFilter = "all";
      currentDistFilter = "all";
      currentTimeFilter = "all";
      const sCb = document.getElementById("toggle-seasonal");
      if (sCb && !sCb.checked) {
        sCb.checked = true;
        syncLayers();
      }
    }
  }
  syncFilterUiState();
  renderAllLayers();
}

function resetAllFilters() {
  currentStatusFilter = "all";
  currentDiffFilter = "all";
  currentDistFilter = "all";
  currentTimeFilter = "all";
  currentSeasonFilter = "current";

  syncFilterUiState();
  renderAllLayers();
  showToast("已重設所有篩選條件");
}

function updateFilterBadge() {
  let activeCount = 0;
  if (currentStatusFilter !== "all") activeCount++;
  if (currentDiffFilter !== "all") activeCount++;
  if (currentDistFilter !== "all") activeCount++;
  if (currentTimeFilter !== "all") activeCount++;
  if (currentSeasonFilter !== "current") activeCount++;

  const resetBtn = document.getElementById("desktop-filter-reset");
  if (resetBtn) resetBtn.classList.toggle("visible", activeCount > 0);

  const pill = document.getElementById("filter-result-pill");
  const mobBadge = document.getElementById("active-filter-count");
  const mobSum = document.getElementById("mobile-filter-summary");

  let summaryText = "";
  if (activeCount > 0) {
    if (isSeasonSpotlightActive()) {
      summaryText = `🌅 ${lastFilterCounts.seasonal} 個熱點`;
    } else if (isRouteOnlyFilterActive()) {
      summaryText = `🥾 ${lastFilterCounts.routes} 條路線`;
    } else if (currentStatusFilter === "wishlist") {
      const totalWish = lastFilterCounts.peaks + lastFilterCounts.routes;
      summaryText = totalWish > 0 ? `⭐ ${totalWish} 項想去` : "⭐ 尚無收藏";
    } else if (currentStatusFilter !== "all") {
      summaryText = `${lastFilterCounts.peaks} 峰 · ${lastFilterCounts.routes} 路線`;
    } else if (currentSeasonFilter === "off") {
      summaryText = "已隱藏賞景";
    }
  }

  if (pill) {
    pill.textContent = summaryText;
    pill.classList.toggle("visible", !!summaryText);
  }
  if (mobBadge) {
    mobBadge.textContent = summaryText || "全部";
  }
  if (mobSum) {
    mobSum.textContent = summaryText ? `目前命中：${summaryText}` : "個人狀態與路線條件可自由疊加";
  }
}

function openMobileFilterModal() { document.getElementById("mobile-filter-modal").classList.add("open"); }
function closeMobileFilterModal() { document.getElementById("mobile-filter-modal").classList.remove("open"); }

function passPeakFilter(pk, isDone) {
  if (isSeasonSpotlightActive()) return false;
  if (isRouteOnlyFilterActive()) return false;
  if (currentStatusFilter === "wishlist") {
    return isWishlisted(pk.id) || (pk.hk100Id && isWishlisted(pk.hk100Id));
  }
  if (currentStatusFilter === "completed" && !isDone) return false;
  if (currentStatusFilter === "unclimbed" && isDone) return false;
  return true;
}

function passRouteFilter(distKm, estHours, diff, isDone, itemId = "") {
  if (isSeasonSpotlightActive()) return false;
  if (currentStatusFilter === "wishlist" && !isWishlisted(itemId)) return false;
  if (currentStatusFilter === "completed" && !isDone) return false;
  if (currentStatusFilter === "unclimbed" && isDone) return false;

  if (currentDiffFilter === "easy" && diff > 2.0) return false;
  if (currentDiffFilter === "medium" && (diff < 2.5 || diff > 3.5)) return false;
  if (currentDiffFilter === "hard" && diff < 4.0) return false;

  if (currentDistFilter === "short" && distKm >= 5) return false;
  if (currentDistFilter === "mid" && (distKm < 5 || distKm > 10)) return false;
  if (currentDistFilter === "long" && distKm <= 10) return false;

  if (currentTimeFilter === "3h" && estHours > 3.0) return false;
  if (currentTimeFilter === "5h" && (estHours <= 3.0 || estHours > 5.0)) return false;
  if (currentTimeFilter === "5h+" && estHours <= 5.0) return false;
  return true;
}

/**
 * 7. 分層渲染（專屬 Pane Canvas 渲染路線 + 懸停預覽 Tooltip + 細粒度局部刷新）
 */
function addInteractivePolyline(coords, styleOpts, targetGroup, onClickFn, hoverLabel = "") {
  if (!Array.isArray(coords) || coords.length < 2) return;
  const line = L.polyline(coords, Object.assign({
    pane: "hkRoutesPane",
    renderer: trailCanvasRenderer,
    interactive: true,
    bubblingMouseEvents: false,
    smoothFactor: 1.4,
    lineCap: "round",
    lineJoin: "round"
  }, styleOpts)).addTo(targetGroup);

  if (hoverLabel) {
    line.bindTooltip(hoverLabel, {
      sticky: true,
      className: "trail-hover-tip",
      direction: "top",
      offset: [0, -8]
    });
  }

  line.on("click", function(e) {
    if (e) L.DomEvent.stop(e);
    if (plannerMode && e && e.latlng) {
      addCustomMapClickPoint(e.latlng);
      return;
    }
    onClickFn(e && e.latlng ? e.latlng : null);
  });
}

function renderPeakMarkers() {
  if (appMode === "jp") return 0;

  layers.hk100.clearLayers();
  const hk100Markers = [];
  HK100_DATA.forEach(pk => {
    const isDone = isPeakDone(pk.id);
    if (!passPeakFilter(pk, isDone)) return;
    const isPlanned = plannedPoints.some(p => p.id === pk.id);
    const isWish = isWishlisted(pk.id);

    const icon = L.divIcon({
      className: "",
      html: `<div class="hk100-marker ${isDone ? "completed" : ""} ${isPlanned ? "planned" : ""} ${isWish ? "wishlisted" : ""}" title="${escapeHtml(pk.name)} (${pk.height}m)${isWish ? " ⭐想去" : ""}">百</div>`,
      iconSize: [32, 32],
      iconAnchor: [16, 16]
    });
    const marker = L.marker([pk.lat, pk.lng], { icon });
    marker.on("click", e => {
      if (e) L.DomEvent.stop(e);
      if (plannerMode) addPointToPlanner({ id: pk.id, name: pk.name, lat: pk.lat, lng: pk.lng, height: pk.height });
      else openPeakDetail(pk, true);
    });
    hk100Markers.push(marker);
  });
  layers.hk100.addLayers(hk100Markers);

  layers.peaks.clearLayers();
  const trigMarkers = [];
  PEAKS_DATA.forEach(peak => {
    const isDone = isPeakDone(peak.id) || (peak.hk100Id && isPeakDone(peak.hk100Id));
    if (!passPeakFilter(peak, isDone)) return;
    const isPlanned = plannedPoints.some(p => p.id === peak.id);
    const isWish = isWishlisted(peak.id) || (peak.hk100Id && isWishlisted(peak.hk100Id));

    const icon = L.divIcon({
      className: "",
      html: `<div class="trig-marker ${isDone ? "completed" : ""} ${isPlanned ? "planned" : ""} ${isWish ? "wishlisted" : ""}" title="${escapeHtml(peak.name)} (${peak.height}m)${isWish ? " ⭐想去" : ""}">▲</div>`,
      iconSize: [26, 26],
      iconAnchor: [13, 13]
    });
    const marker = L.marker([peak.lat, peak.lng], { icon });
    marker.on("click", e => {
      if (e) L.DomEvent.stop(e);
      if (plannerMode) addPointToPlanner({ id: peak.id, name: peak.name, lat: peak.lat, lng: peak.lng, height: peak.height });
      else openPeakDetail(peak, false);
    });
    trigMarkers.push(marker);
  });
  layers.peaks.addLayers(trigMarkers);

  const hk100On = document.getElementById("toggle-hk100")?.checked;
  const trigOn = document.getElementById("toggle-peaks")?.checked;
  lastFilterCounts.peaks = (hk100On ? hk100Markers.length : 0) + (trigOn ? trigMarkers.length : 0);
  return lastFilterCounts.peaks;
}

function renderSeasonalLayer() {
  if (appMode === "jp") return 0;
  layers.seasonal.clearLayers();
  // 關鍵修復：當啟用「⭐ 想去／未完成／已完成」或路線篩選時，自動隱藏無關的當季賞景熱點；關閉賞景時亦不顯示
  if (currentSeasonFilter === "off" || currentStatusFilter !== "all" || isRouteOnlyFilterActive()) {
    lastFilterCounts.seasonal = 0;
    return 0;
  }
  const curMonth = new Date().getMonth() + 1;
  let shown = 0;
  SEASONAL_DATA.forEach(sp => {
    const isSun = sp.spotType === "sunrise_sunset";
    if (currentSeasonFilter === "sunrise_sunset" && !isSun) return;
    if (currentSeasonFilter === "sunrise" && (!isSun || !String(sp.sunType || "").includes("日出"))) return;
    if (currentSeasonFilter === "sunset" && (!isSun || !String(sp.sunType || "").includes("日落"))) return;
    if (currentSeasonFilter === "current") {
      if (!isSun && Array.isArray(sp.months) && !sp.months.includes(curMonth)) return;
    } else if (!["all", "sunrise_sunset", "sunrise", "sunset"].includes(currentSeasonFilter)) {
      if (isSun || sp.season !== currentSeasonFilter) return;
    }

    const emoji = isSun
      ? (String(sp.sunType || "").includes("日落") && !String(sp.sunType || "").includes("日出") ? "🌇" : "🌅")
      : "🌸";
    const icon = L.divIcon({
      className: "",
      html: `<div class="seasonal-marker ${isSun ? "sun" : ""}" title="${escapeHtml(sp.name)}">${emoji}</div>`,
      iconSize: [32, 32],
      iconAnchor: [16, 16]
    });
    const marker = L.marker([sp.lat, sp.lng], { icon });
    marker.on("click", e => {
      if (e) L.DomEvent.stop(e);
      openSeasonalSheet(sp);
    });
    layers.seasonal.addLayer(marker);
    shown++;
  });
  lastFilterCounts.seasonal = shown;
  return shown;
}

function renderTrailLayers() {
  if (appMode === "jp") return 0;
  ["maclehose", "wilson", "lantau", "hktrail", "ancient", "country"].forEach(g => layers[g].clearLayers());
  let visibleCount = 0;
  TRAILS_4_DATA.forEach(tr => {
    if (String(tr.id || "").startsWith("mb_") || String(tr.trailName || "").includes("越野單車")) return;
    const estH = tr.estHours !== undefined ? tr.estHours : Number((tr.distKm / 3.2).toFixed(2));
    const isDone = appState.completedTrails.includes(tr.id);
    if (!passRouteFilter(tr.distKm, estH, tr.diff, isDone, tr.id)) return;

    const group = layers[tr.trailGroup] ? tr.trailGroup : "country";
    const title = tr.section || tr.trailName || "官方山徑";
    const tip = `${title} · ${tr.distKm} km · ${tr.diff}★${isWishlisted(tr.id) ? " ⭐" : ""}`;
    addInteractivePolyline(tr.coords, {
      color: tr.color || (group === "ancient" ? "#9333ea" : "#0d9488"),
      weight: isDone ? 5.5 : (group === "country" ? 3 : 4),
      opacity: isDone ? 0.95 : 0.84
    }, layers[group], clickLatLng => openRouteSheet(tr, "trail", clickLatLng), tip);
    if (map.hasLayer(layers[group])) visibleCount++;
  });
  return visibleCount;
}

function renderChallengeLayer() {
  if (appMode === "jp") return 0;
  ["ch_ridge", "ch_scenic", "ch_rock", "ch_cliff"].forEach(k => {
    if (layers[k]) layers[k].clearLayers();
  });
  let visibleCount = 0;
  CHALLENGE_DATA.forEach(ch => {
    const estH = ch.estHours || Number((ch.distKm / 2.6).toFixed(1));
    const isDone = appState.completedChallenges.includes(ch.id);
    if (!passRouteFilter(ch.distKm, estH, ch.diff, isDone, ch.id)) return;

    let drawCoords = ch.coords;
    if (ch.id === "ch_double_m" && Array.isArray(ch.coords) && ch.coords.length > 20) {
      drawCoords = ch.coords.slice(0, Math.ceil(ch.coords.length / 2));
    }

    const themeKey = CH_THEME_META[ch.theme] ? ch.theme : "ridge";
    const meta = CH_THEME_META[themeKey];
    const targetGroup = layers[meta.layerKey];
    if (!targetGroup) return;

    const tip = `[${meta.label}] ${ch.name} · ${ch.distKm} km · ${ch.diff}★${isWishlisted(ch.id) ? " ⭐" : ""}`;
    addInteractivePolyline(drawCoords, {
      color: isDone ? "#d97706" : meta.color,
      weight: isDone ? 5 : 4,
      opacity: 0.88,
      dashArray: isDone ? null : meta.dash
    }, targetGroup, clickLatLng => openRouteSheet(ch, "challenge", clickLatLng), tip);
    if (map.hasLayer(targetGroup)) visibleCount++;
  });
  return visibleCount;
}

function renderAllLayers() {
  if (appMode === "jp") return;
  renderPeakMarkers();
  renderSeasonalLayer();
  const trCnt = renderTrailLayers();
  const chCnt = renderChallengeLayer();
  lastFilterCounts.routes = trCnt + chCnt;
  updateFilterBadge();
  renderVisiblePosts();
  renderPlannerJunctionNodes();
}

function renderVisiblePosts() {
  layers.posts.clearLayers();
  const el = document.getElementById("toggle-posts");
  if (appMode === "jp" || !el || !el.checked || map.getZoom() < 14) return;
  const bounds = map.getBounds();
  POSTS_DATA.forEach(pt => {
    if (bounds.contains([pt.lat, pt.lng])) {
      const icon = L.divIcon({
        className: "",
        html: `<span class="post-badge">${escapeHtml(pt.id)}</span>`,
        iconSize: [38, 16],
        iconAnchor: [19, 8]
      });
      L.marker([pt.lat, pt.lng], { icon })
        .bindTooltip(`${pt.trailName} · ${pt.id}`)
        .addTo(layers.posts);
    }
  });
}

function renderPlannerJunctionNodes() {
  layers.plannerNodes.clearLayers();
  if (!plannerMode || appMode === "jp" || map.getZoom() < 12 || !trailJunctionIndices.length) return;
  const bounds = map.getBounds();
  const maxRender = map.getZoom() >= 14 ? 600 : 220;
  let rendered = 0;

  for (let k = 0; k < trailJunctionIndices.length; k++) {
    const idx = trailJunctionIndices[k];
    const node = trailGraphNodes[idx];
    if (!bounds.contains([node.lat, node.lng])) continue;

    const nodeId = `junc_${idx}`;
    const isSel = plannedPoints.some(p => p.id === nodeId);
    const label = Array.from(node.trails).slice(0, 2).join("／") + (node.trails.size >= 2 ? " 交匯點" : " 出入口");
    const icon = L.divIcon({
      className: "",
      html: `<div class="junction-node ${isSel ? "selected" : ""}"></div>`,
      iconSize: [14, 14],
      iconAnchor: [7, 7]
    });
    const m = L.marker([node.lat, node.lng], { icon }).bindTooltip(label);
    m.on("click", e => {
      L.DomEvent.stop(e);
      addPointToPlanner({
        id: nodeId,
        nodeIdx: idx,
        name: label,
        lat: node.lat,
        lng: node.lng,
        height: estimatePointElevation(node.lat, node.lng)
      });
    });
    layers.plannerNodes.addLayer(m);
    if (++rendered >= maxRender) break;
  }
}

/**
 * 8. 兩段式抽屜控制 + 智慧地圖偏移居中
 */
const sheetEl = document.getElementById("info-sheet");
let sheetState = "closed";

function centerMapForHalfSheet(lat, lng, minZoom = 13) {
  const targetZoom = Math.max(map.getZoom(), minZoom);
  try {
    const pt = map.project([lat, lng], targetZoom);
    const mapH = map.getSize().y || 600;
    const shifted = L.point(pt.x, pt.y + mapH * 0.2);
    const targetLatLng = map.unproject(shifted, targetZoom);
    map.flyTo(targetLatLng, targetZoom, { duration: 0.4 });
  } catch (_) {
    map.flyTo([lat, lng], targetZoom, { duration: 0.4 });
  }
}

function openSheetHalf() {
  if (!sheetEl) return;
  sheetEl.classList.remove("full");
  sheetEl.classList.add("half");
  sheetState = "half";
  const hint = document.getElementById("sheet-drag-hint");
  if (hint) hint.textContent = "▲ 上拉展開 / 下拉關閉";
}

function openSheetFull() {
  if (!sheetEl) return;
  sheetEl.classList.remove("half");
  sheetEl.classList.add("full");
  sheetState = "full";
  const hint = document.getElementById("sheet-drag-hint");
  if (hint) hint.textContent = "▼ 往下拉收合或按右上角 ✕ 關閉";
}

function toggleSheetHeight() {
  if (sheetState === "half") openSheetFull();
  else openSheetHalf();
}

// 即時跟手拖曳底部抽屜（更接近原生 iOS/Android App 手感）
let touchStartY = 0;
let touchLastY = 0;
let isDraggingSheet = false;
const dragZoneEl = document.getElementById("sheet-drag-zone");

dragZoneEl.addEventListener("touchstart", e => {
  if (!sheetEl || sheetState === "closed") return;
  touchStartY = e.touches[0].clientY;
  touchLastY = touchStartY;
  isDraggingSheet = true;
  sheetEl.classList.add("dragging");
}, { passive: true });

dragZoneEl.addEventListener("touchmove", e => {
  if (!isDraggingSheet || !sheetEl) return;
  touchLastY = e.touches[0].clientY;
  const deltaY = touchLastY - touchStartY;
  // 向上拉僅微幅彈性回饋，向下拉即時跟手滑動
  const clamped = deltaY < 0 ? Math.max(-40, deltaY * 0.35) : deltaY;
  sheetEl.style.transform = `translateY(${clamped}px)`;
}, { passive: true });

dragZoneEl.addEventListener("touchend", () => {
  if (!isDraggingSheet || !sheetEl) return;
  isDraggingSheet = false;
  sheetEl.classList.remove("dragging");
  sheetEl.style.transform = "";
  const deltaY = touchLastY - touchStartY;
  if (deltaY < -35) {
    openSheetFull();
  } else if (deltaY > 45) {
    if (sheetState === "full") openSheetHalf();
    else closeSheet();
  }
});

function switchMobileTab(tab) {
  document.querySelectorAll(".tab-item").forEach(el => el.classList.remove("active"));
  if (tab === "map") {
    document.getElementById("tab-map").classList.add("active");
    closeRosterModal();
    closeSosModal();
    closeQuickSearchModal();
  }
}

/**
 * 9. 拓撲山徑連走規劃器（升級版：搜山加入、步速切換、反轉方向、摺疊迷你條、分段拆解、無不準確爬升）
 */
let plannerMode = false;
let plannerCollapsed = false;
let plannerPaceKmh = Number(localStorage.getItem("hk_planner_pace") || 3.0) || 3.0;
let plannedPoints = [];
let currentPlannedCoords = [];
let plannerSummaryInfo = null;
let customPointSeq = 0;

function ensurePlannerLayersOnMap() {
  if (appMode !== "hk") return;
  if (layers.planner && !map.hasLayer(layers.planner)) map.addLayer(layers.planner);
  if (layers.plannerNodes && !map.hasLayer(layers.plannerNodes)) map.addLayer(layers.plannerNodes);
  if (selectedRouteLayer && !map.hasLayer(selectedRouteLayer)) map.addLayer(selectedRouteLayer);
}

function syncPlannerPaceUI() {
  document.querySelectorAll("#planner-pace-pills .pace-pill").forEach(btn => {
    btn.classList.toggle("active", Number(btn.dataset.pace) === plannerPaceKmh);
  });
}

function setPlannerPace(kmh) {
  plannerPaceKmh = Number(kmh) || 3.0;
  localStorage.setItem("hk_planner_pace", String(plannerPaceKmh));
  syncPlannerPaceUI();
  updatePlannerUI();
}

function togglePlannerCollapse(forceVal) {
  const bar = document.getElementById("planner-bar");
  const btn = document.getElementById("planner-collapse-btn");
  if (!bar) return;
  plannerCollapsed = typeof forceVal === "boolean" ? forceVal : !plannerCollapsed;
  bar.classList.toggle("collapsed", plannerCollapsed);
  if (btn) btn.textContent = plannerCollapsed ? "▴" : "▾";
}

const onPlannerSearchInput = debounce(raw => {
  const dd = document.getElementById("planner-search-dropdown");
  if (!dd) return;
  const kw = (raw || "").trim().toLowerCase();
  if (!kw) {
    dd.classList.remove("open");
    dd.innerHTML = "";
    return;
  }
  const hits = [];
  HK100_DATA.forEach(pk => {
    if ((pk.name || "").toLowerCase().includes(kw)) {
      hits.push({ id: pk.id, name: pk.name, lat: pk.lat, lng: pk.lng, height: pk.height, sub: `百登 · ${pk.height}m` });
    }
  });
  PEAKS_DATA.forEach(pk => {
    if (pk.hk100Id) return;
    if (`${pk.name || ""} ${pk.enName || ""}`.toLowerCase().includes(kw)) {
      hits.push({ id: pk.id, name: pk.name, lat: pk.lat, lng: pk.lng, height: pk.height, sub: `標高柱 · ${pk.height}m` });
    }
  });
  if (!hits.length) {
    dd.innerHTML = `<div style="padding:8px 10px; font-size:11.5px; color:#94a3b8;">找不到符合「${escapeHtml(raw)}」的山峰</div>`;
    dd.classList.add("open");
    return;
  }
  window._plannerSearchHits = hits.slice(0, 10);
  dd.innerHTML = window._plannerSearchHits.map((h, i) => `
    <button type="button" class="planner-search-opt" onclick="pickPlannerSearchHit(${i})">
      <strong>${escapeHtml(h.name)}</strong>
      <span style="font-size:10.5px; color:#93c5fd;">${escapeHtml(h.sub)}</span>
    </button>
  `).join("");
  dd.classList.add("open");
}, 120);

function pickPlannerSearchHit(idx) {
  const hit = (window._plannerSearchHits || [])[idx];
  const inp = document.getElementById("planner-search-input");
  const dd = document.getElementById("planner-search-dropdown");
  if (dd) { dd.classList.remove("open"); dd.innerHTML = ""; }
  if (inp) inp.value = "";
  if (!hit) return;
  addPointToPlanner({ id: hit.id, name: hit.name, lat: hit.lat, lng: hit.lng, height: hit.height });
  map.panTo([hit.lat, hit.lng], { animate: true, duration: 0.3 });
  showToast(`＋ 已加入節點：${hit.name}`, "success", 1800);
}

function fitPlannerRouteBounds() {
  const coords = (currentPlannedCoords && currentPlannedCoords.length >= 2)
    ? currentPlannedCoords
    : plannedPoints.map(p => [p.lat, p.lng]);
  if (!coords.length) {
    showToast("請先加入連走節點再檢視全覽", "info", 1800);
    return;
  }
  if (coords.length === 1) {
    map.flyTo(coords[0], 14, { duration: 0.4 });
    return;
  }
  map.fitBounds(L.latLngBounds(coords), { padding: [54, 54], maxZoom: 16 });
}

function togglePlannerMode() {
  if (appMode === "jp") {
    showToast("日本模式為純景點與名山紀錄，請先切換回香港模式使用連走規劃。", "warn");
    return;
  }
  plannerMode = !plannerMode;
  document.getElementById("planner-bar").classList.toggle("open", plannerMode);
  const deskBtn = document.getElementById("planner-toggle-btn-desk");
  if (deskBtn) deskBtn.classList.toggle("btn-active-mode", plannerMode);
  const mobTab = document.getElementById("tab-planner");
  if (mobTab) mobTab.classList.toggle("active", plannerMode);

  if (plannerMode) {
    togglePlannerCollapse(false);
    syncPlannerPaceUI();
    ensurePlannerLayersOnMap();
    ensureSecondaryHkDataLoaded();
    ensureRoutingGraphReady();
    updatePlannerUI();
    renderPlannerJunctionNodes();
  } else {
    layers.plannerNodes.clearLayers();
    const dd = document.getElementById("planner-search-dropdown");
    if (dd) dd.classList.remove("open");
  }
  renderSavedPlansUI();
  renderPeakMarkers();
}

function resolveSmartCustomPointName(lat, lng) {
  let nearestPeak = null, bestD = 180;
  for (let i = 0; i < ALL_PEAKS_ELEV.length; i++) {
    const pk = ALL_PEAKS_ELEV[i];
    if (!pk || pk.lat == null) continue;
    const d = getDistanceMeters(lat, lng, pk.lat, pk.lng);
    if (d < bestD) { bestD = d; nearestPeak = pk; }
  }
  if (nearestPeak) return `${nearestPeak.name}附近`;

  const snapped = findNearestGraphNode(lat, lng, 120);
  if (snapped.idx >= 0) {
    const node = trailGraphNodes[snapped.idx];
    const tName = node && node.trails.size ? Array.from(node.trails)[0] : "";
    if (tName) return `${tName}中途點`;
  }
  customPointSeq++;
  return `自訂點 ${customPointSeq}`;
}

function addCustomMapClickPoint(latlng) {
  if (!latlng) return;
  const pt = {
    id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: resolveSmartCustomPointName(latlng.lat, latlng.lng),
    lat: latlng.lat,
    lng: latlng.lng,
    height: estimatePointElevation(latlng.lat, latlng.lng),
    isCustomFreePoint: true
  };
  plannedPoints.push(pt);
  updatePlannerUI();
  renderPeakMarkers();
  renderPlannerJunctionNodes();
}

function addPointToPlanner(pt) {
  if (plannedPoints.length && plannedPoints[plannedPoints.length - 1].id === pt.id) return;
  plannedPoints.push(pt);
  updatePlannerUI();
  renderPeakMarkers();
  renderPlannerJunctionNodes();
}

function removePlannerPointAt(index) {
  if (index < 0 || index >= plannedPoints.length) return;
  plannedPoints.splice(index, 1);
  updatePlannerUI();
  renderPeakMarkers();
  renderPlannerJunctionNodes();
}

function undoPlannerPoint() {
  if (!plannedPoints.length) return;
  plannedPoints.pop();
  updatePlannerUI();
  renderPeakMarkers();
  renderPlannerJunctionNodes();
}

function reversePlannerPoints() {
  if (plannedPoints.length < 2) {
    return showToast("請先選擇至少 2 個節點再反轉方向！", "warn");
  }
  plannedPoints.reverse();
  updatePlannerUI();
  renderPeakMarkers();
  showToast("⇄ 已反轉路線起終點方向", "success", 2000);
}

function mirrorPlannerOutAndBack() {
  if (plannedPoints.length < 2) {
    return showToast("請先選擇至少 2 個節點，再按「折返」生成原路往返路線！", "warn");
  }
  const returnLeg = plannedPoints.slice(0, -1).reverse().map(p => Object.assign({}, p));
  plannedPoints.push(...returnLeg);
  updatePlannerUI();
  renderPeakMarkers();
  showToast("🔄 已生成原路折返行程", "success");
}

function clearPlanner() {
  plannedPoints = [];
  currentPlannedCoords = [];
  plannerSummaryInfo = null;
  customPointSeq = 0;
  layers.planner.clearLayers();
  updatePlannerUI();
  renderPeakMarkers();
  renderPlannerJunctionNodes();
}

function saveCurrentPlan() {
  if (plannedPoints.length < 2 || !plannerSummaryInfo) {
    return showToast("請先在地圖上點選至少 2 個節點建立連走路線！", "warn");
  }
  const defaultName = `${plannedPoints[0].name} ➔ ${plannedPoints[plannedPoints.length - 1].name}`;
  const customName = prompt("請輸入此自訂連走路線名稱（最多保存 5 條）：", defaultName);
  if (customName === null) return;
  const finalName = customName.trim() || defaultName;

  if (appState.savedPlans.length >= 5) {
    if (!confirm("目前已保存 5 條自訂連走，是否覆蓋最舊的一條紀錄？")) return;
    appState.savedPlans.pop();
  }

  appState.savedPlans.unshift({
    id: Date.now(),
    name: finalName,
    points: JSON.parse(JSON.stringify(plannedPoints)),
    distKm: Number(plannerSummaryInfo.estDistKm.toFixed(1)),
    estHours: Number(plannerSummaryInfo.estHours.toFixed(1))
  });
  saveState({ skipMap: true });
  renderSavedPlansUI();
  showToast(`✅ 已保存自訂連走：「${finalName}」`, "success");
}

function loadSavedPlan(planId) {
  const plan = (appState.savedPlans || []).find(p => p.id === planId);
  if (!plan || !Array.isArray(plan.points)) return;
  if (!plannerMode) togglePlannerMode();
  plannedPoints = JSON.parse(JSON.stringify(plan.points));
  updatePlannerUI();
  renderPeakMarkers();
  renderPlannerJunctionNodes();
  if (currentPlannedCoords.length >= 2) {
    map.fitBounds(L.latLngBounds(currentPlannedCoords), { padding: [50, 50] });
  }
  showToast(`已載入連走：「${plan.name}」`, "success");
}

function deleteSavedPlan(planId) {
  appState.savedPlans = (appState.savedPlans || []).filter(p => p.id !== planId);
  saveState({ skipMap: true });
  renderSavedPlansUI();
  showToast("已刪除保存的連走路線");
}

function renderSavedPlansUI() {
  const box = document.getElementById("saved-plans-container");
  const listEl = document.getElementById("saved-plans-list");
  if (!box || !listEl) return;
  const plans = appState.savedPlans || [];
  if (!plans.length) {
    box.style.display = "none";
    listEl.innerHTML = "";
    return;
  }
  box.style.display = "block";
  listEl.innerHTML = plans.map(pl => `
    <div class="saved-plan-row">
      <div style="min-width:0; flex:1; cursor:pointer;" onclick="loadSavedPlan(${Number(pl.id)})">
        <div style="font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">📍 ${escapeHtml(pl.name)}</div>
        <div style="font-size:10px; color:#94a3b8;">${Number(pl.distKm || 0)} km · 約 ${formatDuration(pl.estHours)}</div>
      </div>
      <button type="button" onclick="loadSavedPlan(${Number(pl.id)})" style="background:#0284c7; color:#fff; border:none; padding:4px 8px; border-radius:6px; font-size:10.5px; font-weight:700; cursor:pointer;">載入</button>
      <button type="button" onclick="deleteSavedPlan(${Number(pl.id)})" style="background:rgba(239,68,68,0.28); color:#fecaca; border:none; padding:4px 7px; border-radius:6px; font-size:10.5px; font-weight:700; cursor:pointer;" aria-label="刪除此保存路線">✕</button>
    </div>
  `).join("");
}

function findNearestTrailEndpointFacility(lat, lng) {
  let best = null, bestD = 450;
  TRAILS_4_DATA.forEach(tr => {
    if (!Array.isArray(tr.coords) || tr.coords.length < 2) return;
    if (!tr.transport || tr.transport === "沒有資料 / 待補") return;
    const pStart = tr.coords[0];
    const pEnd = tr.coords[tr.coords.length - 1];
    const minD = Math.min(
      getDistanceMeters(lat, lng, pStart[0], pStart[1]),
      getDistanceMeters(lat, lng, pEnd[0], pEnd[1])
    );
    if (minD < bestD) {
      bestD = minD;
      best = {
        trailName: tr.section || tr.trailName,
        transport: tr.transport,
        supplyToilet: tr.supplyToilet
      };
    }
  });
  return best;
}

function updatePlannerUI() {
  ensurePlannerLayersOnMap();
  const listEl = document.getElementById("planner-peaks-list");
  const miniEl = document.getElementById("planner-mini-summary");
  layers.planner.clearLayers();
  currentPlannedCoords = [];

  if (!plannedPoints.length) {
    listEl.textContent = "請點擊地圖上的山峰、藍色路口，或在上方搜尋加入 2 個以上節點...";
    document.getElementById("plan-dist").textContent = "0.0 km";
    document.getElementById("plan-count").textContent = "0 個";
    document.getElementById("plan-time").textContent = "0 分鐘";
    if (miniEl) miniEl.textContent = "0 點 · 0.0 km";
    plannerSummaryInfo = null;
    return;
  }

  plannedPoints.forEach((pt, idx) => {
    if (pt.isCustomFreePoint) {
      const icon = L.divIcon({
        className: "",
        html: `<div class="custom-pin-node">${idx + 1}</div>`,
        iconSize: [20, 20],
        iconAnchor: [10, 10]
      });
      L.marker([pt.lat, pt.lng], { icon }).bindTooltip(pt.name).addTo(layers.planner);
    }
  });

  listEl.innerHTML = plannedPoints.map((p, i) =>
    `<button type="button" class="planner-pt-chip" onclick="removePlannerPointAt(${i})" title="點擊移除此途經點">${i + 1}. ${escapeHtml(p.name)} ×</button>`
  ).join(" ➔ ");

  let totalTrailMeters = 0;
  let hasDisconnected = false;
  const usedTrailNames = [];
  const legs = [];

  for (let i = 1; i < plannedPoints.length; i++) {
    const seg = findTrailPathBetweenPoints(plannedPoints[i - 1], plannedPoints[i]);
    totalTrailMeters += seg.distM;
    seg.trailsUsed.forEach(tn => { if (!usedTrailNames.includes(tn)) usedTrailNames.push(tn); });

    legs.push({
      from: plannedPoints[i - 1].name,
      to: plannedPoints[i].name,
      distKm: seg.distM / 1000,
      trailsUsed: seg.trailsUsed,
      disconnected: seg.disconnected
    });

    currentPlannedCoords.push(...seg.coords);
    if (seg.disconnected) {
      hasDisconnected = true;
      L.polyline(seg.coords, { pane: "hkHighlightPane", color: "#f59e0b", weight: 4, dashArray: "6, 8", opacity: 0.92 }).addTo(layers.planner);
    } else {
      L.polyline(seg.coords, { pane: "hkHighlightPane", color: "#ffffff", weight: 9, opacity: 0.9 }).addTo(layers.planner);
      L.polyline(seg.coords, { pane: "hkHighlightPane", color: "#0284c7", weight: 5, opacity: 1 }).addTo(layers.planner);
    }
  }

  if (usedTrailNames.length) {
    listEl.innerHTML += `<div style="color:#7dd3fc;font-size:11px;margin-top:4px;">🥾 途經山徑：${escapeHtml(usedTrailNames.join(" → "))}</div>`;
  }
  if (hasDisconnected) {
    listEl.innerHTML += `<div style="color:#fbbf24;font-size:11px;margin-top:3px;">⚠️ 黃色虛線為自訂非官方連接段</div>`;
  }

  const estDistKm = totalTrailMeters / 1000;
  const estHours = estDistKm / Math.max(1.5, plannerPaceKmh);

  document.getElementById("plan-dist").textContent = `${estDistKm.toFixed(1)} km`;
  document.getElementById("plan-count").textContent = `${plannedPoints.length} 個`;
  document.getElementById("plan-time").textContent = formatDuration(estHours);
  if (miniEl) miniEl.textContent = `${plannedPoints.length} 點 · ${estDistKm.toFixed(1)} km · ${formatDuration(estHours)}`;

  plannerSummaryInfo = {
    estDistKm,
    estHours,
    usedTrailNames,
    hasDisconnected,
    legs
  };
}

async function copyPlannerSummary() {
  if (plannedPoints.length < 2 || !plannerSummaryInfo) return;
  const { estDistKm, estHours, legs } = plannerSummaryInfo;
  const lines = [
    `🧭 【自訂山徑連走】${plannedPoints[0].name} ➔ ${plannedPoints[plannedPoints.length - 1].name}`,
    `📏 總距離：${estDistKm.toFixed(1)} km ｜ 預計需時：${formatDuration(estHours)}（步速 ${plannerPaceKmh} km/h）`,
    `📍 分段行程：`
  ];
  legs.forEach((leg, i) => {
    const trailTxt = leg.disconnected ? "非官方連接段" : (leg.trailsUsed.slice(0, 2).join("／") || "山徑");
    lines.push(`  ${i + 1}. ${leg.from} ➔ ${leg.to}（${leg.distKm.toFixed(1)} km · ${trailTxt}）`);
  });
  const ok = await copyTextWithFallback(lines.join("\n"));
  if (ok) showToast("📋 已複製連走行程分段摘要！", "success");
}

function showPlannerDetail() {
  if (plannedPoints.length < 2 || !plannerSummaryInfo) {
    return showToast("請至少選擇 2 個節點以生成連走指引！", "warn");
  }
  const startPk = plannedPoints[0];
  const endPk = plannedPoints[plannedPoints.length - 1];
  const { estDistKm, estHours, usedTrailNames, hasDisconnected, legs } = plannerSummaryInfo;

  activeItem = null;
  document.getElementById("route-nearest-post-banner").style.display = "none";
  document.getElementById("custom-facility-editor").style.display = "none";
  document.getElementById("sheet-gpx-btn").style.display = "none";
  document.getElementById("personal-log-box").style.display = "none";

  document.getElementById("sheet-title").textContent = `${startPk.name} ➔ ${endPk.name}`;
  const badgeEl = document.getElementById("sheet-badge");
  badgeEl.textContent = `自訂連走 · ${plannedPoints.length} 點`;
  badgeEl.className = "peak-badge hk100";
  document.getElementById("sheet-subtitle").textContent = plannedPoints.map(p => p.name).join(" → ");
  setSheetTrustBadge(hasDisconnected ? "caution" : "community", hasDisconnected ? "⚠️ 含非官方連接段 · 請核對實地路況" : "✓ 依拓撲山徑路網自動連接");

  const grid = document.getElementById("meta-grid-container");
  grid.className = "meta-grid cols-3";
  document.getElementById("meta-box-1").style.display = "block";
  document.getElementById("meta-box-2").style.display = "block";
  document.getElementById("meta-box-3").style.display = "block";
  document.getElementById("meta-box-4").style.display = "none";

  document.getElementById("meta-1-label").textContent = "總距離";
  document.getElementById("meta-1-val").textContent = `${estDistKm.toFixed(1)} km`;
  document.getElementById("meta-2-label").textContent = "途經節點";
  document.getElementById("meta-2-val").textContent = `${plannedPoints.length} 個`;
  document.getElementById("meta-3-label").textContent = `預計需時 (${plannerPaceKmh}km/h)`;
  document.getElementById("meta-3-val").textContent = formatDuration(estHours);

  document.getElementById("sheet-terrains").innerHTML = (usedTrailNames.length ? usedTrailNames : ["自訂山徑連走"])
    .map(t => `<span class="t-tag">🥾 ${escapeHtml(t)}</span>`).join("");

  const startFac = findNearestTrailEndpointFacility(startPk.lat, startPk.lng);
  const endFac = findNearestTrailEndpointFacility(endPk.lat, endPk.lng);
  const nearbyPeaks = HK100_DATA.filter(pk =>
    currentPlannedCoords.some(([la, ln]) =>
      Math.abs(la - pk.lat) < 0.0035 && Math.abs(ln - pk.lng) < 0.0035 &&
      getDistanceMeters(la, ln, pk.lat, pk.lng) <= 300
    )
  ).map(pk => `${pk.name}(${pk.height}m)`);

  const startTransTxt = (startFac && startFac.transport) ? `${startFac.transport}（鄰近：${startFac.trailName}）` : "沒有資料 / 待補";
  const endTransTxt = (endFac && endFac.transport) ? `${endFac.transport}（鄰近：${endFac.trailName}）` : "沒有資料 / 待補";
  const a = splitSupplyToilet(startFac?.supplyToilet);
  const b = splitSupplyToilet(endFac?.supplyToilet);
  const supplies = [a.supply, b.supply].filter(x => x && x !== "沒有資料 / 待補");
  const toilets = [a.toilet, b.toilet].filter(x => x && x !== "沒有資料 / 待補");

  const legsHtml = (legs || []).map((leg, i) => `
    <div class="planner-leg-row ${leg.disconnected ? "offtrail" : ""}">
      <div style="min-width:0; flex:1;">
        <div style="font-weight:800; color:var(--pine-950);">${i + 1}. ${escapeHtml(leg.from)} ➔ ${escapeHtml(leg.to)}</div>
        <div style="font-size:11px; color:var(--text-sub); margin-top:1px;">${leg.disconnected ? "⚠️ 非官方直線連接段" : `🥾 ${escapeHtml(leg.trailsUsed.slice(0, 2).join("／") || "山徑連接")}`}</div>
      </div>
      <strong style="color:#0369a1; white-space:nowrap;">${leg.distKm.toFixed(1)} km</strong>
    </div>
  `).join("");

  document.getElementById("sheet-body").innerHTML = `
    <div style="font-size:12px; font-weight:800; color:var(--pine-950); margin:4px 0 5px;">📍 分段距離拆解</div>
    <div class="planner-leg-list">${legsHtml}</div>
    <div class="info-card-list">
      ${renderInfoCard("🏔️", "途經百登山峰", nearbyPeaks.length ? nearbyPeaks.join("、") : "沿途無百登主峰")}
      ${renderInfoCard("🚌", `起點交通（${startPk.name}）`, startTransTxt)}
      ${renderInfoCard("🏁", `終點交通（${endPk.name}）`, endTransTxt)}
      ${renderInfoCard("💧", "補給", supplies.length ? [...new Set(supplies)].join("；") : "沒有資料 / 待補")}
      ${renderInfoCard("🚻", "廁所", toilets.length ? [...new Set(toilets)].join("；") : "沒有資料 / 待補")}
    </div>
    ${hasDisconnected ? `<div class="warning-box">⚠️ 路線包含自訂非官方連接段（黃色虛線），出發前請確認地形與路徑狀況。</div>` : ""}
    <div class="sheet-quick-links">
      <a class="quick-link-pill" href="https://maps.google.com/?q=${startPk.lat},${startPk.lng}" target="_blank" rel="noopener noreferrer">🗺️ Google Maps 導航起點</a>
      <button type="button" class="quick-link-pill" onclick="copyPlannerSummary()">📋 複製分段計畫</button>
    </div>
  `;

  const btn = document.getElementById("sheet-check-btn");
  btn.className = "btn-check";
  btn.textContent = "📥 匯出此連走路線為 GPX 檔案";
  btn.onclick = exportPlannerGPX;

  openSheetHalf();
}

function sanitizeGpxFilename(rawName) {
  const clean = String(rawName || "Route")
    .replace(/[\/:*?"<>|\s]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "");
  const ymd = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  return `HKTrail_${clean}_${ymd}.gpx`;
}

function buildEnrichedGpxString(routeName, pts, realEles = null, extraWpts = []) {
  const wptList = [...extraWpts];
  const seenWptNames = new Set(wptList.map(w => w.name));

  const sampleStep = Math.max(1, Math.floor(pts.length / 250));
  const sampledPts = pts.filter((_, i) => i % sampleStep === 0 || i === pts.length - 1);

  HK100_DATA.forEach(pk => {
    if (seenWptNames.has(pk.name)) return;
    if (sampledPts.some(([la, ln]) => Math.abs(la - pk.lat) < 0.0008 && Math.abs(ln - pk.lng) < 0.0008 && getDistanceMeters(la, ln, pk.lat, pk.lng) <= 65)) {
      seenWptNames.add(pk.name);
      wptList.push({ lat: pk.lat, lng: pk.lng, ele: pk.height || 0, name: `${pk.name} (${pk.height}m)`, sym: "Summit" });
    }
  });

  PEAKS_DATA.forEach(pk => {
    if (seenWptNames.has(pk.name)) return;
    if (sampledPts.some(([la, ln]) => Math.abs(la - pk.lat) < 0.0007 && Math.abs(ln - pk.lng) < 0.0007 && getDistanceMeters(la, ln, pk.lat, pk.lng) <= 55)) {
      seenWptNames.add(pk.name);
      wptList.push({ lat: pk.lat, lng: pk.lng, ele: pk.height || 0, name: `${pk.name} 標高柱`, sym: "Summit" });
    }
  });

  POSTS_DATA.forEach(pt => {
    const label = `標距柱 ${pt.id}`;
    if (seenWptNames.has(label)) return;
    if (sampledPts.some(([la, ln]) => Math.abs(la - pt.lat) < 0.0006 && Math.abs(ln - pt.lng) < 0.0006 && getDistanceMeters(la, ln, pt.lat, pt.lng) <= 45)) {
      seenWptNames.add(label);
      wptList.push({ lat: pt.lat, lng: pt.lng, ele: estimatePointElevation(pt.lat, pt.lng), name: label, sym: "Waypoint" });
    }
  });

  const wptsXml = wptList.map(w =>
    `<wpt lat="${w.lat.toFixed(6)}" lon="${w.lng.toFixed(6)}"><ele>${Math.round(w.ele || 0)}</ele><name>${escapeXml(w.name)}</name><sym>${escapeXml(w.sym || "Waypoint")}</sym></wpt>`
  ).join("");

  const baseTimeMs = Date.now();
  const trkptsXml = pts.map(([lat, lng], idx) => {
    let ele = 0;
    if (Array.isArray(realEles) && realEles.length === pts.length) {
      ele = Math.round(Number(realEles[idx]) || 0);
    } else if (Array.isArray(realEles) && realEles.length >= 2) {
      const t = (idx / Math.max(1, pts.length - 1)) * (realEles.length - 1);
      const j = Math.floor(t), f = t - j;
      const e0 = Number(realEles[j]) || 0;
      const e1 = Number(realEles[Math.min(j + 1, realEles.length - 1)]) || 0;
      ele = Math.round(e0 * (1 - f) + e1 * f);
    } else {
      ele = estimatePointElevation(lat, lng);
    }
    const isoTime = new Date(baseTimeMs + idx * 15000).toISOString();
    return `<trkpt lat="${lat.toFixed(6)}" lon="${lng.toFixed(6)}"><ele>${ele}</ele><time>${isoTime}</time></trkpt>`;
  }).join("");

  return `<?xml version="1.0" encoding="UTF-8"?>` +
    `<gpx version="1.1" creator="TrailJournal" xmlns="http://www.topografix.com/GPX/1/1">` +
    `<metadata><name>${escapeXml(routeName)}</name><time>${new Date().toISOString()}</time></metadata>` +
    `${wptsXml}<trk><name>${escapeXml(routeName)}</name><trkseg>${trkptsXml}</trkseg></trk></gpx>`;
}

function downloadBlob(content, mimeType, filename) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportCurrentRouteGPX() {
  if (!activeItem || !activeItem.data) {
    return showToast("此項目暫無完整軌跡座標可匯出。", "warn");
  }
  const rt = activeItem.data;
  const pts = Array.isArray(rt.coords) && rt.coords.length >= 2
    ? rt.coords
    : (Array.isArray(rt.latlngs) && rt.latlngs.length >= 2 ? rt.latlngs : null);
  if (!pts) {
    return showToast("此項目暫無完整軌跡座標可匯出。", "warn");
  }
  const routeTitle = rt.displayName || rt.section || rt.name || "香港山徑路線";
  const startPt = pts[0];
  const endPt = pts[pts.length - 1];
  const extraWpts = [
    { lat: startPt[0], lng: startPt[1], ele: Array.isArray(rt.eles) ? rt.eles[0] : estimatePointElevation(startPt[0], startPt[1]), name: `起點：${routeTitle}`, sym: "Flag, Green" },
    { lat: endPt[0], lng: endPt[1], ele: Array.isArray(rt.eles) ? rt.eles[rt.eles.length - 1] : estimatePointElevation(endPt[0], endPt[1]), name: `終點：${routeTitle}`, sym: "Flag, Red" }
  ];
  const gpx = buildEnrichedGpxString(routeTitle, pts, Array.isArray(rt.eles) ? rt.eles : null, extraWpts);
  downloadBlob(gpx, "application/gpx+xml", sanitizeGpxFilename(routeTitle));
  showToast(`📥 已匯出 GPX：${routeTitle}`, "success");
}

function exportPlannerGPX() {
  if (plannedPoints.length < 2) return showToast("請至少選擇 2 個節點！", "warn");
  const pts = currentPlannedCoords.length >= 2 ? currentPlannedCoords : plannedPoints.map(p => [p.lat, p.lng]);
  const routeTitle = `${plannedPoints[0].name}_至_${plannedPoints[plannedPoints.length - 1].name}`;
  const extraWpts = plannedPoints.map((p, idx) => ({
    lat: p.lat,
    lng: p.lng,
    ele: p.height || estimatePointElevation(p.lat, p.lng),
    name: `${idx + 1}. ${p.name}`,
    sym: idx === 0 ? "Flag, Green" : (idx === plannedPoints.length - 1 ? "Flag, Red" : "Waypoint")
  }));
  const gpx = buildEnrichedGpxString(routeTitle, pts, null, extraWpts);
  downloadBlob(gpx, "application/gpx+xml", sanitizeGpxFilename(routeTitle));

  if (pts.length >= 2) {
    const step = Math.max(1, Math.floor(pts.length / 400));
    const stored = pts.filter((_, i) => i % step === 0 || i === pts.length - 1);
    appState.gpxLogs = appState.gpxLogs || [];
    appState.gpxLogs.push({
      id: Date.now(),
      name: `連走-${plannedPoints[0].name}-${plannedPoints[plannedPoints.length - 1].name}`,
      displayName: `連走：${plannedPoints.map(p => p.name).join("→")}`,
      date: new Date().toISOString().slice(0, 10),
      distKm: Number((document.getElementById("plan-dist")?.textContent || "0").replace(" km", "")) || 0,
      elevGain: 0,
      speedKmh: 0,
      color: "#7c3aed",
      region: "",
      diff: "",
      guide: `由連走規劃建立：${plannedPoints.map(p => p.name).join(" ➔ ")}`,
      transport: "",
      supply: "",
      toilet: "",
      warning: "",
      latlngs: stored,
      visible: true
    });
    saveState({ skipMap: true });
    renderVisibleGpxTracks();
    showToast("✅ 已匯出 GPX 並存入「GPX／備份」", "success", 3800);
  }
}

/**
 * 10. 底部資訊抽屜詳情渲染（已完全移除日落時間與海拔剖面，新增結構化資訊卡與一鍵複製路線摘要）
 */
let activeItem = null;
const selectedRouteLayer = L.layerGroup().addTo(map);

function highlightSelectedRoute(coords, clickLatLng = null, autoFit = false) {
  selectedRouteLayer.clearLayers();
  if (!coords || coords.length < 2) return;
  const outer = L.polyline(coords, { pane: "hkHighlightPane", color: "#ffffff", weight: 10, opacity: 0.92, lineCap: "round", lineJoin: "round", interactive: false }).addTo(selectedRouteLayer);
  const inner = L.polyline(coords, { pane: "hkHighlightPane", color: "#0ea5e9", weight: 5.5, opacity: 1, lineCap: "round", lineJoin: "round", interactive: false }).addTo(selectedRouteLayer);
  if (outer.bringToFront) outer.bringToFront();
  if (inner.bringToFront) inner.bringToFront();

  try {
    const bounds = inner.getBounds();
    if (autoFit && bounds.isValid()) {
      map.fitBounds(bounds, { paddingTopLeft: [40, 80], paddingBottomRight: [40, Math.round(window.innerHeight * 0.45)] });
    } else if (clickLatLng && !map.getBounds().contains(clickLatLng)) {
      map.panTo(clickLatLng, { animate: true, duration: 0.35 });
    }
  } catch (_) {}
}

function fitCurrentRouteBounds() {
  if (!activeItem || !activeItem.data) return;
  const pts = Array.isArray(activeItem.data.coords) && activeItem.data.coords.length >= 2
    ? activeItem.data.coords
    : (Array.isArray(activeItem.data.latlngs) && activeItem.data.latlngs.length >= 2 ? activeItem.data.latlngs : null);
  if (!pts) return;
  const bounds = L.latLngBounds(pts);
  if (bounds.isValid()) {
    map.fitBounds(bounds, { paddingTopLeft: [40, 80], paddingBottomRight: [40, Math.round(window.innerHeight * 0.48)] });
  }
}

async function copyCurrentRouteSummary() {
  if (!activeItem || !activeItem.data) return;
  const rt = activeItem.data;
  const isGpx = activeItem.type === "gpx";
  const title = rt.displayName || rt.section || rt.name || "行山路線";
  const pts = isGpx ? rt.latlngs : rt.coords;
  const startCoord = (pts && pts[0]) ? pts[0] : null;
  let lines;
  if (isGpx) {
    lines = [
      `📍 【${title}】`,
      `📏 距離：${rt.distKm || 0} km${rt.diff ? ` ｜ 難度：${rt.diff}★` : ""}${rt.date ? ` ｜ 日期：${rt.date}` : ""}`
    ];
    if (rt.guide) lines.push(`📝 說明：${rt.guide}`);
    if (rt.transport) lines.push(`🚌 交通：${rt.transport}`);
    if (rt.supply) lines.push(`💧 補給：${rt.supply}`);
    if (rt.toilet) lines.push(`🚻 廁所：${rt.toilet}`);
    if (rt.warning) lines.push(`⚠️ 注意：${rt.warning}`);
  } else {
    const estH = rt.estHours !== undefined ? rt.estHours : Number((rt.distKm / 3.2).toFixed(2));
    const st = splitSupplyToilet(rt.supplyToilet);
    lines = [
      `🥾 【${title}】`,
      `📏 距離：${rt.distKm} km ｜ 難度：${rt.diff || 3}★ ｜ 預計需時：${formatDuration(estH)}`,
      `🚌 交通：${rt.transport || "沒有資料 / 待補"}`,
      `💧 補給：${st.supply}`,
      `🚻 廁所：${st.toilet}`
    ];
  }
  if (startCoord) lines.push(`📍 起點地圖：https://maps.google.com/?q=${startCoord[0]},${startCoord[1]}`);
  const ok = await copyTextWithFallback(lines.join("\n"));
  if (ok) showToast("📋 已複製路線簡介，可直接貼給同行山友！", "success");
  else showToast("無法自動複製，請稍後再試。", "warn");
}

function openPeakById(id, isHk100) {
  const list = isHk100 ? HK100_DATA : PEAKS_DATA;
  const pk = list.find(x => x.id === id);
  if (!pk) return;
  closeRosterModal();
  closeSosModal();
  ensureMode("hk", { skipViewportReset: true }).then(() => {
    openPeakDetail(pk, isHk100);
  });
}

function openRouteById(id, rType) {
  const list = rType === "trail" ? TRAILS_4_DATA : CHALLENGE_DATA;
  const rt = list.find(x => x.id === id);
  if (!rt) return;
  closeRosterModal();
  ensureMode("hk", { skipViewportReset: true }).then(() => {
    openRouteSheet(rt, rType, null, true);
  });
}

function openPeakDetail(pk, isHk100) {
  if (!pk) return;
  activeItem = { type: "peak", data: pk, isHk100 };
  selectedRouteLayer.clearLayers();
  document.getElementById("route-nearest-post-banner").style.display = "none";
  document.getElementById("custom-facility-editor").style.display = "none";
  const gpxEd = document.getElementById("gpx-meta-editor");
  if (gpxEd) gpxEd.style.display = "none";
  document.getElementById("sheet-gpx-btn").style.display = "none";

  const isDone = isPeakDone(pk.id) || (pk.hk100Id && isPeakDone(pk.hk100Id));
  const regShort = cleanRegionLabel(pk.region);

  document.getElementById("sheet-title").textContent = pk.name;
  const badgeEl = document.getElementById("sheet-badge");
  badgeEl.textContent = isHk100 ? "香港百登" : `政府標高柱 ${pk.trig || ""}`;
  badgeEl.className = isHk100 ? "peak-badge hk100" : "peak-badge";
  document.getElementById("sheet-subtitle").textContent = [
    pk.enName || "",
    `座標 ${pk.lat.toFixed(4)}, ${pk.lng.toFixed(4)}`
  ].filter(Boolean).join(" · ");
  setSheetTrustBadge("official", isHk100 ? "✓ 香港百登名冊 · 核實座標" : "✓ 地政總署三角網測站座標");

  const grid = document.getElementById("meta-grid-container");
  grid.className = "meta-grid";
  ["meta-box-1", "meta-box-2", "meta-box-3", "meta-box-4"].forEach(id => {
    document.getElementById(id).style.display = "block";
  });

  document.getElementById("meta-1-label").textContent = "海拔高度";
  document.getElementById("meta-1-val").textContent = `${pk.height} m`;
  document.getElementById("meta-2-label").textContent = "所屬地區";
  document.getElementById("meta-2-val").textContent = regShort || "--";
  document.getElementById("meta-3-label").textContent = "體能難度";
  document.getElementById("meta-3-val").textContent = formatStars(pk.diff || 3.0);
  document.getElementById("meta-4-label").textContent = "風景指數";
  document.getElementById("meta-4-val").textContent = formatStars(pk.scenery || 4.0);

  document.getElementById("sheet-terrains").innerHTML = (pk.terrain || [])
    .map(t => `<span class="t-tag">⛰️ ${escapeHtml(t)}</span>`).join("");

  const cleanDesc = pk.routeDesc || `位於${regShort}，海拔 ${pk.height} 米。`;
  const st = splitSupplyToilet(pk.supplyToilet);
  let cards = renderInfoCard("🏔️", "山峰簡介", cleanDesc);
  if (pk.transport && pk.transport !== "沒有資料 / 待補") {
    cards += renderInfoCard("🚌", "交通指引", pk.transport);
  }
  if (st.supply !== "沒有資料 / 待補") {
    cards += renderInfoCard("💧", "補給", st.supply);
  }
  if (st.toilet !== "沒有資料 / 待補") {
    cards += renderInfoCard("🚻", "廁所", st.toilet);
  }

  const wishOn = isWishlisted(pk.id);
  document.getElementById("sheet-body").innerHTML = `
    <div class="info-card-list">${cards}</div>
    <div class="sheet-quick-links">
      <button type="button" class="quick-link-pill ${wishOn ? "wish-active" : ""}" onclick="toggleWishlist('${escapeHtml(pk.id)}', '${escapeHtml(pk.name)}')">${wishOn ? "⭐ 已收藏想去" : "☆ 收藏想去"}</button>
      <a class="quick-link-pill" href="https://maps.google.com/?q=${pk.lat},${pk.lng}" target="_blank" rel="noopener noreferrer">🗺️ Google Maps 位置</a>
      <button type="button" class="quick-link-pill" onclick="addPeakDirectlyToPlanner()">🧭 加入連走規劃</button>
    </div>
  `;

  renderPersonalLogBox(pk.id, false);

  const btn = document.getElementById("sheet-check-btn");
  btn.className = isDone ? "btn-check done" : "btn-check";
  btn.textContent = isDone ? "🏆 已登頂（點擊新增今日打卡）" : "✓ 標記為今日已登頂";
  btn.onclick = toggleCurrentItem;

  centerMapForHalfSheet(pk.lat, pk.lng, 13);
  openSheetHalf();
}

function addPeakDirectlyToPlanner() {
  if (!activeItem || activeItem.type !== "peak" || !activeItem.data) return;
  const pk = activeItem.data;
  closeSheet();
  if (!plannerMode) togglePlannerMode();
  addPointToPlanner({ id: pk.id, name: pk.name, lat: pk.lat, lng: pk.lng, height: pk.height });
  showToast(`🧭 已將「${pk.name}」加入連走規劃`, "success");
}

function openSeasonalSheet(sp) {
  activeItem = null;
  selectedRouteLayer.clearLayers();
  document.getElementById("route-nearest-post-banner").style.display = "none";
  document.getElementById("custom-facility-editor").style.display = "none";
  const gpxEd = document.getElementById("gpx-meta-editor");
  if (gpxEd) gpxEd.style.display = "none";
  document.getElementById("sheet-gpx-btn").style.display = "none";
  document.getElementById("personal-log-box").style.display = "none";

  const isSun = sp.spotType === "sunrise_sunset";
  document.getElementById("sheet-title").textContent = sp.name;
  const badgeEl = document.getElementById("sheet-badge");
  badgeEl.textContent = isSun ? `🌅 ${sp.sunType || "日出日落"}推薦` : `🌸 ${sp.season}限定`;
  badgeEl.className = "peak-badge seasonal";
  document.getElementById("sheet-subtitle").textContent = `最佳觀賞期：${sp.monthLabel}`;
  setSheetTrustBadge("community", "✨ 精選賞景觀測點");

  const grid = document.getElementById("meta-grid-container");
  grid.className = "meta-grid cols-3";
  document.getElementById("meta-box-1").style.display = "block";
  document.getElementById("meta-box-2").style.display = "block";
  document.getElementById("meta-box-3").style.display = "block";
  document.getElementById("meta-box-4").style.display = "none";

  document.getElementById("meta-1-label").textContent = isSun ? "觀賞主題" : "觀賞季節";
  document.getElementById("meta-1-val").textContent = isSun ? (sp.sunType || "日出日落") : sp.season;
  document.getElementById("meta-2-label").textContent = "體能難度";
  document.getElementById("meta-2-val").textContent = formatStars(sp.diff);
  document.getElementById("meta-3-label").textContent = "風景指數";
  document.getElementById("meta-3-val").textContent = formatStars(sp.scenery);
  document.getElementById("sheet-terrains").innerHTML = "";

  const st = splitSupplyToilet(sp.supplyToilet);
  document.getElementById("sheet-body").innerHTML = `
    <div class="info-card-list">
      ${renderInfoCard("✨", "觀賞特色", sp.desc)}
      ${renderInfoCard("🚌", "交通指引", sp.transport || "沒有資料 / 待補")}
      ${renderInfoCard("💧", "補給", st.supply)}
      ${renderInfoCard("🚻", "廁所", st.toilet)}
    </div>
    <div class="sheet-quick-links">
      <a class="quick-link-pill" href="https://maps.google.com/?q=${sp.lat},${sp.lng}" target="_blank" rel="noopener noreferrer">🗺️ Google Maps 位置</a>
    </div>
  `;

  const btn = document.getElementById("sheet-check-btn");
  btn.className = "btn-check";
  btn.textContent = "✓ 關閉熱點介紹";
  btn.onclick = closeSheet;

  centerMapForHalfSheet(sp.lat, sp.lng, 13);
  openSheetHalf();
}

function openRouteSheet(rt, rType, clickLatLng = null, autoFit = false) {
  if (!rt) return;
  activeItem = { type: rType, data: rt };
  try {
    if (Array.isArray(rt.coords) && rt.coords.length >= 2) {
      highlightSelectedRoute(rt.coords, clickLatLng, autoFit);
    }

    const postBanner = document.getElementById("route-nearest-post-banner");
    if (clickLatLng && POSTS_DATA.length) {
      let bestPost = null, bestPostD = 650;
      POSTS_DATA.forEach(pt => {
        const d = getDistanceMeters(clickLatLng.lat, clickLatLng.lng, pt.lat, pt.lng);
        if (d < bestPostD) { bestPostD = d; bestPost = pt; }
      });
      if (bestPost) {
        postBanner.style.display = "block";
        postBanner.textContent = `📍 距離點擊處最近標距柱：${bestPost.trailName} ${bestPost.id}（約 ${Math.round(bestPostD)} 米）`;
      } else {
        postBanner.style.display = "none";
      }
    } else {
      postBanner.style.display = "none";
    }

    const isDone = rType === "trail"
      ? appState.completedTrails.includes(rt.id)
      : appState.completedChallenges.includes(rt.id);

    document.getElementById("sheet-title").textContent = rt.section || rt.name;
    const badgeEl = document.getElementById("sheet-badge");
    badgeEl.textContent = rt.trailName || rt.category || "特色路線";
    badgeEl.className = "peak-badge";
    document.getElementById("sheet-subtitle").textContent = rType === "trail"
      ? (rt.trailGroup === "ancient" ? "香港歷史古道 · 官方山徑" : "香港官方山徑")
      : "香港特色路線";

    if (rType === "trail") {
      setSheetTrustBadge("official", rt.trailGroup === "ancient" ? "✓ 傳統歷史古道路線" : "✓ 漁護署官方維護路線");
    } else if (rt.trackQuality === "sparse") {
      setSheetTrustBadge("caution", "⚠️ 部分軌跡較稀疏 · 僅供示意參考");
    } else {
      setSheetTrustBadge("community", "✓ 實錄完整 GPX 軌跡 · 進階特色山徑");
    }

    const grid = document.getElementById("meta-grid-container");
    grid.className = "meta-grid";
    ["meta-box-1", "meta-box-2", "meta-box-3", "meta-box-4"].forEach(id => {
      document.getElementById(id).style.display = "block";
    });

    const estH = rt.estHours !== undefined && rt.estHours !== null ? rt.estHours : Number((rt.distKm / 3.2).toFixed(2));
    document.getElementById("meta-1-label").textContent = "路線距離";
    document.getElementById("meta-1-val").textContent = `${rt.distKm} km`;
    document.getElementById("meta-2-label").textContent = "體能難度";
    document.getElementById("meta-2-val").textContent = formatStars(rt.diff || 3.0);
    document.getElementById("meta-3-label").textContent = "風景指數";
    document.getElementById("meta-3-val").textContent = formatStars(rt.scenery || 4.0);
    document.getElementById("meta-4-label").textContent = "預計需時";
    document.getElementById("meta-4-val").textContent = formatDuration(estH);

    document.getElementById("personal-log-box").style.display = "none";
    document.getElementById("sheet-terrains").innerHTML = (Array.isArray(rt.terrain) ? rt.terrain : [])
      .map(t => `<span class="t-tag">⛰️ ${escapeHtml(t)}</span>`).join("");

    const guideText = rt.guide || rt.desc || "暫無詳細文字簡介";
    let cards = renderInfoCard("🧭", "路線指引", guideText);

    const peakIds = rt.nearHk100 || rt.requiredHk100 || [];
    if (peakIds.length) {
      const names = peakIds.map(id => {
        const pk = (typeof id === "string" && id.startsWith("hk100_")) ? HK100_DATA.find(p => p.id === id) : null;
        return pk ? pk.name : (typeof id === "string" ? id : "");
      }).filter(Boolean);
      if (names.length) {
        cards += renderInfoCard("🏔️", "途經百登山峰", names.join("、"));
      }
    }

    const st = splitSupplyToilet(rt.supplyToilet);
    cards += renderInfoCard("🚌", "出入口與交通", rt.transport);
    cards += renderInfoCard("💧", "補給", st.supply);
    cards += renderInfoCard("🚻", "廁所", st.toilet);

    const startCoord = (rt.coords && rt.coords[0]) ? rt.coords[0] : null;
    const wishOn = isWishlisted(rt.id);
    const rtLabel = rt.section || rt.name || "";
    document.getElementById("sheet-body").innerHTML = `
      ${rt.trackNote ? `<div class="track-note-box">ℹ️ <strong>軌跡說明：</strong>${escapeHtml(rt.trackNote)}</div>` : ""}
      <div class="info-card-list">${cards}</div>
      ${rt.warning ? `<div class="warning-box">⚠️ <strong>安全提示：</strong>${escapeHtml(rt.warning)}</div>` : ""}
      <div class="sheet-quick-links">
        <button type="button" class="quick-link-pill ${wishOn ? "wish-active" : ""}" onclick="toggleWishlist('${escapeHtml(rt.id)}', '${escapeHtml(rtLabel)}')">${wishOn ? "⭐ 已收藏想去" : "☆ 收藏想去"}</button>
        ${startCoord ? `<a class="quick-link-pill" href="https://maps.google.com/?q=${startCoord[0]},${startCoord[1]}" target="_blank" rel="noopener noreferrer">🗺️ Google Maps 導航起點</a>` : ""}
        <button type="button" class="quick-link-pill" onclick="fitCurrentRouteBounds()">🎯 檢視全段</button>
        <button type="button" class="quick-link-pill" onclick="copyCurrentRouteSummary()">📋 複製路線簡介</button>
      </div>
    `;

    document.getElementById("custom-facility-editor").style.display = "block";
    const gpxEd = document.getElementById("gpx-meta-editor");
    if (gpxEd) gpxEd.style.display = "none";
    document.getElementById("sheet-gpx-btn").style.display = "flex";
    document.getElementById("facility-edit-form").style.display = "none";
    document.getElementById("edit-transport-input").value = (rt.transport && rt.transport !== "沒有資料 / 待補") ? rt.transport : "";
    document.getElementById("edit-supply-input").value = st.supply !== "沒有資料 / 待補" ? st.supply : "";
    document.getElementById("edit-toilet-input").value = st.toilet !== "沒有資料 / 待補" ? st.toilet : "";

    const btn = document.getElementById("sheet-check-btn");
    btn.className = isDone ? "btn-check done" : "btn-check";
    btn.textContent = isDone ? "🏅 已完成此路線（點擊取消）" : "✓ 標記此路線為已完成";
    btn.onclick = toggleCurrentItem;
  } catch (err) {
    console.warn("openRouteSheet error", err);
  }
  openSheetHalf();
}

function toggleFacilityEditForm() {
  const f = document.getElementById("facility-edit-form");
  if (f) f.style.display = f.style.display === "none" ? "block" : "none";
}

function saveCustomFacilityOverride() {
  if (!activeItem || !activeItem.data) return;
  const rt = activeItem.data;
  const trVal = document.getElementById("edit-transport-input").value.trim() || "沒有資料 / 待補";
  const supVal = document.getElementById("edit-supply-input").value.trim() || "沒有資料 / 待補";
  const toiVal = document.getElementById("edit-toilet-input").value.trim() || "沒有資料 / 待補";
  const combined = `補給：${supVal}；廁所：${toiVal}`;

  rt.transport = trVal;
  rt.supplyToilet = combined;
  appState.customOverrides = appState.customOverrides || {};
  appState.customOverrides[rt.id] = { transport: trVal, supplyToilet: combined };
  saveState({ skipMap: true });
  openRouteSheet(rt, activeItem.type);
  showToast("💾 已儲存自訂交通／補給／廁所資料（會納入 JSON 備份）", "success");
}

function openGpxById(id, openEditor = false) {
  const g = (appState.gpxLogs || []).find(x => Number(x.id) === Number(id));
  if (!g) return;
  closeRosterModal();
  // 若地圖上此軌跡或總開關被關閉，自動開啟以方便檢視
  if (g.visible === false) {
    g.visible = true;
    saveState({ skipMap: true });
  }
  const cb = document.getElementById("toggle-my-gpx");
  if (cb && !cb.checked) {
    cb.checked = true;
    saveHkLayerPreferences();
  }
  const firstPt = (g.latlngs && g.latlngs[0]) ? g.latlngs[0] : null;
  const targetMode = (firstPt && firstPt[0] >= 24.0 && firstPt[1] >= 122.0) ? "jp" : "hk";
  ensureMode(targetMode, { skipViewportReset: true }).then(() => {
    renderVisibleGpxTracks();
    openGpxTrackSheet(g, null, true, openEditor);
  });
}

function openGpxTrackSheet(g, clickLatLng = null, autoFit = false, openEditor = false) {
  if (!g) return;
  activeItem = { type: "gpx", data: g };
  try {
    if (Array.isArray(g.latlngs) && g.latlngs.length >= 2) {
      highlightSelectedRoute(g.latlngs, clickLatLng, autoFit);
    } else {
      selectedRouteLayer.clearLayers();
    }

    const postBanner = document.getElementById("route-nearest-post-banner");
    if (postBanner) postBanner.style.display = "none";
    document.getElementById("custom-facility-editor").style.display = "none";
    document.getElementById("personal-log-box").style.display = "none";

    const title = g.displayName || g.name || "自訂 GPX 軌跡";
    const isVis = g.visible !== false;
    const distVal = Number(g.distKm || 0);
    const diffNum = Number(g.diff);

    document.getElementById("sheet-title").textContent = title;
    const badgeEl = document.getElementById("sheet-badge");
    badgeEl.textContent = "📍 我的 GPX";
    badgeEl.className = "peak-badge gpx";

    const subParts = [
      g.date ? `日期：${g.date}` : "",
      g.region || "",
      isVis ? "地圖顯示中" : "已隱藏"
    ].filter(Boolean);
    document.getElementById("sheet-subtitle").textContent = subParts.join(" · ");
    setSheetTrustBadge("verified", "📍 個人匯入 GPX 軌跡（可自由開關與編輯）");

    const grid = document.getElementById("meta-grid-container");
    grid.className = "meta-grid";
    ["meta-box-1", "meta-box-2", "meta-box-3", "meta-box-4"].forEach(id => {
      document.getElementById(id).style.display = "block";
    });
    document.getElementById("meta-1-label").textContent = "軌跡距離";
    document.getElementById("meta-1-val").textContent = `${distVal} km`;
    document.getElementById("meta-2-label").textContent = "行山日期";
    document.getElementById("meta-2-val").textContent = g.date || "--";
    document.getElementById("meta-3-label").textContent = "體能難度";
    document.getElementById("meta-3-val").textContent = (diffNum > 0) ? formatStars(diffNum) : "未設定";
    document.getElementById("meta-4-label").textContent = "所屬地區";
    document.getElementById("meta-4-val").textContent = g.region || "未設定";

    const colorHex = g.color || "#7c3aed";
    document.getElementById("sheet-terrains").innerHTML = `
      <span class="t-tag" style="display:inline-flex;align-items:center;gap:5px;"><span class="gpx-color-dot" style="background:${escapeHtml(colorHex)};"></span>個人軌跡</span>
      ${g.region ? `<span class="t-tag">📍 ${escapeHtml(g.region)}</span>` : ""}
    `;

    let cards = "";
    cards += renderInfoCard("📝", "路線說明／個人筆記", g.guide || "尚未填寫（可點下方「✏️ 編輯此 GPX」自由補充說明、交通、補給與廁所資訊）");
    cards += renderInfoCard("🚌", "出入口與交通", g.transport || "沒有資料 / 待補");
    cards += renderInfoCard("💧", "補給", g.supply || "沒有資料 / 待補");
    cards += renderInfoCard("🚻", "廁所", g.toilet || "沒有資料 / 待補");

    const startCoord = (g.latlngs && g.latlngs[0]) ? g.latlngs[0] : null;
    document.getElementById("sheet-body").innerHTML = `
      <div class="info-card-list">${cards}</div>
      ${g.warning ? `<div class="warning-box">⚠️ <strong>安全與注意事項：</strong>${escapeHtml(g.warning)}</div>` : ""}
      <div class="sheet-quick-links">
        <button type="button" class="quick-link-pill" onclick="toggleActiveGpxVisible()">${isVis ? "👁️ 在地圖隱藏此線" : "👁️ 在地圖顯示此線"}</button>
        ${startCoord ? `<a class="quick-link-pill" href="https://maps.google.com/?q=${startCoord[0]},${startCoord[1]}" target="_blank" rel="noopener noreferrer">🗺️ Google Maps 導航起點</a>` : ""}
        <button type="button" class="quick-link-pill" onclick="fitCurrentRouteBounds()">🎯 檢視全段</button>
        <button type="button" class="quick-link-pill" onclick="copyCurrentRouteSummary()">📋 複製路線簡介</button>
      </div>
    `;

    const gpxEd = document.getElementById("gpx-meta-editor");
    if (gpxEd) gpxEd.style.display = "block";
    const gpxForm = document.getElementById("gpx-edit-form");
    if (gpxForm) gpxForm.style.display = openEditor ? "block" : "none";

    document.getElementById("gpx-edit-name").value = title;
    document.getElementById("gpx-edit-date").value = g.date || "";
    document.getElementById("gpx-edit-region").value = g.region || "";
    document.getElementById("gpx-edit-diff").value = g.diff ? String(g.diff) : "";
    document.getElementById("gpx-edit-guide").value = g.guide || "";
    document.getElementById("gpx-edit-transport").value = g.transport || "";
    document.getElementById("gpx-edit-supply").value = g.supply || "";
    document.getElementById("gpx-edit-toilet").value = g.toilet || "";
    document.getElementById("gpx-edit-warning").value = g.warning || "";
    selectGpxColor(colorHex);

    document.getElementById("sheet-gpx-btn").style.display = "flex";
    const btn = document.getElementById("sheet-check-btn");
    btn.className = "btn-check";
    btn.style.background = "";
    btn.textContent = isVis ? "👁️ 暫時隱藏此 GPX 軌跡" : "👁️ 在地圖顯示此 GPX 軌跡";
    btn.onclick = toggleActiveGpxVisible;
  } catch (err) {
    console.warn("openGpxTrackSheet error", err);
  }
  if (openEditor) openSheetFull();
  else openSheetHalf();
}

function toggleGpxEditForm() {
  const f = document.getElementById("gpx-edit-form");
  if (!f) return;
  const willOpen = f.style.display === "none";
  f.style.display = willOpen ? "block" : "none";
  if (willOpen) openSheetFull();
}

function selectGpxColor(hex) {
  const inp = document.getElementById("gpx-edit-color");
  if (inp) inp.value = hex || "#7c3aed";
  document.querySelectorAll("#gpx-color-swatches .gpx-swatch").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.color === hex);
  });
}

function saveGpxMetaEdit() {
  if (!activeItem || activeItem.type !== "gpx" || !activeItem.data) return;
  const g = activeItem.data;
  const nameVal = document.getElementById("gpx-edit-name").value.trim();
  if (nameVal) g.displayName = nameVal;
  g.date = document.getElementById("gpx-edit-date").value.trim() || g.date || "";
  g.region = document.getElementById("gpx-edit-region").value.trim();
  const diffRaw = document.getElementById("gpx-edit-diff").value.trim();
  g.diff = diffRaw ? Number(diffRaw) : "";
  g.color = document.getElementById("gpx-edit-color").value.trim() || "#7c3aed";
  g.guide = document.getElementById("gpx-edit-guide").value.trim();
  g.transport = document.getElementById("gpx-edit-transport").value.trim();
  g.supply = document.getElementById("gpx-edit-supply").value.trim();
  g.toilet = document.getElementById("gpx-edit-toilet").value.trim();
  g.warning = document.getElementById("gpx-edit-warning").value.trim();

  saveState({ skipMap: true });
  renderVisibleGpxTracks();
  renderGpxRoster();
  openGpxTrackSheet(g, null, false, false);
  showToast("💾 已儲存 GPX 說明與資訊（會納入 JSON 備份）", "success");
}

function toggleActiveGpxVisible() {
  if (!activeItem || activeItem.type !== "gpx" || !activeItem.data) return;
  const g = activeItem.data;
  g.visible = (g.visible === false);
  saveState({ skipMap: true });
  renderVisibleGpxTracks();
  renderGpxRoster();
  openGpxTrackSheet(g, null, false, false);
  showToast(g.visible ? "👁️ 已在地圖顯示此 GPX 軌跡" : "🙈 已在地圖隱藏此 GPX 軌跡", "info", 2200);
}

/**
 * 11. 輕量離線高程查詢（僅供 GPX 匯出與連走粗略估算，不顯示海拔剖面圖）
 */
const KNOWN_LANDMARKS_ELEV = [
  { lat: 22.4101, lng: 114.1246, h: 957 }, { lat: 22.2492, lng: 113.9200, h: 934 },
  { lat: 22.2572, lng: 113.9528, h: 869 }, { lat: 22.2659, lng: 113.9707, h: 766 },
  { lat: 22.2631, lng: 113.9105, h: 751 }, { lat: 22.4090, lng: 114.2524, h: 702 },
  { lat: 22.4116, lng: 114.1659, h: 647 }, { lat: 22.4892, lng: 114.2079, h: 639 },
  { lat: 22.3729, lng: 114.2320, h: 606 }, { lat: 22.3406, lng: 114.2233, h: 602 },
  { lat: 22.3883, lng: 113.9534, h: 583 }, { lat: 22.3577, lng: 114.2178, h: 577 },
  { lat: 22.4510, lng: 114.1183, h: 566 }, { lat: 22.2760, lng: 114.1454, h: 552 },
  { lat: 22.3968, lng: 114.2528, h: 536 }, { lat: 22.3869, lng: 114.1606, h: 532 },
  { lat: 22.2660, lng: 114.2199, h: 532 }, { lat: 22.3529, lng: 114.1869, h: 495 },
  { lat: 22.2734, lng: 114.1365, h: 493 }, { lat: 22.4306, lng: 114.3762, h: 468 },
  { lat: 22.3497, lng: 114.1690, h: 457 }, { lat: 22.2482, lng: 113.9433, h: 340 },
  { lat: 22.2559, lng: 113.9125, h: 450 }, { lat: 22.3554, lng: 114.1996, h: 270 },
  { lat: 22.3494, lng: 114.1536, h: 165 }, { lat: 22.4122, lng: 114.1588, h: 395 },
  { lat: 22.3781, lng: 114.1443, h: 195 }, { lat: 22.4066, lng: 114.1053, h: 490 },
  { lat: 22.2563, lng: 113.9882, h: 130 }, { lat: 22.2649, lng: 114.0018, h: 12 },
  { lat: 22.2850, lng: 113.9405, h: 18 }, { lat: 22.2735, lng: 113.9495, h: 30 },
  { lat: 22.2215, lng: 113.9178, h: 15 }, { lat: 22.2255, lng: 113.9315, h: 22 },
  { lat: 22.2389, lng: 113.9461, h: 12 }, { lat: 22.2433, lng: 113.9766, h: 10 },
  { lat: 22.2283, lng: 113.8909, h: 20 }, { lat: 22.2480, lng: 113.8636, h: 8 },
  { lat: 22.4001, lng: 114.3239, h: 15 }, { lat: 22.3719, lng: 114.3731, h: 18 },
  { lat: 22.4207, lng: 114.3318, h: 145 }, { lat: 22.4049, lng: 114.2792, h: 12 },
  { lat: 22.5142, lng: 114.2073, h: 15 }
];

const offlineTrailElevGrid = new Map();

function buildOfflineTrailElevationIndex() {
  offlineTrailElevGrid.clear();
  const addSource = list => {
    (list || []).forEach(rt => {
      const coords = rt.coords || [];
      const eles = rt.eles || [];
      if (coords.length < 2 || eles.length !== coords.length) return;
      for (let i = 0; i < coords.length; i += 2) {
        const lat = coords[i][0], lng = coords[i][1], h = Number(eles[i]);
        if (!isFinite(h) || h < 0) continue;
        const key = `${Math.round(lat * 2000)},${Math.round(lng * 2000)}`;
        if (!offlineTrailElevGrid.has(key)) {
          offlineTrailElevGrid.set(key, { lat, lng, h: Math.round(h) });
        }
      }
    });
  };
  addSource(TRAILS_4_DATA);
  addSource(CHALLENGE_DATA);
}

function estimatePointElevation(lat, lng) {
  for (let i = 0; i < ALL_PEAKS_ELEV.length; i++) {
    const pk = ALL_PEAKS_ELEV[i];
    if (!pk || !pk.height) continue;
    if (Math.abs(lat - pk.lat) < 0.0005 && Math.abs(lng - pk.lng) < 0.0005) {
      if (getDistanceMeters(lat, lng, pk.lat, pk.lng) < 40) return pk.height;
    }
  }

  const gi = Math.round(lat * 2000), gj = Math.round(lng * 2000);
  let bestGridH = null, bestGridD = 75;
  for (let di = -1; di <= 1; di++) {
    for (let dj = -1; dj <= 1; dj++) {
      const cell = offlineTrailElevGrid.get(`${gi + di},${gj + dj}`);
      if (!cell) continue;
      const d = getDistanceMeters(lat, lng, cell.lat, cell.lng);
      if (d < bestGridD) { bestGridD = d; bestGridH = cell.h; }
    }
  }
  if (bestGridH !== null) return bestGridH;

  let num = 0, den = 0;
  for (let i = 0; i < KNOWN_LANDMARKS_ELEV.length; i++) {
    const lm = KNOWN_LANDMARKS_ELEV[i];
    const d = getDistanceMeters(lat, lng, lm.lat, lm.lng);
    if (d < 45) return lm.h;
    if (d < 1400) {
      const decay = Math.max(0, 1 - d / 1400);
      const w = (decay * decay) / (d * d);
      num += lm.h * w;
      den += w;
    }
  }
  for (let i = 0; i < PEAKS_DATA.length; i++) {
    const pk = PEAKS_DATA[i];
    if (Math.abs(lat - pk.lat) > 0.012 || Math.abs(lng - pk.lng) > 0.012) continue;
    const d = getDistanceMeters(lat, lng, pk.lat, pk.lng);
    if (d < 45) return pk.height;
    if (d < 1200) {
      const decay = Math.max(0, 1 - d / 1200);
      const w = (decay * decay) / (d * d);
      num += pk.height * w;
      den += w;
    }
  }
  return den > 0 ? Math.round(num / den) : 35;
}

/**
 * 12. 個人登頂／到訪日期與筆記備忘（香港與日本統一支援）
 */
function syncPairedPeakDates(peakId) {
  const datesCopy = [...(appState.climbDates[peakId] || [])];
  const hkMatch = HK100_DATA.find(h => h.id === peakId);
  if (hkMatch) {
    PEAKS_DATA.forEach(p => {
      if (p.hk100Id === hkMatch.id || getDistanceMeters(p.lat, p.lng, hkMatch.lat, hkMatch.lng) <= 220) {
        appState.climbDates[p.id] = [...datesCopy];
      }
    });
  }
  const trigObj = PEAKS_DATA.find(p => p.id === peakId);
  if (trigObj) {
    HK100_DATA.forEach(h => {
      if (trigObj.hk100Id === h.id || getDistanceMeters(trigObj.lat, trigObj.lng, h.lat, h.lng) <= 220) {
        appState.climbDates[h.id] = [...datesCopy];
      }
    });
  }
}

function renderPersonalLogBox(itemId, isJapan = false) {
  const box = document.getElementById("personal-log-box");
  if (!box) return;
  box.style.display = "block";
  const titleEl = document.getElementById("personal-log-title");
  if (titleEl) {
    titleEl.textContent = isJapan ? "🏅 曾經到訪日期（最近 5 次）" : "🏅 曾經登頂日期（最近 5 次）";
  }
  document.getElementById("manual-date-input").value = new Date().toISOString().slice(0, 10);
  document.getElementById("peak-memo-input").value = (appState.peakMemos && appState.peakMemos[itemId]) || "";

  const dates = (appState.climbDates[itemId] || []).slice(0, 5);
  const listEl = document.getElementById("climb-dates-list");
  if (!dates.length) {
    listEl.innerHTML = `<span style="font-size:11px; color:#76887f;">尚未有${isJapan ? "到訪" : "登頂"}日期紀錄</span>`;
  } else {
    listEl.innerHTML = dates.map((d, idx) => `
      <span class="date-chip">📅 ${escapeHtml(d)} <button type="button" class="date-chip-del" onclick="removeClimbDate(${idx})" aria-label="移除日期 ${escapeHtml(d)}">×</button></span>
    `).join("");
  }
}

function addManualClimbDate() {
  if (!activeItem || (activeItem.type !== "peak" && activeItem.type !== "japan")) return;
  const itemId = activeItem.data.id;
  const d = document.getElementById("manual-date-input").value;
  if (!d) return;
  if (!appState.climbDates[itemId]) appState.climbDates[itemId] = [];
  if (!appState.climbDates[itemId].includes(d)) {
    appState.climbDates[itemId].unshift(d);
    appState.climbDates[itemId].sort().reverse();
  }
  if (activeItem.type === "peak") {
    syncPairedPeakDates(itemId);
    saveState({ peaksOnly: true });
    openPeakDetail(activeItem.data, activeItem.isHk100);
  } else {
    saveState();
    openJapanPoiSheet(activeItem.data);
  }
  showToast(`📅 已新增紀錄：${d}`, "success");
}

function removeClimbDate(idx) {
  if (!activeItem || (activeItem.type !== "peak" && activeItem.type !== "japan")) return;
  const itemId = activeItem.data.id;
  if (!appState.climbDates[itemId]) return;
  appState.climbDates[itemId].splice(idx, 1);
  if (!appState.climbDates[itemId].length) delete appState.climbDates[itemId];
  if (activeItem.type === "peak") {
    syncPairedPeakDates(itemId);
    saveState({ peaksOnly: true });
    openPeakDetail(activeItem.data, activeItem.isHk100);
  } else {
    saveState();
    openJapanPoiSheet(activeItem.data);
  }
  showToast("已移除該筆日期紀錄");
}

function savePeakMemo(val) {
  if (!activeItem || (activeItem.type !== "peak" && activeItem.type !== "japan")) return;
  appState.peakMemos[activeItem.data.id] = val.trim();
  saveState({ skipMap: true });
  showToast("📝 已儲存個人筆記", "success", 2000);
}

function closeSheet() {
  if (sheetEl) sheetEl.classList.remove("half", "full");
  sheetState = "closed";
  selectedRouteLayer.clearLayers();
  activeItem = null;
}

function toggleCurrentItem() {
  if (!activeItem) return;
  const { type, data } = activeItem;
  if (type === "peak") {
    const today = new Date().toISOString().slice(0, 10);
    if (!appState.climbDates[data.id]) appState.climbDates[data.id] = [];
    if (!appState.climbDates[data.id].includes(today)) {
      appState.climbDates[data.id].unshift(today);
      appState.climbDates[data.id].sort().reverse();
    }
    syncPairedPeakDates(data.id);
    saveState({ peaksOnly: true });
    openPeakDetail(data, activeItem.isHk100);
    showToast(`🏔️ 已記錄今日登頂：${data.name}`, "success");
  } else if (type === "trail") {
    const idx = appState.completedTrails.indexOf(data.id);
    const added = idx === -1;
    if (added) appState.completedTrails.push(data.id);
    else appState.completedTrails.splice(idx, 1);
    saveState({ trailsOnly: true });
    openRouteSheet(data, "trail");
    showToast(added ? `🏅 已完成：${data.section || data.trailName}` : "已取消完成標記", added ? "success" : "info");
  } else if (type === "challenge") {
    const idx = appState.completedChallenges.indexOf(data.id);
    const added = idx === -1;
    if (added) appState.completedChallenges.push(data.id);
    else appState.completedChallenges.splice(idx, 1);
    saveState({ trailsOnly: true });
    openRouteSheet(data, "challenge");
    showToast(added ? `🏅 已完成：${data.name}` : "已取消完成標記", added ? "success" : "info");
  }
}

/**
 * 13. 🔍 全域快速搜尋（含防抖、Enter 跳轉首筆與延遲載入日本資料）
 */
function openQuickSearchModal() {
  document.getElementById("quick-search-modal").classList.add("open");
  const inp = document.getElementById("global-search-input");
  Promise.all([
    ensureHkCoreDataLoaded(),
    ensureSecondaryHkDataLoaded(),
    ensureCountryTrailsLoaded(),
    ensureJapanLayersLoaded()
  ]).then(() => {
    const modal = document.getElementById("quick-search-modal");
    if (modal && modal.classList.contains("open")) {
      runGlobalQuickSearch(inp ? inp.value : "");
    }
  });
  if (inp) {
    inp.focus();
    inp.select();
    runGlobalQuickSearch(inp.value);
  }
}

function closeQuickSearchModal() {
  document.getElementById("quick-search-modal").classList.remove("open");
}

function runFirstQuickSearchResult() {
  if (Array.isArray(window._quickSearchActions) && window._quickSearchActions.length > 0) {
    closeQuickSearchModal();
    window._quickSearchActions[0]();
  }
}

function fillQuickSearchTerm(term) {
  const inp = document.getElementById("global-search-input");
  if (!inp) return;
  inp.value = term;
  runGlobalQuickSearch(term);
  inp.focus();
}

function resolveWishlistEntry(id) {
  const hk100 = HK100_DATA.find(p => p.id === id);
  if (hk100) return { label: hk100.name, action: () => ensureMode("hk", { skipViewportReset: true }).then(() => openPeakDetail(hk100, true)) };
  const trig = PEAKS_DATA.find(p => p.id === id);
  if (trig) return { label: trig.name, action: () => ensureMode("hk", { skipViewportReset: true }).then(() => openPeakDetail(trig, false)) };
  const ch = CHALLENGE_DATA.find(c => c.id === id);
  if (ch) return { label: ch.name, action: () => ensureMode("hk", { skipViewportReset: true }).then(() => openRouteSheet(ch, "challenge", null, true)) };
  const tr = TRAILS_4_DATA.find(t => t.id === id);
  if (tr) return { label: tr.section || tr.trailName, action: () => ensureMode("hk", { skipViewportReset: true }).then(() => openRouteSheet(tr, "trail", null, true)) };
  for (const lid of JP_ALLOWED_CATS) {
    const it = (JAPAN_LAYERS[lid]?.items || []).find(x => x.id === id);
    if (it) {
      return {
        label: it.name,
        action: () => ensureMode("jp", { skipViewportReset: true }).then(() => {
          centerMapForHalfSheet(it.lat, it.lng, 12);
          openJapanPoiSheet(it);
        })
      };
    }
  }
  return null;
}

const onGlobalSearchInput = debounce(val => runGlobalQuickSearch(val), 140);

function runGlobalQuickSearch(rawKw) {
  const kw = (rawKw || "").trim().toLowerCase();
  const box = document.getElementById("global-search-results");
  if (!kw) {
    const wishItems = (appState.wishlist || []).map(resolveWishlistEntry).filter(Boolean).slice(0, 8);
    window._quickSearchActions = wishItems.map(w => w.action);
    const wishHtml = wishItems.length ? `
      <div class="qs-section-label">⭐ 我的想去清單（點擊直達）</div>
      <div class="qs-quick-picks">
        ${wishItems.map((w, i) => `<button type="button" class="qs-pick-chip wish" onclick="closeQuickSearchModal(); window._quickSearchActions[${i}]();">⭐ ${escapeHtml(w.label)}</button>`).join("")}
      </div>` : "";
    const presets = ["鳳凰山", "釣魚翁", "紅花嶺", "麥理浩徑", "劏青蛙", "富士山", "姫路城", "草津温泉"];
    box.innerHTML = `
      ${wishHtml}
      <div class="qs-section-label">🔥 熱門快捷搜尋</div>
      <div class="qs-quick-picks">
        ${presets.map(t => `<button type="button" class="qs-pick-chip" onclick="fillQuickSearchTerm('${t}')">${t}</button>`).join("")}
      </div>
      <div style="font-size:11.5px; color:#64748b; padding:2px 4px;">輸入關鍵字即時搜尋香港百登、210 標高柱、174 條官方山徑、45 條特色路線及日本 501 個名錄地點...</div>
    `;
    return;
  }

  const hits = [];
  HK100_DATA.forEach(pk => {
    if ((pk.name || "").toLowerCase().includes(kw) || (pk.region || "").toLowerCase().includes(kw)) {
      hits.push({
        flag: "hk",
        tag: `香港百登${isWishlisted(pk.id) ? " ⭐" : ""}`,
        title: pk.name,
        sub: `${pk.height}m · ${pk.region}`,
        action: () => { ensureMode("hk", { skipViewportReset: true }).then(() => openPeakDetail(pk, true)); }
      });
    }
  });
  PEAKS_DATA.forEach(pk => {
    if (pk.hk100Id) return;
    const hay = `${pk.name || ""} ${pk.enName || ""} ${pk.trig || ""}`.toLowerCase();
    if (hay.includes(kw)) {
      hits.push({
        flag: "hk",
        tag: `標高柱${isWishlisted(pk.id) ? " ⭐" : ""}`,
        title: pk.name,
        sub: `${pk.height}m · ${pk.trig || ""}`,
        action: () => { ensureMode("hk", { skipViewportReset: true }).then(() => openPeakDetail(pk, false)); }
      });
    }
  });
  CHALLENGE_DATA.forEach(ch => {
    const hay = `${ch.name || ""} ${ch.category || ""} ${ch.region || ""}`.toLowerCase();
    if (hay.includes(kw)) {
      const thLabel = (CH_THEME_META[ch.theme]?.label) || ch.category || "特色路線";
      hits.push({
        tag: `🔥 ${thLabel}${isWishlisted(ch.id) ? " ⭐" : ""}`,
        title: ch.name,
        sub: `${ch.region ? ch.region + " · " : ""}${ch.distKm} km · 難${ch.diff}★`,
        action: () => { ensureMode("hk", { skipViewportReset: true }).then(() => openRouteSheet(ch, "challenge", null, true)); }
      });
    }
  });
  TRAILS_4_DATA.forEach(tr => {
    if (String(tr.id || "").startsWith("mb_")) return;
    const tname = tr.section || tr.trailName || "";
    if (tname.toLowerCase().includes(kw)) {
      hits.push({
        tag: `🥾 官方山徑${isWishlisted(tr.id) ? " ⭐" : ""}`,
        title: tname,
        sub: `${tr.trailName || ""} · ${tr.distKm} km`,
        action: () => { ensureMode("hk", { skipViewportReset: true }).then(() => openRouteSheet(tr, "trail", null, true)); }
      });
    }
  });
  (appState.gpxLogs || []).forEach(g => {
    const gname = g.displayName || g.name || "GPX";
    const hay = `${gname} ${g.region || ""} ${g.guide || ""} ${g.transport || ""}`.toLowerCase();
    if (hay.includes(kw)) {
      hits.push({
        tag: "📍 我的 GPX",
        title: gname,
        sub: `${g.region ? g.region + " · " : ""}${Number(g.distKm || 0)} km${g.date ? " · " + g.date : ""}`,
        action: () => { openGpxById(g.id, false); }
      });
    }
  });
  JP_ALLOWED_CATS.forEach(lid => {
    const pack = JAPAN_LAYERS[lid];
    if (!pack) return;
    (pack.items || []).forEach(it => {
      if ((it.name || "").toLowerCase().includes(kw) || (it.region || "").toLowerCase().includes(kw)) {
        hits.push({
          flag: "jp",
          tag: `${pack.label}${isWishlisted(it.id) ? " ⭐" : ""}`,
          title: it.name,
          sub: `${it.region || ""}${it.height ? ` · ${it.height}m` : ""}`,
          action: () => {
            ensureMode("jp", { skipViewportReset: true }).then(() => {
              centerMapForHalfSheet(it.lat, it.lng, 12);
              openJapanPoiSheet(it);
            });
          }
        });
      }
    });
  });

  if (!hits.length) {
    window._quickSearchActions = [];
    box.innerHTML = `<div style="font-size:12px; color:#64748b; padding:12px; text-align:center;">找不到符合「${escapeHtml(rawKw)}」的項目。</div>`;
    return;
  }

  window._quickSearchActions = hits.slice(0, 40).map(h => h.action);
  box.innerHTML = hits.slice(0, 40).map((h, i) => `
    <div class="radar-item" role="button" tabindex="0" onclick="closeQuickSearchModal(); window._quickSearchActions[${i}]();" onkeydown="if(event.key==='Enter'){closeQuickSearchModal(); window._quickSearchActions[${i}]();}">
      <div>
        <span style="font-size:10.5px; font-weight:800; color:#0284c7; display:inline-flex; align-items:center;">${h.flag ? inlineFlagSvg(h.flag) : ""}${escapeHtml(h.tag)}</span>
        <div style="font-weight:800; font-size:13px;">${escapeHtml(h.title)}</div>
      </div>
      <div style="font-size:11px; color:#64748b; text-align:right;">${escapeHtml(h.sub)}</div>
    </div>
  `).join("");
}

/**
 * 14. 📍 實時定位、緊急求救座標與 5km 山峰方位雷達
 */
let lastKnownPos = null;

function formatDms(deg, isLat) {
  const dir = isLat ? (deg >= 0 ? "N" : "S") : (deg >= 0 ? "E" : "W");
  const abs = Math.abs(deg);
  const d = Math.floor(abs);
  const minFloat = (abs - d) * 60;
  const m = Math.floor(minFloat);
  const s = ((minFloat - m) * 60).toFixed(1);
  return `${d}°${String(m).padStart(2, "0")}'${String(s).padStart(4, "0")}"${dir}`;
}

function getBearingLabel(lat1, lon1, lat2, lon2) {
  const rad = Math.PI / 180;
  const dLon = (lon2 - lon1) * rad;
  const y = Math.sin(dLon) * Math.cos(lat2 * rad);
  const x = Math.cos(lat1 * rad) * Math.sin(lat2 * rad) - Math.sin(lat1 * rad) * Math.cos(lat2 * rad) * Math.cos(dLon);
  const brng = (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  const dirs = ["正北", "東北", "正東", "東南", "正南", "西南", "正西", "西北"];
  return `${dirs[Math.round(brng / 45) % 8]} (${Math.round(brng)}°)`;
}

function locateAndOpenSos() {
  document.getElementById("sos-modal").classList.add("open");
  ensureHkCoreDataLoaded();
  ensureSecondaryHkDataLoaded();
  if (!navigator.geolocation) {
    document.getElementById("sos-coords-text").textContent = "瀏覽器不支援 GPS";
    document.getElementById("sos-accuracy-text").textContent = "不可用";
    return;
  }
  document.getElementById("sos-accuracy-text").textContent = "定位中...";
  navigator.geolocation.getCurrentPosition(pos => {
    const { latitude, longitude, altitude, accuracy } = pos.coords;
    lastKnownPos = { lat: latitude, lng: longitude, alt: altitude, acc: accuracy };

    layers.userLoc.clearLayers();
    if (accuracy && accuracy < 500) {
      L.circle([latitude, longitude], { radius: accuracy, color: "#3b82f6", fillColor: "#3b82f6", fillOpacity: 0.12, weight: 1 }).addTo(layers.userLoc);
    }
    L.circleMarker([latitude, longitude], { radius: 8, color: "#fff", fillColor: "#2563eb", fillOpacity: 1, weight: 2.5 })
      .bindPopup(`📍 你的目前位置${altitude ? `<br>海拔約 ${Math.round(altitude)} m` : ""}`)
      .addTo(layers.userLoc);
    map.flyTo([latitude, longitude], Math.max(map.getZoom(), 14));

    document.getElementById("sos-accuracy-text").textContent = accuracy ? `精準度 ±${Math.round(accuracy)} 米` : "GPS 已鎖定";
    document.getElementById("sos-coords-text").textContent = `${latitude.toFixed(5)}°N, ${longitude.toFixed(5)}°E`;
    document.getElementById("sos-dms-text").textContent = `${formatDms(latitude, true)}  ${formatDms(longitude, false)}`;

    let nearestPost = null, minPostDist = 800;
    POSTS_DATA.forEach(pt => {
      const d = getDistanceMeters(latitude, longitude, pt.lat, pt.lng);
      if (d < minPostDist) { minPostDist = d; nearestPost = pt; }
    });

    document.getElementById("sos-nearest-post").textContent = nearestPost
      ? `📍 最近標距柱：${nearestPost.trailName} ${nearestPost.id}（距離約 ${Math.round(minPostDist)} 米）`
      : `📍 附近 800 米內無遠足徑標距柱${altitude ? ` · 海拔約 ${Math.round(altitude)} m` : ""}`;

    const nearby = HK100_DATA.map(pk => ({
      ...pk,
      distM: getDistanceMeters(latitude, longitude, pk.lat, pk.lng),
      bearing: getBearingLabel(latitude, longitude, pk.lat, pk.lng)
    })).filter(p => p.distM <= 5000).sort((a, b) => a.distM - b.distM);

    document.getElementById("nearby-peaks-radar").innerHTML = nearby.length
      ? nearby.map(p => `
          <div class="radar-item" onclick="openPeakById('${escapeHtml(p.id)}', true)">
            <div><strong>${escapeHtml(p.name)}</strong> (${p.height}m)</div>
            <div style="color:#0284c7; font-weight:700;">${escapeHtml(p.bearing)} · ${(p.distM / 1000).toFixed(2)} km</div>
          </div>
        `).join("")
      : `<div style="font-size:12px; color:#64748b; padding:8px;">方圓 5 公里內暫無香港百登山峰。</div>`;
  }, err => {
    const msg = err && err.code === 1 ? "請開啟瀏覽器定位權限" : "無法取得 GPS 訊號（請移至開揚處重試）";
    document.getElementById("sos-coords-text").textContent = msg;
    document.getElementById("sos-accuracy-text").textContent = "定位失敗";
  }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 10000 });
}

function closeSosModal() { document.getElementById("sos-modal").classList.remove("open"); }

async function copySosMessage() {
  if (!lastKnownPos) return showToast("尚未取得 GPS 座標，請稍候再試。", "warn");
  const postTxt = document.getElementById("sos-nearest-post").textContent;
  const dmsTxt = document.getElementById("sos-dms-text").textContent;
  const msg = `【山野緊急求助定位】\n十進制座標：${lastKnownPos.lat.toFixed(5)}, ${lastKnownPos.lng.toFixed(5)}\n度分秒座標：${dmsTxt}\n${postTxt}\nGoogle地圖：https://maps.google.com/?q=${lastKnownPos.lat},${lastKnownPos.lng}`;
  const ok = await copyTextWithFallback(msg);
  if (ok) showToast("✅ 已複製緊急求助座標短訊！可直接貼上發送。", "success", 3800);
  else showToast("無法自動複製，請手動截圖座標。", "warn");
}

function locateUser() {
  if (!lastKnownPos) return locateAndOpenSos();
  map.flyTo([lastKnownPos.lat, lastKnownPos.lng], 15);
}

/**
 * 15. 名冊總表與個人足跡統計儀表板
 */
let currentRosterTab = "hk100";
let currentJapanSubtab = "hyaku";
let currentTrailSubtab = "all";
let currentChallengeSubtab = "all";

function openRosterModal(preferredTab = null) {
  const tab = preferredTab || (appMode === "jp" ? "jp" : (currentRosterTab === "jp" ? "hk100" : currentRosterTab));
  switchRosterTab(tab);
  const modal = document.getElementById("roster-modal");
  if (modal) modal.classList.add("open");
}

function closeRosterModal() {
  document.getElementById("roster-modal").classList.remove("open");
}

function renderProgressBanner(elId, title, done, total, extraText = "", flagRegion = "") {
  const el = document.getElementById(elId);
  if (!el) return;
  const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
  el.innerHTML = `
    <div style="flex:1; min-width:180px;">
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <strong style="display:inline-flex; align-items:center;">${flagRegion ? inlineFlagSvg(flagRegion) : ""}${escapeHtml(title)}</strong>
        <span style="color:#059669; font-weight:800;">${done} / ${total} (${pct}%)</span>
      </div>
      <div class="roster-prog-bar"><div class="roster-prog-fill" style="width:${pct}%;"></div></div>
    </div>
    ${extraText ? `<div style="font-size:11px; color:#4b5e55; font-weight:700;">${escapeHtml(extraText)}</div>` : ""}
  `;
}

function switchRosterTab(tab) {
  currentRosterTab = tab;
  const pages = ["stats", "hk100", "trig", "trail", "challenge", "jp", "gpx"];
  pages.forEach(t => {
    const page = document.getElementById("roster-page-" + t);
    if (page) page.style.display = tab === t ? "block" : "none";
    const btn = document.getElementById("roster-tab-" + t);
    if (btn) {
      btn.className = tab === t ? "btn btn-primary" : "btn";
      btn.setAttribute("aria-selected", tab === t ? "true" : "false");
    }
  });
  const titles = {
    stats: "📊 個人山野足跡統計總覽",
    hk100: `📋 香港百登（${HK100_DATA.length || 100}座）`,
    trig: `📐 標高柱（全港 ${PEAKS_DATA.length || 210}座）`,
    trail: "🥾 官方山徑（遠足徑・古道・郊遊徑）",
    challenge: `🔥 特色路線（${CHALLENGE_DATA.length || 45}條）`,
    jp: `${inlineFlagSvg("jp")}日本名山・名城・名湯`,
    gpx: "📁 GPX 軌跡與紀錄備份"
  };
  const titleEl = document.getElementById("roster-modal-title");
  if (titleEl) {
    if (tab === "jp") titleEl.innerHTML = titles.jp;
    else titleEl.textContent = titles[tab] || "名冊";
  }

  if (tab === "stats") {
    Promise.all([ensureHkCoreDataLoaded(), ensureSecondaryHkDataLoaded(), ensureJapanLayersLoaded()])
      .then(() => { if (currentRosterTab === "stats") renderStatsRoster(); });
    renderStatsRoster();
  } else if (tab === "hk100") {
    ensureHkCoreDataLoaded().then(() => { if (currentRosterTab === "hk100") renderRosterTable(); });
    renderRosterTable();
  } else if (tab === "trig") {
    ensureSecondaryHkDataLoaded().then(() => { if (currentRosterTab === "trig") renderTrigRoster(); });
    renderTrigRoster();
  } else if (tab === "challenge") {
    ensureHkCoreDataLoaded().then(() => { if (currentRosterTab === "challenge") renderChallengeRoster(); });
    renderChallengeRoster();
  } else if (tab === "trail") {
    Promise.all([ensureHkCoreDataLoaded(), ensureCountryTrailsLoaded()])
      .then(() => { if (currentRosterTab === "trail") renderTrailRoster(); });
    renderTrailRoster();
  } else if (tab === "gpx") renderGpxRoster();
  else if (tab === "jp") {
    ensureJapanLayersLoaded().then(() => { if (currentRosterTab === "jp") switchJapanRosterSubtab(currentJapanSubtab); });
  }
}

function jumpToHk100Region(region) {
  const sel = document.getElementById("roster-region");
  if (sel) sel.value = region;
  switchRosterTab("hk100");
}

function renderStatsRoster() {
  const grid = document.getElementById("stats-summary-grid");
  const regBox = document.getElementById("stats-region-bars");
  if (!grid || !regBox) return;

  const done100 = HK100_DATA.filter(p => isPeakDone(p.id)).length;
  const total100 = HK100_DATA.length || 100;
  const doneTrig = PEAKS_DATA.filter(p => isPeakDone(p.id) || (p.hk100Id && isPeakDone(p.hk100Id))).length;
  const totalTrig = PEAKS_DATA.length || 210;
  const major4All = TRAILS_4_DATA.filter(tr => ["maclehose", "wilson", "lantau", "hktrail"].includes(tr.trailGroup));
  const major4Done = major4All.filter(tr => appState.completedTrails.includes(tr.id)).length;
  const doneCh = CHALLENGE_DATA.filter(c => appState.completedChallenges.includes(c.id)).length;
  const totalCh = CHALLENGE_DATA.length || 45;
  const totalJp = JP_ALLOWED_CATS.reduce((acc, k) => acc + ((JAPAN_LAYERS[k]?.items || []).length), 0) || 501;
  const doneJp = JP_ALLOWED_CATS.reduce((acc, k) => acc + ((JAPAN_LAYERS[k]?.items || []).filter(it => isPeakDone(it.id)).length), 0);
  const gpxLogs = appState.gpxLogs || [];
  const totalGpxKm = gpxLogs.reduce((s, g) => s + (Number(g.distKm) || 0), 0);
  const wishCount = (appState.wishlist || []).length;

  const pct = (d, t) => t > 0 ? Math.round((d / t) * 100) : 0;

  grid.innerHTML = `
    <div class="stat-card" style="cursor:pointer;" onclick="switchRosterTab('hk100')">
      <div class="stat-card-label">🏔️ 香港百登</div>
      <div class="stat-card-val">${done100} / ${total100}</div>
      <div class="stat-card-sub">完成 ${pct(done100, total100)}%</div>
    </div>
    <div class="stat-card" style="cursor:pointer;" onclick="switchRosterTab('trig')">
      <div class="stat-card-label">📐 標高柱</div>
      <div class="stat-card-val">${doneTrig} / ${totalTrig}</div>
      <div class="stat-card-sub">完成 ${pct(doneTrig, totalTrig)}%</div>
    </div>
    <div class="stat-card" style="cursor:pointer;" onclick="switchRosterTab('trail')">
      <div class="stat-card-label">🥾 官方山徑（四大徑）</div>
      <div class="stat-card-val">${major4Done} / ${major4All.length || 40}</div>
      <div class="stat-card-sub">完成 ${pct(major4Done, major4All.length || 40)}%</div>
    </div>
    <div class="stat-card" style="cursor:pointer;" onclick="switchRosterTab('challenge')">
      <div class="stat-card-label">🔥 特色路線</div>
      <div class="stat-card-val">${doneCh} / ${totalCh}</div>
      <div class="stat-card-sub">完成 ${pct(doneCh, totalCh)}%</div>
    </div>
    <div class="stat-card" style="cursor:pointer;" onclick="switchRosterTab('jp')">
      <div class="stat-card-label" style="display:inline-flex;align-items:center;">${inlineFlagSvg("jp")}日本名錄</div>
      <div class="stat-card-val">${doneJp} / ${totalJp}</div>
      <div class="stat-card-sub">完成 ${pct(doneJp, totalJp)}%</div>
    </div>
    <div class="stat-card" style="cursor:pointer;" onclick="switchRosterTab('gpx')">
      <div class="stat-card-label">📂 GPX · ⭐ 想去</div>
      <div class="stat-card-val">${totalGpxKm.toFixed(1)} km</div>
      <div class="stat-card-sub">${gpxLogs.length} 條軌跡 · ${wishCount} 個想去</div>
    </div>
  `;

  regBox.innerHTML = HK_REGIONS_ORDER.map(reg => {
    const items = HK100_DATA.filter(p => cleanRegionLabel(p.region) === reg);
    const done = items.filter(p => isPeakDone(p.id)).length;
    const total = items.length;
    const p = pct(done, total);
    return `
      <div class="region-bar-row" style="cursor:pointer;" onclick="jumpToHk100Region('${escapeHtml(reg)}')" title="點擊篩選${escapeHtml(reg)}百登山峰">
        <span style="font-weight:700; color:var(--text-main);">${escapeHtml(reg)}</span>
        <div class="region-bar-track"><div class="region-bar-fill" style="width:${p}%;"></div></div>
        <span style="text-align:right; font-weight:800; color:#047857;">${done}/${total}</span>
      </div>
    `;
  }).join("");
}

const debouncedRenderRosterTable = debounce(() => renderRosterTable(), 140);
const debouncedRenderTrigRoster = debounce(() => renderTrigRoster(), 140);
const debouncedRenderChallengeRoster = debounce(() => renderChallengeRoster(), 140);
const debouncedRenderTrailRoster = debounce(() => renderTrailRoster(), 140);
const debouncedRenderJapanRoster = debounce(() => renderJapanRoster(), 140);

function renderRosterTable() {
  const done100 = HK100_DATA.filter(p => isPeakDone(p.id)).length;
  renderProgressBanner("progress-banner-hk100", "🏔️ 香港百登進度", done100, HK100_DATA.length || 100);
  const kw = (document.getElementById("roster-search")?.value || "").trim().toLowerCase();
  const reg = document.getElementById("roster-region")?.value || "all";
  const st = document.getElementById("roster-status")?.value || "all";
  const sort = document.getElementById("roster-sort")?.value || "height_desc";

  const list = HK100_DATA.filter(pk => {
    const done = isPeakDone(pk.id);
    if (kw) {
      const pairedTrig = PEAKS_DATA.find(t => t.hk100Id === pk.id);
      const hay = `${pk.name || ""} ${pk.note || ""} ${pk.routeDesc || ""} ${pairedTrig?.enName || ""}`.toLowerCase();
      if (!hay.includes(kw)) return false;
    }
    if (!matchRegionStrict(pk.region, reg)) return false;
    if (st === "wishlist" && !isWishlisted(pk.id)) return false;
    if (st === "done" && !done) return false;
    if (st === "undone" && done) return false;
    return true;
  }).sort((a, b) => {
    if (sort === "height_desc") return b.height - a.height;
    if (sort === "height_asc") return a.height - b.height;
    if (sort === "diff_desc") return b.diff - a.diff;
    return 0;
  });

  const tb = document.getElementById("roster-tbody");
  if (!list.length) {
    tb.innerHTML = `<tr><td colspan="6" style="text-align:center;color:#76887f;padding:18px;">找不到符合條件的山峰</td></tr>`;
    return;
  }
  tb.innerHTML = list.map(pk => {
    const dates = appState.climbDates[pk.id] || [];
    const done = dates.length > 0;
    const wish = isWishlisted(pk.id);
    return `
      <tr class="roster-row" onclick="openPeakById('${escapeHtml(pk.id)}', true)">
        <td>${done ? "✅" : "⬜"}</td>
        <td><strong>${escapeHtml(pk.name)}</strong>${wish ? `<span class="wish-star-inline" title="想去清單">⭐</span>` : ""}</td>
        <td class="num-cell">${pk.height} m</td>
        <td style="font-size:11px; color:#64748b; white-space:nowrap;">${escapeHtml(cleanRegionLabel(pk.region) || "--")}</td>
        <td class="num-cell" style="font-size:11px;">難${pk.diff}★/景${pk.scenery}★</td>
        <td class="num-cell" style="font-size:11px; color:#059669; font-weight:700;">${escapeHtml(dates[0] || "--")}</td>
      </tr>
    `;
  }).join("");
}

function renderTrigRoster() {
  const doneTrig = PEAKS_DATA.filter(p => isPeakDone(p.id) || (p.hk100Id && isPeakDone(p.hk100Id))).length;
  renderProgressBanner("progress-banner-trig", "📐 標高柱進度", doneTrig, PEAKS_DATA.length || 210);
  const tb = document.getElementById("roster-trig-tbody");
  if (!tb) return;
  if (!PEAKS_DATA.length && !secondaryHkLoaded) {
    tb.innerHTML = `<tr><td colspan="6" style="text-align:center;color:#76887f;padding:18px;">正在載入 210 座標高柱資料...</td></tr>`;
    return;
  }
  const kw = (document.getElementById("trig-roster-search")?.value || "").trim().toLowerCase();
  const reg = document.getElementById("trig-roster-region")?.value || "all";
  const st = document.getElementById("trig-roster-status")?.value || "all";

  const list = PEAKS_DATA.filter(pk => {
    const done = isPeakDone(pk.id) || (pk.hk100Id && isPeakDone(pk.hk100Id));
    const wish = isWishlisted(pk.id) || (pk.hk100Id && isWishlisted(pk.hk100Id));
    const hay = `${pk.name || ""} ${pk.enName || ""} ${pk.trig || ""} ${pk.range || ""}`.toLowerCase();
    if (kw && !hay.includes(kw)) return false;
    if (!matchRegionStrict(pk.region, reg)) return false;
    if (st === "wishlist" && !wish) return false;
    if (st === "done" && !done) return false;
    if (st === "undone" && done) return false;
    return true;
  }).sort((a, b) => (b.height || 0) - (a.height || 0));

  if (!list.length) {
    tb.innerHTML = `<tr><td colspan="6" style="text-align:center;color:#76887f;padding:18px;">找不到符合條件的標高柱</td></tr>`;
    return;
  }
  tb.innerHTML = list.map(pk => {
    const dates = appState.climbDates[pk.id] || (pk.hk100Id ? appState.climbDates[pk.hk100Id] : []) || [];
    const done = dates.length > 0;
    const wish = isWishlisted(pk.id) || (pk.hk100Id && isWishlisted(pk.hk100Id));
    return `
      <tr class="roster-row" onclick="openPeakById('${escapeHtml(pk.id)}', false)">
        <td>${done ? "✅" : "⬜"}</td>
        <td><strong>${escapeHtml(pk.name)}</strong>${wish ? `<span class="wish-star-inline" title="想去清單">⭐</span>` : ""}${pk.enName ? `<div style="font-size:10px;color:#475569;">${escapeHtml(pk.enName)}</div>` : ""}</td>
        <td class="num-cell">${pk.height} m</td>
        <td style="font-size:11px; color:#475569; white-space:nowrap;">${escapeHtml(cleanRegionLabel(pk.region) || "--")}</td>
        <td class="num-cell" style="font-size:11px; font-family:monospace;">${escapeHtml(pk.trig || "--")}</td>
        <td class="num-cell" style="font-size:11px; color:#059669; font-weight:700;">${escapeHtml(dates[0] || "--")}</td>
      </tr>
    `;
  }).join("");
}

function switchChallengeSubtab(subtab) {
  currentChallengeSubtab = subtab;
  document.querySelectorAll("#challenge-subtabs-bar .jp-subtab-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.chtab === subtab);
  });
  renderChallengeRoster();
}

function renderChallengeRoster() {
  const doneCh = CHALLENGE_DATA.filter(c => appState.completedChallenges.includes(c.id)).length;
  const subLabel = currentChallengeSubtab === "all" ? "🔥 特色路線進度" : `🔥 ${CH_THEME_META[currentChallengeSubtab]?.label || "特色路線"}進度`;
  const scopeList = currentChallengeSubtab === "all"
    ? CHALLENGE_DATA
    : CHALLENGE_DATA.filter(c => (c.theme || "ridge") === currentChallengeSubtab);
  const scopeDone = scopeList.filter(c => appState.completedChallenges.includes(c.id)).length;
  renderProgressBanner("progress-banner-challenge", subLabel, scopeDone, scopeList.length || (currentChallengeSubtab === "all" ? 45 : 0), currentChallengeSubtab === "all" ? "" : `特色總計：${doneCh}/${CHALLENGE_DATA.length || 45}`);

  const kw = (document.getElementById("challenge-roster-search")?.value || "").trim().toLowerCase();
  const reg = document.getElementById("challenge-roster-region")?.value || "all";
  const st = document.getElementById("challenge-roster-status")?.value || "all";
  const sort = document.getElementById("challenge-roster-sort")?.value || "dist_desc";

  const list = scopeList.filter(ch => {
    const done = appState.completedChallenges.includes(ch.id);
    if (kw && !`${ch.name || ""} ${ch.category || ""} ${ch.region || ""}`.toLowerCase().includes(kw)) return false;
    if (reg !== "all" && !matchRegionStrict(ch.region, reg)) return false;
    if (st === "wishlist" && !isWishlisted(ch.id)) return false;
    if (st === "done" && !done) return false;
    if (st === "undone" && done) return false;
    return true;
  }).sort((a, b) => {
    if (sort === "dist_desc") return (b.distKm || 0) - (a.distKm || 0);
    if (sort === "dist_asc") return (a.distKm || 0) - (b.distKm || 0);
    if (sort === "diff_desc") return (b.diff || 0) - (a.diff || 0);
    return 0;
  });

  const tb = document.getElementById("roster-challenge-tbody");
  if (!list.length) {
    tb.innerHTML = `<tr><td colspan="6" style="text-align:center;color:#76887f;padding:18px;">找不到符合條件的特色路線</td></tr>`;
    return;
  }
  tb.innerHTML = list.map(ch => {
    const done = appState.completedChallenges.includes(ch.id);
    const wish = isWishlisted(ch.id);
    const meta = CH_THEME_META[ch.theme] || CH_THEME_META.ridge;
    const scVal = isFinite(Number(ch.scenery)) ? `${Number(ch.scenery).toFixed(1)}★` : "--";
    return `
      <tr class="roster-row" onclick="openRouteById('${escapeHtml(ch.id)}', 'challenge')">
        <td>${done ? "✅" : "⬜"}</td>
        <td>
          <div>
            <span class="trail-cat-pill" style="background:${meta.color}18; color:${meta.color};">${escapeHtml(meta.label)}</span>
            <strong>${escapeHtml(ch.name)}</strong>${wish ? `<span class="wish-star-inline" title="想去清單">⭐</span>` : ""}
          </div>
          ${ch.region ? `<div style="font-size:10.5px; color:#64748b; margin-top:2px;">${escapeHtml(ch.region)}</div>` : ""}
        </td>
        <td class="num-cell">${ch.distKm} km</td>
        <td class="num-cell">${ch.diff}★</td>
        <td class="num-cell">${scVal}</td>
        <td class="num-cell">${formatDuration(ch.estHours || 3)}</td>
      </tr>
    `;
  }).join("");
}

function classifyTrailDetail(tr) {
  const grp = tr.trailGroup || "country";
  const id = String(tr.id || "");
  const name = String(tr.trailName || tr.section || "");
  if (["maclehose", "wilson", "lantau", "hktrail"].includes(grp)) {
    const orderMap = { maclehose: 1, wilson: 2, lantau: 3, hktrail: 4 };
    const m = String(tr.section || "").match(/第\s*(\d+)\s*段/);
    const stageNum = m ? parseInt(m[1], 10) : 99;
    return { mainTab: "major4", subType: grp, label: tr.trailName || "四大遠足徑", rank: orderMap[grp] * 100 + stageNum };
  }
  if (grp === "ancient" || name.includes("古道")) return { mainTab: "ancient", subType: "ancient", label: "歷史古道", rank: 500 };
  if (id.startsWith("cty_") || name.includes("郊遊徑")) return { mainTab: "country_trail", subType: "country_trail", label: "郊遊徑", rank: 600 };
  if (id.startsWith("nat_") || name.includes("自然教育徑") || name.includes("自然步道")) return { mainTab: "nature_family", subType: "nature", label: "自然教育徑", rank: 700 };
  if (id.startsWith("fmy_") || name.includes("家樂徑")) return { mainTab: "nature_family", subType: "family", label: "家樂徑", rank: 750 };
  if (id.startsWith("tre_") || name.includes("樹木研習徑")) return { mainTab: "nature_family", subType: "tree", label: "樹木研習徑", rank: 780 };
  return { mainTab: "special_other", subType: "other", label: "地質／畔塘／其他", rank: 850 };
}

function switchTrailSubtab(subtab) {
  currentTrailSubtab = subtab;
  document.querySelectorAll("#trail-subtabs-bar .jp-subtab-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.trtab === subtab);
  });
  const grpSel = document.getElementById("trail-roster-group");
  if (grpSel) grpSel.value = "all";
  renderTrailRoster();
}

function renderTrailRoster() {
  const kw = (document.getElementById("trail-roster-search")?.value || "").trim().toLowerCase();
  const grp = document.getElementById("trail-roster-group")?.value || "all";
  const st = document.getElementById("trail-roster-status")?.value || "all";
  const sort = document.getElementById("trail-roster-sort")?.value || "smart";

  const validAll = TRAILS_4_DATA.filter(tr => !String(tr.id || "").startsWith("mb_") && !String(tr.trailName || "").includes("越野單車"));
  const doneTotal = validAll.filter(tr => appState.completedTrails.includes(tr.id)).length;
  const major4All = validAll.filter(tr => ["maclehose", "wilson", "lantau", "hktrail"].includes(tr.trailGroup));
  const major4Done = major4All.filter(tr => appState.completedTrails.includes(tr.id)).length;
  renderProgressBanner("progress-banner-trail", "🥾 官方山徑總進度", doneTotal, validAll.length || 174, `四大遠足徑：${major4Done}/${major4All.length || 40} 段`);

  const list = validAll.filter(tr => {
    const meta = classifyTrailDetail(tr);
    if (currentTrailSubtab !== "all" && meta.mainTab !== currentTrailSubtab) return false;
    if (grp !== "all" && meta.subType !== grp) return false;
    if (kw && !`${tr.section || ""} ${tr.trailName || ""}`.toLowerCase().includes(kw)) return false;
    const done = appState.completedTrails.includes(tr.id);
    if (st === "wishlist" && !isWishlisted(tr.id)) return false;
    if (st === "done" && !done) return false;
    if (st === "undone" && done) return false;
    return true;
  }).sort((a, b) => {
    if (sort === "smart") {
      const ma = classifyTrailDetail(a), mb = classifyTrailDetail(b);
      if (ma.rank !== mb.rank) return ma.rank - mb.rank;
      return (a.section || a.trailName || "").localeCompare(b.section || b.trailName || "", "zh-HK");
    }
    if (sort === "dist_desc") return (b.distKm || 0) - (a.distKm || 0);
    if (sort === "dist_asc") return (a.distKm || 0) - (b.distKm || 0);
    if (sort === "diff_desc") return (b.diff || 0) - (a.diff || 0);
    if (sort === "name") return (a.section || a.trailName || "").localeCompare(b.section || b.trailName || "", "zh-HK");
    return 0;
  });

  const tb = document.getElementById("roster-trail-tbody");
  if (!list.length) {
    tb.innerHTML = `<tr><td colspan="5" style="text-align:center;color:#76887f;padding:18px;">${!countryTrailsLoaded ? "正在載入郊遊徑與古道資料..." : "找不到符合條件的官方山徑"}</td></tr>`;
    return;
  }
  tb.innerHTML = list.map(tr => {
    const done = appState.completedTrails.includes(tr.id);
    const wish = isWishlisted(tr.id);
    const meta = classifyTrailDetail(tr);
    const estH = tr.estHours !== undefined ? tr.estHours : Number((tr.distKm / 3.2).toFixed(2));
    const mainTitle = tr.section || tr.trailName;
    return `
      <tr class="roster-row" onclick="openRouteById('${escapeHtml(tr.id)}', 'trail')">
        <td>${done ? "✅" : "⬜"}</td>
        <td><div><span class="trail-cat-pill">${escapeHtml(meta.label)}</span><strong>${escapeHtml(mainTitle)}</strong>${wish ? `<span class="wish-star-inline" title="想去清單">⭐</span>` : ""}</div></td>
        <td class="num-cell">${tr.distKm} km</td>
        <td class="num-cell">${tr.diff}★</td>
        <td class="num-cell">${formatDuration(estH)}</td>
      </tr>
    `;
  }).join("");
}

function switchJapanRosterSubtab(subtab) {
  currentJapanSubtab = subtab;
  document.querySelectorAll("#jp-subtabs-bar .jp-subtab-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.jptab === subtab);
  });
  const heightHdr = document.getElementById("jp-col-height-hdr");
  if (heightHdr) {
    heightHdr.textContent = (subtab === "shiro" || subtab === "onsen") ? "分類" : "標高";
  }
  renderJapanRoster();
}

function renderJapanRoster() {
  const tbody = document.getElementById("roster-jp-tbody");
  if (!tbody) return;
  const pack = (JAPAN_LAYERS || {})[currentJapanSubtab];
  if (pack && Array.isArray(pack.items)) {
    const doneSub = pack.items.filter(it => isPeakDone(it.id)).length;
    const totalJpAll = JP_ALLOWED_CATS.reduce((acc, k) => acc + ((JAPAN_LAYERS[k]?.items || []).length), 0);
    const doneJpAll = JP_ALLOWED_CATS.reduce((acc, k) => acc + ((JAPAN_LAYERS[k]?.items || []).filter(it => isPeakDone(it.id)).length), 0);
    renderProgressBanner("progress-banner-jp", `${pack.label}進度`, doneSub, pack.items.length, `日本總計：${doneJpAll}/${totalJpAll}`, "jp");
  }
  if (!pack || !Array.isArray(pack.items)) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:#76887f;padding:16px;">資料載入中...</td></tr>`;
    return;
  }
  const kw = (document.getElementById("jp-roster-search")?.value || "").trim().toLowerCase();
  const st = document.getElementById("jp-roster-status")?.value || "all";
  const isPeakCat = ["hyaku", "nihyaku", "sanbyaku"].includes(currentJapanSubtab);

  const list = pack.items.filter(pk => {
    const done = isPeakDone(pk.id);
    if (kw && !`${pk.name || ""} ${pk.region || ""}`.toLowerCase().includes(kw)) return false;
    if (st === "wishlist" && !isWishlisted(pk.id)) return false;
    if (st === "done" && !done) return false;
    if (st === "undone" && done) return false;
    return true;
  });

  if (!list.length) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:#76887f;padding:18px;">找不到符合條件的日本地點</td></tr>`;
    return;
  }

  tbody.innerHTML = list.map(pk => {
    const dates = appState.climbDates[pk.id] || [];
    const done = dates.length > 0;
    const wish = isWishlisted(pk.id);
    const col5 = isPeakCat ? (pk.height ? `${pk.height} m` : "—") : (pack.label || "—");
    return `
      <tr class="roster-row" onclick="jumpToJapanItem('${escapeHtml(currentJapanSubtab)}', '${escapeHtml(pk.id)}')">
        <td>${done ? "✅" : "⬜"}</td>
        <td class="num-cell" style="font-size:11px; color:#64748b;">${pk.no}</td>
        <td><strong>${escapeHtml(pk.name)}</strong>${wish ? `<span class="wish-star-inline" title="想去清單">⭐</span>` : ""}</td>
        <td style="font-size:11px; color:#475569; white-space:nowrap;">${escapeHtml(pk.region || "—")}</td>
        <td class="num-cell" style="font-size:11.5px;">${escapeHtml(col5)}</td>
        <td class="num-cell" style="font-size:11px; color:#059669; font-weight:700;">${escapeHtml(dates[0] || "--")}</td>
      </tr>
    `;
  }).join("");
}

function jumpToJapanItem(lid, id) {
  const pack = (JAPAN_LAYERS || {})[lid];
  const found = pack && (pack.items || []).find(it => it.id === id);
  if (!found) return;
  closeRosterModal();
  ensureMode("jp", { skipViewportReset: true }).then(() => {
    centerMapForHalfSheet(found.lat, found.lng, 12);
    openJapanPoiSheet(found);
  });
}

function updateLayerGpxCount() {
  const el = document.getElementById("layer-gpx-count");
  if (el) el.textContent = String((appState.gpxLogs || []).length);
}

function renderGpxRoster() {
  const list = appState.gpxLogs || [];
  updateLayerGpxCount();

  const sumEl = document.getElementById("backup-summary-bar");
  if (sumEl) {
    const donePeaksCount = Object.values(appState.climbDates || {}).filter(arr => Array.isArray(arr) && arr.length > 0).length;
    const doneRoutesCount = (appState.completedTrails || []).length + (appState.completedChallenges || []).length;
    const overrideCount = Object.keys(appState.customOverrides || {}).length;
    const wishCount = (appState.wishlist || []).length;
    sumEl.textContent = `📦 JSON 備份涵蓋：打卡紀錄 ${donePeaksCount + doneRoutesCount} 項 · 自訂路線交通/補給/廁所 ${overrideCount} 條 · 我的 GPX ${list.length} 條 · 想去清單 ${wishCount} 項`;
  }

  const tb = document.getElementById("roster-gpx-tbody");
  if (!tb) return;
  if (!list.length) {
    tb.innerHTML = `<tr><td colspan="4" style="text-align:center;color:#76887f;padding:18px;">尚未匯入 GPX 軌跡（匯入後可直接於地圖檢視、點擊並編輯說明與補給資訊）</td></tr>`;
    return;
  }
  tb.innerHTML = list.map(g => {
    const title = g.displayName || g.name || "GPX";
    const col = g.color || "#7c3aed";
    const hasMeta = Boolean(g.guide || g.transport || g.supply || g.toilet || g.warning);
    const metaBits = [
      g.date || "",
      g.region || "",
      hasMeta ? "📝 已填寫說明／補給" : "可點 ✏️ 新增說明"
    ].filter(Boolean).join(" · ");
    return `
    <tr>
      <td><input type="checkbox" ${g.visible !== false ? "checked" : ""} onchange="toggleGpxVisible(${Number(g.id)}, this.checked)" aria-label="在地圖顯示軌跡" /></td>
      <td>
        <button type="button" class="gpx-row-title-btn" onclick="openGpxById(${Number(g.id)}, false)">
          <span class="gpx-color-dot" style="background:${escapeHtml(col)};"></span>
          <span>${escapeHtml(title)}</span>
        </button>
        <div class="gpx-row-sub">${escapeHtml(metaBits)}</div>
      </td>
      <td class="num-cell">${Number(g.distKm || 0)} km</td>
      <td>
        <div style="display:flex;gap:4px;justify-content:flex-end;">
          <button type="button" class="circle-icon-btn" style="width:28px;height:28px;font-size:12px;" onclick="openGpxById(${Number(g.id)}, true)" title="編輯說明與資訊" aria-label="編輯軌跡資訊">✏️</button>
          <button type="button" class="circle-icon-btn" style="width:28px;height:28px;font-size:12px;" onclick="deleteGpxLog(${Number(g.id)})" title="刪除軌跡" aria-label="刪除軌跡">🗑</button>
        </div>
      </td>
    </tr>
  `;
  }).join("");
}

function renameGpxLog(id, name) {
  const g = (appState.gpxLogs || []).find(x => x.id === id);
  if (g) { g.displayName = name; saveState({ skipMap: true }); renderVisibleGpxTracks(); }
}

function toggleGpxVisible(id, vis) {
  const g = (appState.gpxLogs || []).find(x => x.id === id);
  if (g) { g.visible = vis; saveState({ skipMap: true }); renderVisibleGpxTracks(); }
}

function deleteGpxLog(id) {
  appState.gpxLogs = (appState.gpxLogs || []).filter(x => Number(x.id) !== Number(id));
  if (activeItem && activeItem.type === "gpx" && Number(activeItem.data?.id) === Number(id)) {
    closeSheet();
  }
  saveState({ skipMap: true });
  renderGpxRoster();
  renderVisibleGpxTracks();
  showToast("已刪除 GPX 軌跡");
}

function renderVisibleGpxTracks() {
  layers.gpxTrack.clearLayers();
  updateLayerGpxCount();
  const masterCb = document.getElementById("toggle-my-gpx");
  if (masterCb && !masterCb.checked) {
    if (map.hasLayer(layers.gpxTrack)) map.removeLayer(layers.gpxTrack);
    return;
  }
  if (!map.hasLayer(layers.gpxTrack)) map.addLayer(layers.gpxTrack);
  (appState.gpxLogs || []).forEach(g => {
    if (g.visible === false || !g.latlngs || g.latlngs.length < 2) return;
    const col = g.color || "#7c3aed";
    const title = g.displayName || g.name || "自訂 GPX";
    // 白色底邊讓自訂 GPX 線條在地形圖及衛星圖上均清晰易讀
    L.polyline(g.latlngs, {
      pane: "hkHighlightPane",
      color: "#ffffff",
      weight: 7,
      opacity: 0.72,
      lineCap: "round",
      lineJoin: "round",
      interactive: false
    }).addTo(layers.gpxTrack);
    const line = L.polyline(g.latlngs, {
      pane: "hkHighlightPane",
      color: col,
      weight: 4,
      opacity: 0.94,
      lineCap: "round",
      lineJoin: "round"
    }).addTo(layers.gpxTrack);
    line.bindTooltip(`📍 ${escapeHtml(title)} · ${Number(g.distKm || 0)} km`, {
      sticky: true,
      direction: "top",
      className: "trail-hover-tip"
    });
    line.on("click", e => {
      if (e && e.originalEvent) L.DomEvent.stopPropagation(e);
      openGpxTrackSheet(g, e.latlng, false, false);
    });
  });
}

/**
 * 16. GPX 匯入解析（外接框預篩 + NaN 防護 + 點擊編輯說明）
 */
document.querySelectorAll(".gpx-file-input").forEach(inputEl => {
  inputEl.addEventListener("change", function(e) {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = function(evt) {
      try {
        const parser = new DOMParser();
        const xml = parser.parseFromString(evt.target.result, "text/xml");
        const trkpts = Array.from(xml.querySelectorAll("trkpt"));
        if (trkpts.length < 2) {
          showToast("GPX 檔案內沒有足夠的軌跡點。", "warn");
          return;
        }

        let totalDistMeters = 0, totalElevGain = 0;
        let startTime = null, endTime = null;
        const latlngs = [];
        const newlyUnlocked = [];
        let prevLat = null, prevLng = null, prevEle = null;

        for (let i = 0; i < trkpts.length; i++) {
          const pt = trkpts[i];
          const lat = parseFloat(pt.getAttribute("lat"));
          const lng = parseFloat(pt.getAttribute("lon"));
          if (!isFinite(lat) || !isFinite(lng)) continue;

          const eleNode = pt.querySelector("ele");
          const ele = eleNode ? parseFloat(eleNode.textContent) : 0;
          const validEle = isFinite(ele) ? ele : 0;
          const timeNode = pt.querySelector("time");
          const time = timeNode ? new Date(timeNode.textContent) : null;

          if (time && !isNaN(time)) {
            if (!startTime) startTime = time;
            endTime = time;
          }
          latlngs.push([lat, lng]);

          if (prevLat !== null) {
            totalDistMeters += getDistanceMeters(prevLat, prevLng, lat, lng);
            if (validEle > prevEle) totalElevGain += (validEle - prevEle);
          }
          prevLat = lat;
          prevLng = lng;
          prevEle = validEle;
        }

        if (latlngs.length < 2) {
          showToast("GPX 檔案內無有效座標點。", "warn");
          return;
        }

        const gpxDate = (startTime && !isNaN(startTime))
          ? startTime.toISOString().slice(0, 10)
          : new Date().toISOString().slice(0, 10);

        const hitIds = new Set();
        const recordHit = pk => {
          if (hitIds.has(pk.id)) return;
          hitIds.add(pk.id);
          if (!appState.climbDates[pk.id]) appState.climbDates[pk.id] = [];
          if (!appState.climbDates[pk.id].includes(gpxDate)) {
            appState.climbDates[pk.id].unshift(gpxDate);
            appState.climbDates[pk.id].sort().reverse();
            syncPairedPeakDates(pk.id);
            newlyUnlocked.push(pk.name);
          }
        };

        let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
        for (let i = 0; i < latlngs.length; i++) {
          const [la, ln] = latlngs[i];
          if (la < minLat) minLat = la;
          if (la > maxLat) maxLat = la;
          if (ln < minLng) minLng = ln;
          if (ln > maxLng) maxLng = ln;
        }
        const pad = 0.001;
        const candidatePeaks = ALL_PEAKS_ELEV.filter(pk =>
          pk.lat >= minLat - pad && pk.lat <= maxLat + pad &&
          pk.lng >= minLng - pad && pk.lng <= maxLng + pad
        );

        for (let i = 0; i < latlngs.length; i++) {
          const [lat, lng] = latlngs[i];
          for (let p = 0; p < candidatePeaks.length; p++) {
            const pk = candidatePeaks[p];
            if (hitIds.has(pk.id)) continue;
            if (Math.abs(lat - pk.lat) < 0.00075 && Math.abs(lng - pk.lng) < 0.00075) {
              if (getDistanceMeters(lat, lng, pk.lat, pk.lng) <= 65) recordHit(pk);
            }
          }
        }

        const distKm = totalDistMeters / 1000;
        const speedKmh = (startTime && endTime && endTime > startTime)
          ? distKm / ((endTime - startTime) / 3600000) : 0;

        const step = Math.max(1, Math.floor(latlngs.length / 400));
        const storedLatlngs = latlngs.filter((_, i) => i % step === 0 || i === latlngs.length - 1);
        const newLog = {
          id: Date.now(),
          name: file.name,
          displayName: file.name.replace(/\.gpx$/i, ""),
          date: gpxDate,
          distKm: Number(distKm.toFixed(2)),
          elevGain: Math.round(totalElevGain),
          speedKmh: Number(speedKmh.toFixed(2)),
          color: "#7c3aed",
          region: "",
          diff: "",
          guide: "",
          transport: "",
          supply: "",
          toilet: "",
          warning: "",
          latlngs: storedLatlngs,
          visible: true
        };
        appState.gpxLogs = appState.gpxLogs || [];
        appState.gpxLogs.unshift(newLog);

        const masterCb = document.getElementById("toggle-my-gpx");
        if (masterCb && !masterCb.checked) {
          masterCb.checked = true;
          saveHkLayerPreferences();
        }

        saveState({ peaksOnly: true });
        renderGpxRoster();
        renderVisibleGpxTracks();
        closeRosterModal();
        openGpxTrackSheet(newLog, null, true, false);

        const uniqueHits = [...new Set(newlyUnlocked)];
        showToast(
          `✅ GPX 匯入完成（${gpxDate} · ${distKm.toFixed(1)} km）\n可隨時點軌跡編輯說明、顏色與補給資訊` +
          (uniqueHits.length ? `\n🏔️ 自動解鎖：${uniqueHits.join("、")}` : ""),
          "success",
          5200
        );
      } catch (_) {
        showToast("解析 GPX 檔案失敗，請確認檔案格式正確。", "error");
      }
      e.target.value = "";
    };
    reader.readAsText(file);
  });
});

/**
 * 17. 頂部品牌卡進度條、JSON 備份還原與 Service Worker
 */
function updateDashboard() {
  const logoBtn = document.getElementById("brand-logo-btn");
  if (!logoBtn) return;
  if (appMode === "jp") {
    const totalJp = JP_ALLOWED_CATS.reduce((acc, k) => acc + ((JAPAN_LAYERS[k]?.items || []).length), 0) || 501;
    const doneJp = JP_ALLOWED_CATS.reduce((acc, k) => acc + ((JAPAN_LAYERS[k]?.items || []).filter(it => isPeakDone(it.id)).length), 0);
    logoBtn.title = `日本名山城湯 ${doneJp}/${totalJp} · 點擊檢視足跡統計`;
  } else {
    const totalHk = HK100_DATA.length || 100;
    const doneHk = HK100_DATA.filter(p => isPeakDone(p.id)).length;
    logoBtn.title = `香港百登 ${doneHk}/${totalHk} · 點擊檢視足跡統計`;
  }
}

function exportBackup() {
  const done100 = HK100_DATA.filter(p => isPeakDone(p.id)).length;
  const doneJp = Object.keys(appState.climbDates || {}).filter(k => k.startsWith("jp_") && isPeakDone(k)).length;
  const ovCount = Object.keys(appState.customOverrides || {}).length;
  const gpxCount = (appState.gpxLogs || []).length;
  const ymd = new Date().toISOString().slice(0, 10);
  downloadBlob(
    JSON.stringify(appState, null, 2),
    "application/json",
    `TrailJournal_HK100-${done100}_JP-${doneJp}_${ymd}.json`
  );
  showToast(`⬇️ 已匯出完整備份（含 ${ovCount} 條自訂補給／廁所、${gpxCount} 條個人 GPX）`, "success", 4200);
}

document.getElementById("restore-input").addEventListener("change", function(e) {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = function(evt) {
    try {
      const parsed = JSON.parse(evt.target.result);
      appState = Object.assign(defaultAppState(), parsed);
      if (!Array.isArray(appState.wishlist)) appState.wishlist = [];
      if (!appState.customOverrides || typeof appState.customOverrides !== "object") appState.customOverrides = {};
      if (!Array.isArray(appState.gpxLogs)) appState.gpxLogs = [];
      applyCustomOverrides();
      saveState();
      renderSavedPlansUI();
      renderVisibleGpxTracks();
      renderGpxRoster();
      const ovCount = Object.keys(appState.customOverrides).length;
      const gpxCount = appState.gpxLogs.length;
      showToast(`✅ 備份還原成功！（已恢復 ${ovCount} 條自訂補給／廁所、${gpxCount} 條 GPX）`, "success", 4200);
    } catch (_) {
      showToast("讀取 JSON 備份檔失敗。", "error");
    }
    e.target.value = "";
  };
  reader.readAsText(file);
});

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

/**
 * 18. 香港／日本模式切換（右下角向量 SVG 國旗鍵控制 + 獨立 Pane / 新建 Canvas Renderer，確保反覆切換 100% 可點）
 */
async function ensureMode(targetMode, opts = {}) {
  if (appMode !== targetMode) {
    saveCurrentModeViewport(appMode);
    appMode = targetMode;
    localStorage.setItem("hk_atlas_mode", targetMode);
    if (targetMode === "jp") await ensureJapanLayersLoaded();
    else await ensureHkCoreDataLoaded();
    applyAppMode(opts);
    if (targetMode === "hk" && !secondaryHkLoaded) {
      setTimeout(() => ensureSecondaryHkDataLoaded(), 350);
    }
  } else if (targetMode === "jp" && !japanLayersLoaded) {
    await ensureJapanLayersLoaded();
    renderJapanLayers();
  } else if (targetMode === "hk" && !hkCoreLoaded) {
    await ensureHkCoreDataLoaded();
    renderAllLayers();
  }
}

async function toggleAppMode() {
  const nextMode = appMode === "hk" ? "jp" : "hk";
  closeSheet();
  await ensureMode(nextMode, { skipViewportReset: false });
  showToast(nextMode === "jp" ? "已切換至日本模式" : "已切換回香港模式", "info", 1800);
}

function updateBasemapOptionsForMode() {
  const sel = document.getElementById("basemap-select");
  if (!sel) return;
  if (appMode === "jp") {
    const allowed = ["gsi_std", "gsi_pale", "opentopo_world", "osm", "esri"];
    const saved = localStorage.getItem("jp_basemap");
    const chosen = allowed.includes(saved) ? saved : "gsi_std";
    sel.innerHTML = `
      <option value="gsi_std">JP 国土地理院 標準地図</option>
      <option value="gsi_pale">JP 国土地理院 淡色地図</option>
      <option value="opentopo_world">OpenTopoMap（全球）</option>
      <option value="osm">OpenStreetMap</option>
      <option value="esri">ESRI 淺色底圖</option>`;
    sel.value = chosen;
    switchBasemap(chosen, true);
  } else {
    const allowed = ["landsd_topo", "landsd_imagery", "opentopo_contour", "esri"];
    const saved = localStorage.getItem("hk_basemap");
    const chosen = allowed.includes(saved) ? saved : "landsd_topo";
    sel.innerHTML = `
      <option value="landsd_topo">HK 香港地政總署・地形圖</option>
      <option value="landsd_imagery">HK 香港地政總署・影像圖</option>
      <option value="opentopo_contour">OpenTopoMap（含香港標籤）</option>
      <option value="esri">ESRI 淺色底圖</option>`;
    sel.value = chosen;
    switchBasemap(chosen, true);
  }
}

function applyAppMode(opts = {}) {
  const isJp = appMode === "jp";
  suppressViewportSave = true;
  document.body.classList.toggle("mode-jp", isJp);

  const flagBtn = document.getElementById("btn-mode-flag");
  if (flagBtn) {
    flagBtn.innerHTML = getModeFlagSvg(isJp ? "hk" : "jp");
    flagBtn.title = isJp ? "切換回香港模式" : "切換至日本模式";
    flagBtn.setAttribute("aria-label", isJp ? "切換回香港模式" : "切換至日本模式");
  }

  const plannerBtn = document.getElementById("planner-toggle-btn-desk");
  if (plannerBtn) plannerBtn.style.display = isJp ? "none" : "";

  document.querySelectorAll("[data-mode-hk]").forEach(el => {
    el.style.display = isJp ? "none" : "";
  });
  document.querySelectorAll("[data-mode-jp]").forEach(el => {
    el.style.display = isJp ? "" : "none";
  });

  // 關鍵修復：先中止所有飛行／縮放動畫並暫時放寬縮放與邊界限制，避免 setMinZoom 觸發跨區動畫吃掉 setView
  try { map.stop(); } catch (_) {}
  map.setMaxBounds(null);
  map.setMinZoom(4);

  if (isJp) {
    if (plannerMode) togglePlannerMode();
    if (map.hasLayer(contourHillshadeOverlay)) map.removeLayer(contourHillshadeOverlay);
    ["maclehose", "wilson", "lantau", "hktrail", "ancient", "country", "ch_ridge", "ch_scenic", "ch_rock", "ch_cliff"].forEach(g => {
      if (layers[g]) layers[g].clearLayers();
    });
    Object.keys(layers).forEach(k => {
      if (k.startsWith("jp_") || k === "userLoc" || k === "gpxTrack") return;
      if (layers[k] && map.hasLayer(layers[k])) map.removeLayer(layers[k]);
    });
    selectedRouteLayer.clearLayers();
    if (map.hasLayer(trailCanvasRenderer)) map.removeLayer(trailCanvasRenderer);
    if (map.hasLayer(jpCanvasRenderer)) map.removeLayer(jpCanvasRenderer);

    if (!opts.skipViewportReset) {
      const vp = (savedModeViewports.jp && isJpViewport(savedModeViewports.jp.center[0], savedModeViewports.jp.center[1]))
        ? savedModeViewports.jp
        : JP_DEFAULT_VP;
      map.setView(vp.center, vp.zoom, { animate: false, reset: true });
    }
    map.setMinZoom(5);
    map.setMaxBounds(JP_MAX_BOUNDS);
    jpCanvasRenderer = L.canvas({ pane: "jpMarkersPane", padding: 0.5, tolerance: 8 }).addTo(map);
    updateBasemapOptionsForMode();
    renderJapanLayers();
    renderVisibleGpxTracks();
  } else {
    clearJapanLayersFromMap();
    if (map.hasLayer(jpCanvasRenderer)) map.removeLayer(jpCanvasRenderer);
    ["maclehose", "wilson", "lantau", "hktrail", "ancient", "country", "ch_ridge", "ch_scenic", "ch_rock", "ch_cliff"].forEach(g => {
      if (layers[g]) layers[g].clearLayers();
    });
    if (map.hasLayer(trailCanvasRenderer)) map.removeLayer(trailCanvasRenderer);

    if (!opts.skipViewportReset) {
      const vp = (savedModeViewports.hk && isHkViewport(savedModeViewports.hk.center[0], savedModeViewports.hk.center[1]))
        ? savedModeViewports.hk
        : HK_DEFAULT_VP;
      map.setView(vp.center, vp.zoom, { animate: false, reset: true });
    }
    map.setMinZoom(10);
    trailCanvasRenderer = L.canvas({ pane: "hkRoutesPane", padding: 0.5, tolerance: 14 }).addTo(map);
    updateBasemapOptionsForMode();
    const contourCb = document.getElementById("toggle-contour-overlay");
    if (contourCb && contourCb.checked) toggleContourOverlay(true, true);
    syncLayers({ skipSave: true });
    ensurePlannerLayersOnMap();
    renderAllLayers();
    renderVisibleGpxTracks();
    if (plannedPoints.length >= 2) updatePlannerUI();
  }

  requestAnimationFrame(() => {
    map.invalidateSize({ animate: false, pan: false });
    const activeRenderer = isJp ? jpCanvasRenderer : trailCanvasRenderer;
    if (activeRenderer && activeRenderer._map) {
      if (activeRenderer._update) activeRenderer._update();
      if (activeRenderer._redraw) activeRenderer._redraw();
    }
  });
  setTimeout(() => { suppressViewportSave = false; }, 220);
  updateDashboard();
}

const JP_LAYER_STYLE = {
  hyaku: { color: "#dc2626", radius: 6 },
  nihyaku: { color: "#f97316", radius: 6 },
  sanbyaku: { color: "#eab308", radius: 6 },
  shiro: { color: "#7c3aed", radius: 6 },
  onsen: { color: "#0284c7", radius: 6 }
};

function clearJapanLayersFromMap() {
  JP_ALLOWED_CATS.forEach(lid => {
    const key = "jp_" + lid;
    if (layers[key] && map.hasLayer(layers[key])) map.removeLayer(layers[key]);
    if (layers[key]) layers[key].clearLayers();
  });
}

function createJpCircleMarker(pk, lid) {
  const st = JP_LAYER_STYLE[lid] || { color: "#64748b", radius: 6 };
  const done = isPeakDone(pk.id);
  const wish = isWishlisted(pk.id);
  const isPeakCat = ["hyaku", "nihyaku", "sanbyaku"].includes(lid);
  const m = L.circleMarker([pk.lat, pk.lng], {
    pane: "jpMarkersPane",
    renderer: jpCanvasRenderer,
    radius: wish ? 7.5 : 6.5,
    color: done ? "#fef08a" : (wish ? "#fbbf24" : "#ffffff"),
    weight: (done || wish) ? 2.2 : 1.5,
    fillColor: done ? "#16a34a" : st.color,
    fillOpacity: 0.95,
    opacity: 1,
    interactive: true,
    bubblingMouseEvents: false
  });
  const tip = `${(isPeakCat && pk.height) ? `${pk.no}. ${pk.name}（${pk.height}m）` : `${pk.no}. ${pk.name}`}${wish ? " ⭐" : ""}`;
  m.bindTooltip(tip, { direction: "top", opacity: 0.95 });
  m.on("click", e => {
    if (e && e.originalEvent) L.DomEvent.stopPropagation(e.originalEvent);
    openJapanPoiSheet(pk);
  });
  return m;
}

function renderJapanLayers() {
  clearJapanLayersFromMap();
  if (appMode !== "jp") return;
  if (!map.hasLayer(jpCanvasRenderer)) jpCanvasRenderer.addTo(map);
  const data = JAPAN_LAYERS || {};
  JP_ALLOWED_CATS.forEach(lid => {
    const el = document.getElementById("jp-toggle-" + lid);
    if (el) el.checked = !!japanLayerVisibility[lid];
  });
  JP_ALLOWED_CATS.forEach(lid => {
    if (!japanLayerVisibility[lid]) return;
    const pack = data[lid];
    if (!pack || !pack.items || !pack.items.length) return;
    const key = "jp_" + lid;
    if (!layers[key]) layers[key] = L.layerGroup();
    layers[key].clearLayers();
    layers[key].addTo(map);
    pack.items.forEach(pk => {
      if (!pk || pk.lat == null || pk.lng == null) return;
      createJpCircleMarker(pk, lid).addTo(layers[key]);
    });
  });
}

function toggleJapanLayer(lid, checked) {
  if (!JP_ALLOWED_CATS.includes(lid)) return;
  japanLayerVisibility[lid] = !!checked;
  localStorage.setItem("jp_layer_vis", JSON.stringify(japanLayerVisibility));
  const key = "jp_" + lid;
  if (!checked) {
    if (layers[key] && map.hasLayer(layers[key])) map.removeLayer(layers[key]);
    if (layers[key]) layers[key].clearLayers();
    return;
  }
  const pack = (JAPAN_LAYERS || {})[lid];
  if (!pack || !pack.items) return;
  if (!map.hasLayer(jpCanvasRenderer)) jpCanvasRenderer.addTo(map);
  if (!layers[key]) layers[key] = L.layerGroup();
  layers[key].clearLayers();
  layers[key].addTo(map);
  pack.items.forEach(pk => {
    if (!pk || pk.lat == null || pk.lng == null) return;
    createJpCircleMarker(pk, lid).addTo(layers[key]);
  });
}

function toggleMyGpxMaster() {
  saveHkLayerPreferences();
  renderVisibleGpxTracks();
}

function openJapanPoiSheet(pk) {
  if (!pk) return;
  activeItem = { type: "japan", data: pk };
  selectedRouteLayer.clearLayers();
  ["route-nearest-post-banner", "custom-facility-editor", "gpx-meta-editor", "sheet-gpx-btn"].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.display = "none";
  });

  const dates = (appState.climbDates && appState.climbDates[pk.id]) || [];
  const done = dates.length > 0;
  const wishOn = isWishlisted(pk.id);
  const isPeakCat = ["hyaku", "nihyaku", "sanbyaku"].includes(pk.list);
  const validHeight = isPeakCat && pk.height;

  document.getElementById("sheet-title").textContent = pk.name || "日本地點";
  const badge = document.getElementById("sheet-badge");
  if (badge) { badge.textContent = pk.listLabel || "日本"; badge.className = "peak-badge jp"; }
  document.getElementById("sheet-subtitle").textContent = [pk.region, validHeight ? `${pk.height} m` : ""].filter(Boolean).join(" · ");
  setSheetTrustBadge("official", `✓ 日本${pk.listLabel || "精選"}名錄座標`);

  const grid = document.getElementById("meta-grid-container");
  grid.className = "meta-grid";
  ["meta-box-1", "meta-box-2", "meta-box-3", "meta-box-4"].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.display = "block";
  });

  document.getElementById("meta-1-label").textContent = validHeight ? "標高" : "地區";
  document.getElementById("meta-1-val").textContent = validHeight ? `${pk.height} m` : (pk.region || "日本");
  document.getElementById("meta-2-label").textContent = "分類";
  document.getElementById("meta-2-val").textContent = pk.listLabel || "";
  document.getElementById("meta-3-label").textContent = "編號";
  document.getElementById("meta-3-val").textContent = `No.${pk.no || ""}`;
  document.getElementById("meta-4-label").textContent = "狀態";
  document.getElementById("meta-4-val").textContent = done ? "已到訪" : "未到訪";

  document.getElementById("sheet-terrains").innerHTML = `<span class="t-tag">🇯🇵 ${escapeHtml(pk.listLabel || "")}</span>`;
  document.getElementById("sheet-body").innerHTML = `
    <div class="info-card-list">
      ${renderInfoCard("📍", "座標", `${Number(pk.lat).toFixed(5)}, ${Number(pk.lng).toFixed(5)}`)}
      ${renderInfoCard("🏷️", "分類編號", `${pk.listLabel || "—"} No.${pk.no || "—"}`)}
    </div>
    <div class="sheet-quick-links">
      <button type="button" class="quick-link-pill ${wishOn ? "wish-active" : ""}" onclick="toggleWishlist('${escapeHtml(pk.id)}', '${escapeHtml(pk.name || "")}')">${wishOn ? "⭐ 已收藏想去" : "☆ 收藏想去"}</button>
      <a class="quick-link-pill" href="https://maps.google.com/?q=${pk.lat},${pk.lng}" target="_blank" rel="noopener noreferrer">🗺️ Google Maps 位置</a>
    </div>
  `;

  renderPersonalLogBox(pk.id, true);

  const btn = document.getElementById("sheet-check-btn");
  if (btn) {
    btn.className = done ? "btn-check done" : "btn-check";
    btn.textContent = done ? "🏅 已到訪（點擊新增今日打卡）" : "✓ 標記今日已到訪";
    btn.onclick = () => {
      if (!appState.climbDates) appState.climbDates = {};
      const today = new Date().toISOString().slice(0, 10);
      if (!appState.climbDates[pk.id]) appState.climbDates[pk.id] = [];
      if (!appState.climbDates[pk.id].includes(today)) {
        appState.climbDates[pk.id].unshift(today);
        appState.climbDates[pk.id].sort().reverse();
      }
      saveState();
      openJapanPoiSheet(pk);
      showToast(`🇯🇵 已記錄今日到訪：${pk.name}`, "success");
    };
  }
  openSheetHalf();
}

/**
 * 19. 離線狀態監控 & Android/iOS PWA 安裝引導
 */
let deferredInstallPrompt = null;

function syncOfflineBanner() {
  const banner = document.getElementById("offline-banner");
  if (!banner) return;
  const offline = navigator.onLine === false;
  banner.classList.toggle("visible", offline);
}

window.addEventListener("offline", () => {
  syncOfflineBanner();
  showToast("📡 目前已離線，仍可瀏覽本機山峰與已快取地圖", "warn", 3500);
});
window.addEventListener("online", () => {
  syncOfflineBanner();
  showToast("✅ 已恢復網路連線", "success", 2200);
});
syncOfflineBanner();

window.addEventListener("beforeinstallprompt", e => {
  e.preventDefault();
  deferredInstallPrompt = e;
  const btn = document.getElementById("pwa-install-btn");
  const hint = document.getElementById("pwa-install-hint");
  if (btn) btn.style.display = "block";
  if (hint) hint.textContent = "將山遊誌安裝至手機主畫面，支援全螢幕與離線行山查圖。";
});

async function triggerPwaInstall() {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  try {
    const choice = await deferredInstallPrompt.userChoice;
    if (choice && choice.outcome === "accepted") {
      showToast("📱 已加入主畫面，之後可直接從桌面開啟！", "success");
      const box = document.getElementById("pwa-install-box");
      if (box) box.style.display = "none";
    }
  } catch (_) {}
  deferredInstallPrompt = null;
}

// 啟動載入
loadDatabases();
