// Takes v1's service worker away (ADR-0021). v1 left one at this very address, for the whole host: a browser that has it
// would go on showing v1. It finds this file in its place, which removes what v1 stored and then itself.
// The hub's own worker is /play/sw.js, and its caches begin with `tohe-play:`.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = (await caches.keys()).filter((name) => !name.startsWith('tohe-play:'));
      await Promise.all(names.map((name) => caches.delete(name)));
      await self.registration.unregister();
      const pages = await self.clients.matchAll({ type: 'window' });
      await Promise.all(pages.map((page) => page.navigate(page.url)));
    })(),
  );
});
