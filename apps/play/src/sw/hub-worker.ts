// The hub's service worker (packet K5c, O2 and O3): the build writes it as `/play/sw.js`, with the list of every built
// file, by printing `hubWorker` as source (`scripts/hub-sw.ts`). The function must stay self-contained: it refers to
// nothing outside its own body but its two parameters and the worker's globals.

/** What a lifecycle event of the worker offers: a narrow view of `ExtendableEvent`. */
export interface ExtendableEventLike {
  waitUntil(promise: Promise<unknown>): void;
}

/** What a fetch event of the worker offers: a narrow view of `FetchEvent`. */
export interface FetchEventLike extends ExtendableEventLike {
  readonly request: Request;
  respondWith(response: Promise<Response>): void;
}

/** What the worker uses of its global scope (`ServiceWorkerGlobalScope`), so tests can hand it a fake. */
export interface HubWorkerScope {
  /** The worker script's URL, `/play/sw.js`: its folder is its scope, and the built files are relative to it. */
  readonly location: { readonly href: string };
  readonly caches: Pick<CacheStorage, 'open' | 'keys' | 'delete'>;
  fetch(request: Request): Promise<Response>;
  addEventListener(type: 'install' | 'activate', listener: (event: ExtendableEventLike) => void): void;
  addEventListener(type: 'fetch', listener: (event: FetchEventLike) => void): void;
}

/** What the build tells the worker. */
export interface HubWorkerConfig {
  /** This build's cache: `tohe-play:<build hash>`. */
  readonly cache: string;
  /** The start of the name of every cache of the hub, `tohe-play:`. */
  readonly cachePrefix: string;
  /** Every built file but the worker itself, relative to the worker's folder. */
  readonly files: readonly string[];
  /** The file every navigation inside the folder is answered with: the SPA's `index.html`. */
  readonly index: string;
}

/**
 * The worker. On install it stores every built file in its cache, revalidated with the server, and fails the install
 * when one cannot be fetched. It answers, from that cache and from the network only when an entry is gone:
 *
 * - a `GET` of a built file;
 * - a navigation to any other path inside its folder (`/play/**`), with `index.html`, since the SPA routes itself.
 *
 * Every other request goes to the network untouched: other paths of the players' host (`/`, `/api/**`, `/ws`), other
 * hosts (the games), and any method but `GET`. On activate it deletes the hub's older caches. It never calls
 * `skipWaiting`: a new worker waits until no page of the old one is open, so a running game never gets new code (O3).
 */
export function hubWorker(scope: HubWorkerScope, config: HubWorkerConfig): void {
  const folder = new URL('./', scope.location.href);
  const listed = new Set(config.files.map((file) => new URL(file, folder).href));
  const index = new URL(config.index, folder).href;

  scope.addEventListener('install', (event) => {
    const requests = [...listed].map((url) => new Request(url, { cache: 'no-cache' }));
    event.waitUntil(scope.caches.open(config.cache).then((cache) => cache.addAll(requests)));
  });

  scope.addEventListener('activate', (event) => {
    event.waitUntil(
      scope.caches
        .keys()
        .then((names) =>
          Promise.all(
            names
              .filter((name) => name.startsWith(config.cachePrefix) && name !== config.cache)
              .map((name) => scope.caches.delete(name)),
          ),
        ),
    );
  });

  scope.addEventListener('fetch', (event) => {
    const { request } = event;
    if (request.method !== 'GET') return;
    const url = new URL(request.url);
    url.hash = '';
    if (url.origin !== folder.origin || !url.pathname.startsWith(folder.pathname)) return;
    const key = listed.has(url.href) ? url.href : request.mode === 'navigate' ? index : undefined;
    if (key === undefined) return;
    const network = () => scope.fetch(request);
    event.respondWith(
      scope.caches
        .open(config.cache)
        .then((cache) => cache.match(key))
        .then((hit) => hit ?? network(), network),
    );
  });
}
