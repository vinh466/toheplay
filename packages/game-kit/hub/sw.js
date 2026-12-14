// The fake hub's own service worker, for the offline check only (packet K5c, O7): it keeps the hub's page and script,
// so the hub opens again once the browser is offline, as the real hub does with its own worker. It answers nothing
// else: the game's requests go to the game's origin, which this worker never controls.
const CACHE = 'tohe-kit-hub';
const FILES = ['./', './hub.js'].map((file) => new URL(file, self.location.href).href);

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)));
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  url.hash = '';
  if (event.request.method !== 'GET' || !FILES.includes(url.href)) return;
  event.respondWith(caches.match(url.href).then((hit) => hit ?? fetch(event.request)));
});
