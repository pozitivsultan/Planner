// Service Worker: офлайн-режим. Файлы приложения кэшируются при установке; код (js/css/html/json) берётся
// из сети, если она есть, иначе из кэша — так обновления доходят сразу, а без сети всё работает.
const VERSION = '__VERSION__';
const CACHE = 'academic-planner-' + VERSION;
const PRECACHE = __PRECACHE__;
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('academic-planner-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
const codeLike = (u) => /\.(js|css|html|json|webmanifest)$/.test(u.pathname) || u.pathname.endsWith('/');
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if(req.headers.has("Authorization"))return;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).catch(() => caches.match('index.html')));
    return;
  }
  if (codeLike(url)) {
    e.respondWith(fetch(req, { cache: 'no-cache' }).then((r) => { if (r.ok) { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(req, cp)); } return r; }).catch(() => caches.match(req, { ignoreSearch: true })));
    return;
  }
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((r) => { if (r.ok) { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(req, cp)); } return r; })));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((cs) => (cs[0] ? cs[0].focus() : self.clients.openWindow('./'))));
});
