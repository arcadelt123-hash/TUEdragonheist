// 저널 그림을 구글 드라이브에서 불러오는 서비스 워커 (journal-img 스레드)
// img/drive-map.js 의 경로 → 드라이브 파일 id 표를 보고, 표에 있는 그림만 드라이브에서 받아 캐시해요.
// 표에 없는 요청은 건드리지 않아요.
importScripts('img/drive-map.js');
var DRV_CACHE = 'drive-img-v1';
// '=d'를 붙이면 드라이브가 다시 압축하지 않은 원본 그대로를 줘요 (형식만 octet-stream이라 아래에서 맞춰 줌).
var DRV_URL = function (id) { return 'https://lh3.googleusercontent.com/d/' + id + '=d'; };
var DRV_TYPE = { webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', svg: 'image/svg+xml', avif: 'image/avif' };
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k.indexOf('drive-img-') === 0 && k !== DRV_CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var r = e.request; if (r.method !== 'GET') return;
  var u = new URL(r.url); if (u.origin !== self.location.origin) return;
  var base = new URL('./', self.registration.scope).pathname;
  if (u.pathname.indexOf(base) !== 0) return;
  var rel; try { rel = decodeURIComponent(u.pathname.slice(base.length)); } catch (x) { return; }
  var id = (self.IMG_DRIVE || {})[rel]; if (!id) return;
  e.respondWith(caches.open(DRV_CACHE).then(function (c) {
    var key = new Request(self.registration.scope + '__drv/' + id);
    return c.match(key).then(function (hit) {
      if (hit) return hit;
      return fetch(DRV_URL(id), { mode: 'cors', credentials: 'omit' }).then(function (res) {
        if (!res || !res.ok || /text\/html/i.test(res.headers.get('content-type') || '')) return fetch(r);
        var ext = (rel.split('.').pop() || '').toLowerCase();
        return res.blob().then(function (b) {
          var out = new Response(b, { status: 200, headers: { 'Content-Type': DRV_TYPE[ext] || 'application/octet-stream', 'Cache-Control': 'max-age=31536000' } });
          c.put(key, out.clone()); return out;
        });
      }).catch(function () { return fetch(r); });
    });
  }));
});
