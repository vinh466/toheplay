// The hub's worker (packet K5c, O2 and O3), on Node, with a fake global scope, caches and network.
import { describe, expect, it } from 'vitest';
import {
  type ExtendableEventLike,
  type FetchEventLike,
  type HubWorkerConfig,
  type HubWorkerScope,
  hubWorker,
} from '../src/sw/hub-worker.ts';

const HOST = 'https://toheplay.example';
const config: HubWorkerConfig = {
  cache: 'tohe-play:bbbb',
  cachePrefix: 'tohe-play:',
  files: ['assets/index-1.js', 'index.html', 'manifest.webmanifest'],
  index: 'index.html',
};

/** Cache Storage in memory: cache name → URL → body. */
class FakeCaches {
  readonly stores = new Map<string, Map<string, string>>();
  readonly modes: string[] = [];

  async open(name: string) {
    const store = this.stores.get(name) ?? new Map<string, string>();
    this.stores.set(name, store);
    return {
      addAll: async (requests: Request[]) => {
        for (const request of requests) {
          this.modes.push(request.cache);
          store.set(request.url, `body of ${request.url}`);
        }
      },
      match: async (url: string) => {
        const body = store.get(url);
        return body === undefined ? undefined : new Response(body);
      },
    };
  }

  async keys() {
    return [...this.stores.keys()];
  }

  async delete(name: string) {
    return this.stores.delete(name);
  }
}

function start() {
  const caches = new FakeCaches();
  const network: string[] = [];
  const listeners = new Map<string, (event: never) => void>();
  const scope = {
    location: { href: `${HOST}/play/sw.js` },
    caches,
    fetch: async (request: Request) => {
      network.push(request.url);
      return new Response('from the network');
    },
    addEventListener: (type: string, listener: (event: never) => void) => listeners.set(type, listener),
  } as unknown as HubWorkerScope;
  hubWorker(scope, config);

  const lifecycle = async (type: 'install' | 'activate') => {
    const waits: Promise<unknown>[] = [];
    const event: ExtendableEventLike = { waitUntil: (promise) => waits.push(promise) };
    (listeners.get(type) as (event: ExtendableEventLike) => void)(event);
    await Promise.all(waits);
  };
  /** Dispatches a fetch; resolves with the body the worker answered, or `undefined` when it did not answer. */
  const fetchEvent = async (url: string, init: { method?: string; navigate?: boolean } = {}) => {
    const request = new Request(url, init.method ? { method: init.method, body: '{}' } : {});
    // Node's Request cannot be made with mode "navigate"; the worker reads only the mode.
    if (init.navigate) Object.defineProperty(request, 'mode', { value: 'navigate' });
    let answer: Promise<Response> | undefined;
    const event: FetchEventLike = { request, respondWith: (response) => (answer = response), waitUntil: () => {} };
    (listeners.get('fetch') as (event: FetchEventLike) => void)(event);
    return answer ? (await answer).text() : undefined;
  };
  return { caches, network, lifecycle, fetchEvent };
}

describe("the hub's worker", () => {
  it('stores every built file on install, revalidated with the server', async () => {
    const { caches, lifecycle } = start();
    await lifecycle('install');
    expect([...(caches.stores.get(config.cache)?.keys() ?? [])]).toEqual([
      `${HOST}/play/assets/index-1.js`,
      `${HOST}/play/index.html`,
      `${HOST}/play/manifest.webmanifest`,
    ]);
    expect(caches.modes).toEqual(['no-cache', 'no-cache', 'no-cache']);
  });

  it('answers a built file, and every navigation inside /play/, from the cache', async () => {
    const { network, lifecycle, fetchEvent } = start();
    await lifecycle('install');
    expect(await fetchEvent(`${HOST}/play/assets/index-1.js`)).toBe(`body of ${HOST}/play/assets/index-1.js`);
    for (const path of ['/play/', '/play/hello', '/play/hello?x=1#y', '/play/a/b']) {
      expect(await fetchEvent(`${HOST}${path}`, { navigate: true }), path).toBe(`body of ${HOST}/play/index.html`);
    }
    expect(network).toEqual([]);
  });

  it('answers from the network when an entry is gone', async () => {
    const { caches, network, lifecycle, fetchEvent } = start();
    await lifecycle('install');
    caches.stores.get(config.cache)?.delete(`${HOST}/play/index.html`);
    expect(await fetchEvent(`${HOST}/play/hello`, { navigate: true })).toBe('from the network');
    expect(network).toEqual([`${HOST}/play/hello`]);
  });

  it.each([
    ['the API', `${HOST}/api/saves`, {}],
    ['a navigation to the API', `${HOST}/api/saves`, { navigate: true }],
    ['the socket path', `${HOST}/ws`, {}],
    ['the site root', `${HOST}/`, { navigate: true }],
    ['/play without a slash', `${HOST}/play`, { navigate: true }],
    ['/playground', `${HOST}/playground`, { navigate: true }],
    ['a game on its own host', 'https://hello.games.toheplay.example/0.1.0/index.html', { navigate: true }],
    ['a file under /play/ that is not built', `${HOST}/play/budget.json`, {}],
    ['the worker itself', `${HOST}/play/sw.js`, {}],
    ['a POST', `${HOST}/play/index.html`, { method: 'POST' }],
  ])('leaves %s to the network', async (_what, url, init) => {
    const { lifecycle, fetchEvent } = start();
    await lifecycle('install');
    expect(await fetchEvent(url, init)).toBeUndefined();
  });

  it("deletes the hub's older caches on activate, and no one else's", async () => {
    const { caches, lifecycle } = start();
    for (const name of ['tohe-play:old', 'tohe-game:0.1.0:aaaa', 'other']) await caches.open(name);
    await lifecycle('install');
    await lifecycle('activate');
    expect((await caches.keys()).sort()).toEqual(['other', 'tohe-game:0.1.0:aaaa', 'tohe-play:bbbb']);
  });
});
