// 離線快取：先回快取、背景抓新版，下次開啟就是新的。
// 改了任何檔案都要把 CACHE 版號加一，舊快取才會清掉。
const CACHE = 'bookkeeping-v27';
const FILES = ['./', 'index.html', 'app.css', 'manifest.webmanifest', 'vendor/chart.umd.js',
  'js/app.js', 'js/ui.js', 'js/db.js', 'js/ledger.js', 'js/default-categories.js', 'js/manage.js', 'js/reports.js',
  'js/import-view.js', 'js/cwmoney-import.js', 'js/statement-view.js', 'js/card-statement.js',
  'vendor/pdf.min.mjs', 'vendor/pdf.worker.min.mjs', 'icons/icon-192.png', 'icons/icon-512.png'];

// cache:'reload' 繞過瀏覽器的 HTTP 快取（GitHub Pages 給 10 分鐘），否則新版快取可能裝進舊檔
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE)
  .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
// 頁面問版號時回覆；設定頁顯示用
self.addEventListener('message', e => { if (e.data === 'version') e.source?.postMessage({ version: CACHE.replace('bookkeeping-', '') }); });
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async cache => {
    const hit = await cache.match(e.request);
    const fresh = fetch(e.request, { cache: 'no-cache' }).then(res => { if (res.ok) cache.put(e.request, res.clone()); return res; }).catch(() => hit);
    return hit || fresh;
  }));
});
