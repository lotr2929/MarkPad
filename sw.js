const CACHE = 'markpad-v10';
const FILES = [
  './', './index.html', './manifest.webmanifest', './claude-chat.js',
  './icon-192.png', './icon-512.png', './icon-512-maskable.png',
  './lib/editor.js', './lib/editor.css', './lib/editor-dark.css',
  './lib/serif.woff2', './lib/serif-italic.woff2', './lib/sans.woff2', './lib/sans-italic.woff2'
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  if (e.request.mode === 'navigate') {
    e.respondWith(caches.match('./index.html').then(r => r || fetch(e.request)));
    return;
  }
  e.respondWith(caches.match(e.request).then(r => r || fetch(e.request)));
});
