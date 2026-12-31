// Keeps a complete copy of the app on the phone, so it opens without internet.
// Entries are not kept here. They live in IndexedDB (js/store.js) and updates never touch them.
// VERSION and FILES are filled in by `npm run release`. A new VERSION is what makes phones pick up an update.
const VERSION = 'b687293d9aaa';
const FILES = ["index.html","styles.css","manifest.webmanifest","fonts/barlow-400.woff2","fonts/barlow-600.woff2","fonts/barlow-condensed-700-italic.woff2","fonts/barlow-condensed-700.woff2","icons/icon-180.png","icons/icon-192.png","icons/icon-512.png","js/app.js","js/backup-view.js","js/backup.js","js/changes.js","js/dates.js","js/goals-view.js","js/goals.js","js/log-view.js","js/patterns.js","js/store.js","js/trend-view.js","js/updates.js","js/weight-view.js","js/zyn-view.js"];

const PREFIX = 'habit-tracker-app-';
const CACHE = PREFIX + VERSION;
const HOME = new URL('index.html', self.registration.scope).href;

self.addEventListener('install', (event) => {
  // All files or none, and straight from the network, so versions are never mixed.
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' })))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((names) => Promise.all(names.filter((n) => n.startsWith(PREFIX) && n !== CACHE).map((n) => caches.delete(n)))));
});

self.addEventListener('message', (event) => { if (event.data === 'update') self.skipWaiting(); });

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin) return;
  url.search = url.hash = '';
  const wanted = url.href === self.registration.scope ? HOME : url.href;
  event.respondWith(caches.open(CACHE).then((cache) => cache.match(wanted)).then((kept) => kept ?? fetch(request)));
});
