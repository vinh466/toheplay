// Registers the hub's service worker, `/play/sw.js` with the scope `/play/` (packet K5c, O2). Only a build has one;
// `vite` in dev serves none. A failure is a warning: the hub works online without it.

export function registerHubWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const base = import.meta.env.BASE_URL;
  const register = () =>
    navigator.serviceWorker.register(`${base}sw.js`, { scope: base }).catch((error: unknown) => {
      console.warn('tohe: the hub works online only, its service worker did not register', error);
    });
  // After the page has loaded, so storing the build never competes with the first start.
  if (document.readyState === 'complete') void register();
  else addEventListener('load', () => void register(), { once: true });
}
