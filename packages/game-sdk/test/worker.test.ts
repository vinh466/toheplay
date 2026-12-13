// The default worker's rules (packet K5c, O4 and O6), on Node, with a fake global scope, caches and network.
import { describe, expect, it } from 'vitest';
import {
  type ExtendableEventLike,
  type FetchEventLike,
  type GameWorkerConfig,
  gameWorker,
  type WorkerScope,
} from '../src/worker.ts';

const SCRIPT = 'https://hello.games.example/0.1.0/sw.js';
const config: GameWorkerConfig = {
  cache: 'tohe-game:0.1.0:aaaa',
  versionPrefix: 'tohe-game:0.1.0:',
  files: ['assets/index-1.js', 'game.json', 'index.html'],
};

/** Cache Storage in memory: cache name → URL → body. */
class FakeCaches {
  readonly stores = new Map<string, Map<string, string>>();
  readonly fetched: string[] = [];

  async open(name: string) {
    const store = this.stores.get(name) ?? new Map<string, string>();
    this.stores.set(name, store);
    return {
      addAll: async (requests: (string | Request)[]) => {
        for (const request of requests) {
          const url = typeof request === 'string' ? request : request.url;
          this.fetched.push(url);
          store.set(url, `body of ${url}`);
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

function start(files = config) {
  const caches = new FakeCaches();
  const network: string[] = [];
  const listeners = new Map<string, (event: never) => void>();
  const scope = {
    location: { href: SCRIPT },
    caches,
    fetch: async (request: Request) => {
      network.push(request.url);
      return new Response('from the network');
    },
    addEventListener: (type: string, listener: (event: never) => void) => listeners.set(type, listener),
  } as unknown as WorkerScope;
  gameWorker(scope, files);

  const lifecycle = async (type: 'install' | 'activate') => {
    const waits: Promise<unknown>[] = [];
    const event: ExtendableEventLike = { waitUntil: (promise) => waits.push(promise) };
    (listeners.get(type) as (event: ExtendableEventLike) => void)(event);
    await Promise.all(waits);
  };
  /** Dispatches a fetch; resolves with the body the worker answered, or `undefined` when it did not answer. */
  const fetchEvent = async (url: string, init: RequestInit = {}) => {
    let answer: Promise<Response> | undefined;
    const event: FetchEventLike = {
      request: new Request(url, init),
      respondWith: (response) => {
        answer = response;
      },
      waitUntil: () => {},
    };
    (listeners.get('fetch') as (event: FetchEventLike) => void)(event);
    return answer ? (await answer).text() : undefined;
  };
  return { caches, network, lifecycle, fetchEvent };
}

describe('the default game worker', () => {
  it('stores every listed file on install, resolved against its own folder', async () => {
    const { caches, lifecycle } = start();
    await lifecycle('install');
    expect([...(caches.stores.get(config.cache)?.keys() ?? [])]).toEqual([
      'https://hello.games.example/0.1.0/assets/index-1.js',
      'https://hello.games.example/0.1.0/game.json',
      'https://hello.games.example/0.1.0/index.html',
    ]);
  });

  it('answers a listed file from the cache, the navigation with #hub= included', async () => {
    const { network, lifecycle, fetchEvent } = start();
    await lifecycle('install');
    expect(await fetchEvent('https://hello.games.example/0.1.0/index.html#hub=https%3A%2F%2Ftoheplay.example')).toBe(
      'body of https://hello.games.example/0.1.0/index.html',
    );
    expect(await fetchEvent('https://hello.games.example/0.1.0/assets/index-1.js')).toBe(
      'body of https://hello.games.example/0.1.0/assets/index-1.js',
    );
    expect(network).toEqual([]);
  });

  it('answers a listed file from the network when its entry is gone', async () => {
    const { caches, network, lifecycle, fetchEvent } = start();
    await lifecycle('install');
    caches.stores.get(config.cache)?.delete('https://hello.games.example/0.1.0/game.json');
    expect(await fetchEvent('https://hello.games.example/0.1.0/game.json')).toBe('from the network');
    expect(network).toEqual(['https://hello.games.example/0.1.0/game.json']);
  });

  it.each([
    ['a file not in the build', 'https://hello.games.example/0.1.0/other.js', {}],
    ['a listed name with a query', 'https://hello.games.example/0.1.0/game.json?x=1', {}],
    ['another version', 'https://hello.games.example/0.2.0/index.html', {}],
    ['another origin', 'https://other.games.example/0.1.0/index.html', {}],
    ['the worker itself', SCRIPT, {}],
    ['a POST to a listed file', 'https://hello.games.example/0.1.0/game.json', { method: 'POST', body: '{}' }],
  ])('leaves %s to the network', async (_what, url, init) => {
    const { lifecycle, fetchEvent } = start();
    await lifecycle('install');
    expect(await fetchEvent(url, init)).toBeUndefined();
  });

  it("deletes on activate only its own version's caches of other builds", async () => {
    const { caches, lifecycle } = start();
    for (const name of ['tohe-game:0.1.0:old', 'tohe-game:0.0.9:aaaa', 'tohe-game:0.1.00:x', 'the-game-own']) {
      await caches.open(name);
    }
    await lifecycle('install');
    await lifecycle('activate');
    expect((await caches.keys()).sort()).toEqual([
      'the-game-own',
      'tohe-game:0.0.9:aaaa',
      'tohe-game:0.1.00:x',
      'tohe-game:0.1.0:aaaa',
    ]);
  });
});
