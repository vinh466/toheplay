// The default service worker of a game (packet K5c, O4 and O6; Game Contract §11). `tohe-game-sw` writes it into a
// game's build as `sw.js`, with the build's list of files, by printing `gameWorker` as source: the function must stay
// self-contained, and refer to nothing outside its own body but its two parameters.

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
export interface WorkerScope {
  /** The worker script's URL: the build's files are relative to it. */
  readonly location: { readonly href: string };
  readonly caches: Pick<CacheStorage, 'open' | 'keys' | 'delete'>;
  readonly clients: { claim(): Promise<void> };
  fetch(request: Request): Promise<Response>;
  addEventListener(type: 'install' | 'activate', listener: (event: ExtendableEventLike) => void): void;
  addEventListener(type: 'fetch', listener: (event: FetchEventLike) => void): void;
}

/** What the build tells the worker. */
export interface GameWorkerConfig {
  /** This build's cache: `tohe-game:<version>:<build hash>`. */
  readonly cache: string;
  /** The start of the name of every cache of this version, `tohe-game:<version>:`. */
  readonly versionPrefix: string;
  /** The page of the game, one of `files`. */
  readonly entry: string;
  /** The files of the build that are stored at install, relative to the worker's folder. */
  readonly files: readonly string[];
  /** The other files of the build, fetched only when the game asks for them (ADR-0019). Mostly none. */
  readonly onDemand: readonly string[];
}

/**
 * The worker. On install it stores every listed file in its cache, and fails the install when one cannot be fetched.
 * It answers a `GET` of a listed file from that cache, and from the network when the entry is gone; every other
 * request goes to the network untouched. On activate it deletes the caches of its own version that another build of
 * that version left. Caches of other versions stay (O6).
 *
 * The entry is fetched past the HTTP cache, which may still hold that of another build of this version for a year: it
 * would name scripts that are in no cache and on no server any more. Every other file comes from there if it can.
 *
 * Files on demand (ADR-0019) are not stored on install. The first time the game asks for one it comes from the network
 * and is kept, if it came whole and well. For that the worker takes over the page that brought it, as soon as it is
 * active: otherwise it would hear nothing of what a player turns on during the first visit. What the page asked for
 * before that is not kept until the game asks for it again. A game without such files is left as it is until its next
 * start.
 */
export function gameWorker(scope: WorkerScope, config: GameWorkerConfig): void {
  const urlOf = (file: string) => new URL(file, scope.location.href).href;
  const entry = urlOf(config.entry);
  const urls = config.files.map(urlOf);
  const onDemand = new Set(config.onDemand.map(urlOf));
  const listed = new Set([...urls, ...onDemand]);

  scope.addEventListener('install', (event) => {
    const requests = urls.map((url) => new Request(url, { cache: url === entry ? 'no-cache' : 'default' }));
    event.waitUntil(scope.caches.open(config.cache).then((cache) => cache.addAll(requests)));
  });

  scope.addEventListener('activate', (event) => {
    event.waitUntil(
      scope.caches
        .keys()
        .then((names) =>
          Promise.all(
            names
              .filter((name) => name.startsWith(config.versionPrefix) && name !== config.cache)
              .map((name) => scope.caches.delete(name)),
          ),
        )
        .then(() => (onDemand.size > 0 ? scope.clients.claim() : undefined)),
    );
  });

  scope.addEventListener('fetch', (event) => {
    const { request } = event;
    if (request.method !== 'GET') return;
    const url = new URL(request.url);
    url.hash = '';
    if (!listed.has(url.href)) return;
    const keep = (response: Response) => {
      // Not an error, nor a part of the file (206), which a media element asks for.
      if (onDemand.has(url.href) && response.status === 200) {
        const copy = response.clone();
        event.waitUntil(scope.caches.open(config.cache).then((cache) => cache.put(url.href, copy)));
      }
      return response;
    };
    const network = () => scope.fetch(request).then(keep);
    event.respondWith(
      scope.caches
        .open(config.cache)
        .then((cache) => cache.match(url.href))
        .then((hit) => hit ?? network(), network),
    );
  });
}
