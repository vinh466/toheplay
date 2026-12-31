// Stands in for the hub's service worker and each game's on the dev form (packet dev-form, V4): it removes what one of
// them kept, and itself. With a real one the second visit would come from its cache, and no change would be seen.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.map((name) => caches.delete(name))))
      .then(() => self.registration.unregister()),
  );
});
