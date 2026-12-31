// Service Worker: офлайн-режим. Файлы приложения кэшируются при установке; код (js/css/html/json) берётся
// из сети, если она есть, иначе из кэша — так обновления доходят сразу, а без сети всё работает.
const VERSION = '52af4329809d';
const CACHE = 'academic-planner-' + VERSION;
const PRECACHE = [
 "./",
 "assets/earth.png",
 "assets/lake.webp",
 "assets/moon.glb",
 "assets/moon.png",
 "assets/photo/dark-goals.webp",
 "assets/photo/dark-library.webp",
 "assets/photo/dark-plan.webp",
 "assets/photo/dark-stats.webp",
 "assets/photo/dark-study.webp",
 "assets/photo/dark-tasks.webp",
 "assets/photo/dark-timer.webp",
 "assets/photo/light-goals.webp",
 "assets/photo/light-library.webp",
 "assets/photo/light-plan.webp",
 "assets/photo/light-stats.webp",
 "assets/photo/light-study.webp",
 "assets/photo/light-tasks.webp",
 "assets/photo/light-timer.webp",
 "assets/rain.mp3",
 "assets/study.webp",
 "assets/voice/0.mp3",
 "assets/voice/1.mp3",
 "assets/voice/2.mp3",
 "assets/voice/3.mp3",
 "assets/voice/4.mp3",
 "assets/voice/5.mp3",
 "css/app.css",
 "css/moon.css",
 "fonts/inter-cyrillic-400-normal.woff2",
 "fonts/inter-cyrillic-600-normal.woff2",
 "fonts/inter-latin-400-normal.woff2",
 "fonts/inter-latin-600-normal.woff2",
 "fonts/lora-cyrillic-500-normal.woff2",
 "fonts/lora-cyrillic-600-normal.woff2",
 "fonts/lora-latin-500-normal.woff2",
 "fonts/lora-latin-600-normal.woff2",
 "icons/icon-192.png",
 "icons/icon-512.png",
 "icons/icon-maskable-512.png",
 "icons/icon.svg",
 "index.html",
 "js/backup.js",
 "js/calc.js",
 "js/campus.js",
 "js/cloud.js",
 "js/companion.js",
 "js/core.js",
 "js/db.js",
 "js/layout.js",
 "js/main.js",
 "js/music.js",
 "js/quotes.js",
 "js/recurrence.js",
 "js/reminders.js",
 "js/rewards.js",
 "js/safety.js",
 "js/scene.js",
 "js/schedule.js",
 "js/store.js",
 "js/ui.js",
 "js/util.js",
 "js/view3d.js",
 "js/views/focus.js",
 "js/views/goals.js",
 "js/views/home.js",
 "js/views/ics.js",
 "js/views/library.js",
 "js/views/plan.js",
 "js/views/settings.js",
 "js/views/shared.js",
 "js/views/stats.js",
 "js/views/study.js",
 "js/voice.js",
 "js/zip.js",
 "manifest.webmanifest"
];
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
