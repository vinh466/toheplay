// The default worker's rules (packet K5c, O4 and O6), on Node, with a fake global scope, caches and network.
import { describe, expect, it } from 'vitest';
import {
  type ExtendableEventLike,
  type FetchEventLike,
  type GameWorkerConfig,
  gameWorker,
  type WorkerScope,
} from '../src/worker.ts';

const SCRIPT = 'https://game-hello.example/0.1.0/sw.js';
const config: GameWorkerConfig = {
  cache: 'tohe-game:0.1.0:aaaa',
  versionPrefix: 'tohe-game:0.1.0:',
  entry: 'index.html',
  files: ['assets/index-1.js', 'game.json', 'index.html'],
  onDemand: [],
};

/** Cache Storage in memory: cache name → URL → body. */
class FakeCaches {
  readonly stores = new Map<string, Map<string, string>>();
  readonly fetched: string[] = [];
  /** Those of them that were fetched past the HTTP cache. */
  readonly anew: string[] = [];

  async open(name: string) {
    const store = this.stores.get(name) ?? new Map<string, string>();
    this.stores.set(name, store);
    return {
      addAll: async (requests: (string | Request)[]) => {
        for (const request of requests) {
          const url = typeof request === 'string' ? request : request.url;
          this.fetched.push(url);
          if (typeof request !== 'string' && request.cache === 'no-cache') this.anew.push(url);
          store.set(url, `body of ${url}`);
        }
      },
      match: async (url: string) => {
        const body = store.get(url);
        return body === undefined ? undefined : new Response(body);
      },
      put: async (url: string, response: Response) => {
        store.set(url, await response.text());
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

function start(files = config, answer = () => new Response('from the network')) {
  const caches = new FakeCaches();
  const network: string[] = [];
  /** The caches there were at each `clients.claim()`. */
  const claims: string[][] = [];
  const listeners = new Map<string, (event: never) => void>();
  const scope = {
    location: { href: SCRIPT },
    caches,
    clients: { claim: async () => claims.push(await caches.keys()) },
    fetch: async (request: Request) => {
      network.push(request.url);
      return answer();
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
    let isOver = false;
    const waits: Promise<unknown>[] = [];
    const event: FetchEventLike = {
      request: new Request(url, init),
      respondWith: (response) => {
        answer = response;
      },
      waitUntil: (promise) => {
        // As a browser does once the answer is given.
        if (isOver) throw new Error('InvalidStateError');
        waits.push(promise);
      },
    };
    (listeners.get('fetch') as (event: FetchEventLike) => void)(event);
    try {
      const body = answer ? await (await answer).text() : undefined;
      await Promise.all(waits);
      return body;
    } finally {
      isOver = true;
    }
  };
  return { caches, network, claims, lifecycle, fetchEvent };
}

describe('the default game worker', () => {
  it('stores every listed file on install, resolved against its own folder', async () => {
    const { caches, lifecycle } = start();
    await lifecycle('install');
    expect([...(caches.stores.get(config.cache)?.keys() ?? [])]).toEqual([
      'https://game-hello.example/0.1.0/assets/index-1.js',
      'https://game-hello.example/0.1.0/game.json',
      'https://game-hello.example/0.1.0/index.html',
    ]);
  });

  it('fetches the entry past the HTTP cache, which may hold that of another build, and nothing else', async () => {
    const { caches, lifecycle } = start();
    await lifecycle('install');
    expect(caches.anew).toEqual(['https://game-hello.example/0.1.0/index.html']);
    const nested = start({ ...config, entry: 'play/index.html', files: [...config.files, 'play/index.html'] });
    await nested.lifecycle('install');
    expect(nested.caches.anew).toEqual(['https://game-hello.example/0.1.0/play/index.html']);
  });

  it('answers a listed file from the cache, the navigation with #hub= included', async () => {
    const { network, lifecycle, fetchEvent } = start();
    await lifecycle('install');
    expect(await fetchEvent('https://game-hello.example/0.1.0/index.html#hub=https%3A%2F%2Ftoheplay.example')).toBe(
      'body of https://game-hello.example/0.1.0/index.html',
    );
    expect(await fetchEvent('https://game-hello.example/0.1.0/assets/index-1.js')).toBe(
      'body of https://game-hello.example/0.1.0/assets/index-1.js',
    );
    expect(network).toEqual([]);
  });

  it('answers a listed file from the network when its entry is gone', async () => {
    const { caches, network, lifecycle, fetchEvent } = start();
    await lifecycle('install');
    caches.stores.get(config.cache)?.delete('https://game-hello.example/0.1.0/game.json');
    expect(await fetchEvent('https://game-hello.example/0.1.0/game.json')).toBe('from the network');
    expect(network).toEqual(['https://game-hello.example/0.1.0/game.json']);
  });

  it.each([
    ['a file not in the build', 'https://game-hello.example/0.1.0/other.js', {}],
    ['a listed name with a query', 'https://game-hello.example/0.1.0/game.json?x=1', {}],
    ['another version', 'https://game-hello.example/0.2.0/index.html', {}],
    ['another origin', 'https://game-other.example/0.1.0/index.html', {}],
    ['the worker itself', SCRIPT, {}],
    ['a POST to a listed file', 'https://game-hello.example/0.1.0/game.json', { method: 'POST', body: '{}' }],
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

  describe('with files on demand (ADR-0019)', () => {
    const song = 'https://game-hello.example/0.1.0/assets/song-1.mp3';
    const withSong: GameWorkerConfig = { ...config, onDemand: ['assets/song-1.mp3'] };

    it('stores none of them on install', async () => {
      const { caches, lifecycle } = start(withSong);
      await lifecycle('install');
      expect(caches.fetched).toHaveLength(config.files.length);
      expect(caches.fetched).not.toContain(song);
    });

    it('fetches one when the game asks for it, once, and answers from the cache from then on', async () => {
      const { caches, network, lifecycle, fetchEvent } = start(withSong);
      await lifecycle('install');
      expect(await fetchEvent(song)).toBe('from the network');
      expect(caches.stores.get(config.cache)?.get(song)).toBe('from the network');
      expect(await fetchEvent(song)).toBe('from the network');
      expect(network).toEqual([song]);
    });

    it.each([
      ['an error', () => new Response('from the network', { status: 404 })],
      ['a part of it', () => new Response('from the network', { status: 206 })],
    ])('passes on %s and does not keep it', async (_what, answer) => {
      const { caches, network, lifecycle, fetchEvent } = start(withSong, answer);
      await lifecycle('install');
      expect(await fetchEvent(song)).toBe('from the network');
      expect(caches.stores.get(config.cache)?.has(song)).toBe(false);
      await fetchEvent(song);
      expect(network).toEqual([song, song]);
    });

    it('lets the game know when there is no network', async () => {
      const { caches, lifecycle, fetchEvent } = start(withSong, () => {
        throw new TypeError('Failed to fetch');
      });
      await lifecycle('install');
      await expect(fetchEvent(song)).rejects.toThrow('Failed to fetch');
      expect(caches.stores.get(config.cache)?.has(song)).toBe(false);
    });

    it('keeps no other file that it had to fetch', async () => {
      const { caches, lifecycle, fetchEvent } = start(withSong);
      await lifecycle('install');
      const url = 'https://game-hello.example/0.1.0/game.json';
      caches.stores.get(config.cache)?.delete(url);
      expect(await fetchEvent(url)).toBe('from the network');
      expect(caches.stores.get(config.cache)?.has(url)).toBe(false);
    });

    it('takes over the page of the first visit, once the old caches are gone', async () => {
      const { caches, claims, lifecycle } = start(withSong);
      await caches.open('tohe-game:0.1.0:old');
      await lifecycle('install');
      await lifecycle('activate');
      expect(claims).toEqual([[config.cache]]);
    });

    it('takes over no page without them', async () => {
      const { claims, lifecycle } = start();
      await lifecycle('install');
      await lifecycle('activate');
      expect(claims).toEqual([]);
    });
  });
});
