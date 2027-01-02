// What the specs share: the servers, the instrumentation of the game's frame, and one scripted session with the fake
// hub. Runs in Playwright's Node process. Packets K10 and K5a (one origin per game, H19); spec:
// docs/architecture/contracts/game-contract.md.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Frame, Page } from '@playwright/test';
import { type GameManifest, HANDSHAKE_TIMEOUT_MS, type Insets, manifestSchema } from '@toheplay/contract';
import { gamePath, type StaticServer, startGameServer, startStaticServer } from '../src/server.ts';

export const kitRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** A game the suite checks: its built folder and, optionally, how to make it save. */
export interface GameUnderTest {
  /** Absolute path of the built folder (`dist/`). */
  readonly dist: string;
  /** A CSS selector in the game's document that the kit taps to make the game save. */
  readonly tap?: string;
}

/** The environment variable through which the CLI hands the games to the suite, as JSON. */
export const GAMES_ENV = 'TOHE_CONFORMANCE_GAMES';

export function gamesFromEnv(): GameUnderTest[] {
  const raw = process.env[GAMES_ENV];
  return raw ? (JSON.parse(raw) as GameUnderTest[]) : [];
}

export function readManifest(dist: string): GameManifest {
  return manifestSchema.parse(JSON.parse(readFileSync(resolve(dist, 'game.json'), 'utf8')));
}

/** The fake hub's server: the hub page, and the built `@toheplay/rules` at `/rules/` for the vector check. */
export function startHubServer(): Promise<StaticServer> {
  const rulesEntry = createRequire(import.meta.url).resolve('@toheplay/rules');
  return startStaticServer({
    mounts: [
      { prefix: '/rules/', root: dirname(rulesEntry) },
      { prefix: '/', root: resolve(kitRoot, 'hub'), index: 'index.html' },
    ],
    headers: { 'Cache-Control': 'no-store' },
  });
}

export interface Servers {
  readonly hub: StaticServer;
  readonly games: StaticServer;
  close(): Promise<void>;
}

/**
 * The hub on one origin and a game's folder on another, the game's own (ADR-0008): one listener per game, serving it
 * at `/<version>/` with the production headers.
 */
export async function startServers(
  root: string,
  version: string,
  omitHeaders: readonly string[] = [],
): Promise<Servers> {
  const hub = await startHubServer();
  const games = await startGameServer({ root, version, playersOrigin: hub.origin, omitHeaders });
  return {
    hub,
    games,
    close: async () => {
      await Promise.all([hub.close(), games.close()]);
    },
  };
}

/** What the instrumentation records in each document, under `globalThis.__toheConformance`. */
export interface FrameRecord {
  violations: { directive: string; blocked: string; sample: string }[];
  errors: string[];
  /** Messages the document received: on its window, or on a port the hub transferred to it. */
  received: {
    type: unknown;
    requestId: unknown;
    origin: string;
    via: 'window' | 'port';
    fromParent: boolean;
    ports: number;
  }[];
  /**
   * Every call that writes a cookie or storage (contract §11): the API and what it named, cut to 300 characters. A
   * Cache Storage call also carries every URL it named, uncut, in `urls`. `navigator.storage.getDirectory` (the origin
   * private file system) is recorded as a fact only: the contract does not name it yet.
   */
  storage: StorageCall[];
  /**
   * When the document sent `ready`, by the clock of the machine (`Date.now()`) and by its own (`performance.now()`):
   * earlier than the hub's `readyAt`, which is when it was heard.
   */
  readyAt: { readonly clock: number; readonly own: number } | null;
  /** Every URL the document gave to `fetch` before that. WebKit begins to fetch a little later than it is told to. */
  fetchedBefore: string[];
}

/** One call the recorder saw. */
export interface StorageCall {
  api: string;
  detail: string;
  urls?: string[];
}

/**
 * Runs in every document of the page before its own scripts (Playwright's init script, which no CSP blocks): records
 * CSP violations, uncaught errors, the messages the document receives, and every call that writes a cookie or storage:
 * the setter of `document.cookie`, `cookieStore.set`, `Storage.prototype.setItem`, `indexedDB.open` and
 * `Cache.prototype.put`, `add` and `addAll` (packet K5a, H19), and access to the origin private file system
 * (`StorageManager.prototype.getDirectory`). Recording calls catches a write the game cleans up before the run ends.
 * Init scripts do not run in a service worker: `listStorage` covers what a worker writes.
 */
export function instrument(): void {
  const record: FrameRecord = {
    violations: [],
    errors: [],
    received: [],
    storage: [],
    readyAt: null,
    fetchedBefore: [],
  };
  Object.defineProperty(globalThis, '__toheConformance', { value: record });
  const note = (api: string, detail: unknown, urls?: string[]) => {
    record.storage.push({ api, detail: String(detail).slice(0, 300), ...(urls ? { urls } : {}) });
  };
  const urlOf = (request: unknown) => {
    const raw = typeof request === 'object' && request !== null && 'url' in request ? request.url : request;
    try {
      return new URL(String(raw), location.href).href;
    } catch {
      return String(raw);
    }
  };
  const wrap = (
    proto: object | undefined,
    name: string,
    api: string,
    describe: (args: unknown[]) => unknown,
    urls?: (args: unknown[]) => string[],
  ) => {
    const original = proto ? (proto as Record<string, unknown>)[name] : undefined;
    if (!proto || typeof original !== 'function') return;
    Object.defineProperty(proto, name, {
      configurable: true,
      writable: true,
      value(this: unknown, ...args: unknown[]) {
        const named = urls?.(args);
        note(api, describe(args), named);
        return original.apply(this, args);
      },
    });
  };
  const cookie = Object.getOwnPropertyDescriptor(Document.prototype, 'cookie');
  if (cookie?.get && cookie.set) {
    const { get, set } = cookie;
    Object.defineProperty(Document.prototype, 'cookie', {
      configurable: true,
      enumerable: cookie.enumerable ?? true,
      get,
      set(this: Document, value: string) {
        note('document.cookie', value);
        set.call(this, value);
      },
    });
  }
  const scope = globalThis as unknown as Record<string, { prototype?: object } | undefined>;
  wrap(scope.CookieStore?.prototype, 'set', 'cookieStore.set', (args) => JSON.stringify(args[0]));
  wrap(scope.Storage?.prototype, 'setItem', 'Storage.setItem', (args) => args[0]);
  wrap(scope.IDBFactory?.prototype, 'open', 'indexedDB.open', (args) => args[0]);
  const one = (args: unknown[]) => [urlOf(args[0])];
  const all = (args: unknown[]) => Array.from(args[0] as Iterable<unknown>, urlOf);
  wrap(scope.Cache?.prototype, 'put', 'Cache.put', (args) => one(args).join(' '), one);
  wrap(scope.Cache?.prototype, 'add', 'Cache.add', (args) => one(args).join(' '), one);
  wrap(scope.Cache?.prototype, 'addAll', 'Cache.addAll', (args) => all(args).join(' '), all);
  // The origin private file system: any use fails the storage check (contract §11, Q-025).
  wrap(scope.StorageManager?.prototype, 'getDirectory', 'navigator.storage.getDirectory', () => '');
  const post = MessagePort.prototype.postMessage as (this: MessagePort, ...args: unknown[]) => void;
  MessagePort.prototype.postMessage = function (this: MessagePort, ...args: unknown[]) {
    if ((args[0] as { type?: unknown } | null)?.type === 'ready') {
      record.readyAt ??= { clock: Date.now(), own: performance.now() };
    }
    post.apply(this, args);
  };
  const { fetch } = globalThis;
  globalThis.fetch = (...args) => {
    if (!record.readyAt) record.fetchedBefore.push(urlOf(args[0]));
    return fetch(...args);
  };
  addEventListener('securitypolicyviolation', (event) => {
    record.violations.push({ directive: event.violatedDirective, blocked: event.blockedURI, sample: event.sample });
  });
  addEventListener('error', (event) => {
    record.errors.push(String(event.error ?? event.message));
  });
  addEventListener('unhandledrejection', (event) => {
    record.errors.push(`unhandled rejection: ${String(event.reason)}`);
  });
  const receive = (event: MessageEvent, via: 'window' | 'port') => {
    const data = event.data as { type?: unknown; requestId?: unknown } | null;
    record.received.push({
      type: typeof data === 'object' && data !== null ? data.type : undefined,
      requestId: typeof data === 'object' && data !== null ? data.requestId : undefined,
      origin: event.origin,
      via,
      fromParent: event.source === parent,
      ports: event.ports.length,
    });
  };
  addEventListener('message', (event) => {
    receive(event, 'window');
    // Hear a transferred port too, without starting it: the game's own listener starts it.
    for (const port of event.ports) port.addEventListener('message', (message) => receive(message, 'port'));
  });
}

/** What a game's document holds after a run (packet K5a, H19), as `listStorage` reads it. */
export interface StorageListing {
  cookie: string;
  localStorage: string[];
  sessionStorage: string[];
  databases: string[];
  /** Every Cache Storage entry: its cache, its URL and the SHA-256 of its body, hex. */
  caches: { cache: string; url: string; sha256: string }[];
  /** What could not be listed, and why. */
  problems: string[];
}

/** Lists, in the game's current document, its cookies and every kind of storage it can write. */
export function listStorage(frame: Frame): Promise<StorageListing> {
  return frame.evaluate(async () => {
    const out: StorageListing = {
      cookie: '',
      localStorage: [],
      sessionStorage: [],
      databases: [],
      caches: [],
      problems: [],
    };
    const attempt = async (what: string, read: () => unknown) => {
      try {
        await read();
      } catch (error) {
        out.problems.push(`${what}: ${String(error)}`);
      }
    };
    await attempt('document.cookie', () => {
      out.cookie = document.cookie;
    });
    await attempt('localStorage', () => {
      out.localStorage = Object.keys(localStorage);
    });
    await attempt('sessionStorage', () => {
      out.sessionStorage = Object.keys(sessionStorage);
    });
    await attempt('indexedDB.databases', async () => {
      out.databases = (await indexedDB.databases()).map((db) => String(db.name));
    });
    await attempt('caches', async () => {
      for (const name of await caches.keys()) {
        const cache = await caches.open(name);
        for (const request of await cache.keys()) {
          const response = await cache.match(request);
          const body = response ? await response.arrayBuffer() : new ArrayBuffer(0);
          const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', body));
          const sha256 = Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
          out.caches.push({ cache: name, url: request.url, sha256 });
        }
      }
    });
    return out;
  });
}

/** The built file a URL names inside `folderUrl`, or `undefined` when it is outside the folder or not in `dist`. */
export function builtFile(url: string, folderUrl: string, dist: string): string | undefined {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return undefined;
  }
  const path = `${parsed.origin}${parsed.pathname}`;
  if (!path.startsWith(folderUrl)) return undefined;
  const file = resolve(dist, decodeURIComponent(path.slice(folderUrl.length)));
  return file.startsWith(`${resolve(dist)}/`) && existsSync(file) ? file : undefined;
}

/**
 * The Cache Storage entries that are not the game's own built files: a URL outside `folderUrl`, or a body that differs
 * from the file of that name in `dist`.
 */
export function foreignCacheEntries(listing: StorageListing, folderUrl: string, dist: string): string[] {
  return listing.caches.flatMap((entry) => {
    const url = new URL(entry.url);
    const path = `${url.origin}${url.pathname}`;
    if (!path.startsWith(folderUrl)) return [`${entry.url}: outside ${folderUrl}`];
    const file = resolve(dist, decodeURIComponent(path.slice(folderUrl.length)));
    if (!file.startsWith(`${resolve(dist)}/`) || !existsSync(file)) return [`${entry.url}: not a built file`];
    const sha256 = createHash('sha256').update(readFileSync(file)).digest('hex');
    return sha256 === entry.sha256 ? [] : [`${entry.url}: its body differs from the built file`];
  });
}

/** The fake hub's record, as `hub/hub.js` keeps it. */
export interface HubRecord {
  /** Every message from the game: on the window (before `init`, and ignored after it) or on the session's port. */
  fromGame: { at: number; origin: string; via: 'window' | 'port'; data: unknown }[];
  fromOthers: { origin: string; data: unknown }[];
  toGame: { at: number; data: { type: string; requestId?: string } }[];
  initAt: number | null;
  readyAt: number | null;
  backed: { requestId: string; stay: unknown; after: number }[];
  left: boolean;
  saves: unknown[];
}

export interface HubConfig {
  readonly gameUrl: string;
  readonly id: string;
  readonly version: string;
  readonly saveBytes: number;
  readonly seed: number;
  readonly save: unknown;
  readonly locale: 'vi' | 'en';
  readonly muted: boolean;
  /** The theme in `init`; `null` leaves it out, as a hub before ADR-0013 does. */
  readonly theme: 'light' | 'dark' | null;
  /** The insets in `init`; `null` leaves them out, as a hub does for a game that has its bar (ADR-0018). */
  readonly insets: Insets | null;
  readonly encodeHub: boolean;
}

/** A request the page made: its URL, and whether a frame other than the hub's page made it. */
export interface PageRequest {
  readonly url: string;
  readonly fromGame: boolean;
}

/** One page with the fake hub, instrumented, with the game framed. */
export interface HubPage {
  readonly page: Page;
  readonly pageErrors: string[];
  readonly requests: PageRequest[];
  record(): Promise<HubRecord>;
  /** The game's frame, once attached. */
  gameFrame(): Promise<Frame>;
  /** The instrumentation's record in the game's current document. */
  frameRecord(): Promise<FrameRecord>;
  /** Waits until `ready` arrives or the handshake limit passes; true when it arrived. */
  waitForReady(): Promise<boolean>;
}

export async function openHub(page: Page, servers: Servers, config: Partial<HubConfig> & Pick<HubConfig, 'gameUrl'>) {
  const pageErrors: string[] = [];
  const requests: PageRequest[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('request', (request) => {
    let fromGame = true;
    try {
      fromGame = request.frame() !== page.mainFrame();
    } catch {
      // A worker's request has no frame; only the game runs workers.
    }
    requests.push({ url: request.url(), fromGame });
  });
  await page.addInitScript(instrument);
  await page.goto(`${servers.hub.origin}/`);
  const full: HubConfig = {
    id: 'probe',
    version: '0.0.0',
    saveBytes: 65536,
    seed: 2654435769,
    save: null,
    locale: 'en',
    muted: false,
    theme: 'light',
    insets: null,
    encodeHub: true,
    ...config,
  };
  await page.evaluate((options) => (window as unknown as FakeHubWindow).fakeHub.start(options), full);

  const hub: HubPage = {
    page,
    pageErrors,
    requests,
    record: () => page.evaluate(() => (window as unknown as FakeHubWindow).fakeHub.record()),
    gameFrame: async () => {
      const handle = await page.waitForSelector('iframe', { state: 'attached' });
      const frame = await handle.contentFrame();
      if (!frame) throw new Error('the game frame has no content');
      return frame;
    },
    frameRecord: async () => {
      const frame = await hub.gameFrame();
      return frame.evaluate(() => (globalThis as unknown as { __toheConformance: FrameRecord }).__toheConformance);
    },
    waitForReady: async () => {
      try {
        await page.waitForFunction(() => (window as unknown as FakeHubWindow).fakeHub.record().readyAt !== null, null, {
          timeout: HANDSHAKE_TIMEOUT_MS + 1_000,
        });
        return true;
      } catch {
        return false;
      }
    },
  };
  return hub;
}

interface FakeHubWindow {
  fakeHub: {
    start(config: HubConfig): void;
    pause(): void;
    resume(): void;
    settings(theme: 'light' | 'dark', muted: boolean): void;
    back(requestId: string): void;
    record(): HubRecord;
  };
}

/** How long the kit waits for a game's service worker to become active (packet K5c, O7). `[A]`: not measured. */
export const WORKER_WAIT_MS = 10_000;

/**
 * Waits, in the game's document, until the service worker that controls its folder is activated. Resolves with the
 * worker's state, or with why there is none. Runs in the browser (`frame.evaluate`).
 */
export async function waitForWorker(timeout: number): Promise<string> {
  const container = navigator.serviceWorker;
  if (!container) return 'the browser offers no service workers here';
  const late = new Promise<undefined>((done) => setTimeout(() => done(undefined), timeout));
  const registration = await Promise.race([container.ready, late]);
  const worker = registration?.active;
  if (!worker) return `no service worker became active within ${timeout} ms`;
  if (worker.state !== 'activated') {
    const activated = new Promise<void>((done) =>
      worker.addEventListener('statechange', () => worker.state === 'activated' && done()),
    );
    await Promise.race([activated, late]);
  }
  return worker.state;
}

/** Registers the fake hub's own worker (`hub/sw.js`), so the hub's page opens offline, and waits until it is active. */
export async function keepHubOffline(hub: HubPage): Promise<string> {
  await hub.page.evaluate(() => navigator.serviceWorker.register('/sw.js'));
  return hub.page.evaluate(waitForWorker, WORKER_WAIT_MS);
}

/** The URL of a game's entry on its own origin. */
export function gameUrl(servers: Servers, manifest: GameManifest): string {
  return `${servers.games.origin}${gamePath(manifest.version)}${manifest.entry}`;
}

export const pause = (hub: HubPage) => hub.page.evaluate(() => (window as unknown as FakeHubWindow).fakeHub.pause());
export const resume = (hub: HubPage) => hub.page.evaluate(() => (window as unknown as FakeHubWindow).fakeHub.resume());
export const sendSettings = (hub: HubPage, theme: 'light' | 'dark', muted: boolean) =>
  hub.page.evaluate(
    ([t, m]) => (window as unknown as FakeHubWindow).fakeHub.settings(t as 'light' | 'dark', m as boolean),
    [theme, muted] as const,
  );

let backs = 0;
/** Asks the game about a "back" and waits for its answer: what it said, or `undefined` when it said nothing in time. */
export async function goBack(hub: HubPage, timeout: number): Promise<HubRecord['backed'][number] | undefined> {
  backs += 1;
  const requestId = `kit-${backs}`;
  await hub.page.evaluate((id) => (window as unknown as FakeHubWindow).fakeHub.back(id), requestId);
  const answer = (record: HubRecord) => record.backed.find((backed) => backed.requestId === requestId);
  return answer(
    await until(
      () => hub.record(),
      (record) => answer(record) !== undefined,
      timeout,
    ),
  );
}

/** Polls `read` until `done` holds or `timeout` ms pass; returns the last value read. */
export async function until<T>(read: () => Promise<T>, done: (value: T) => boolean, timeout = 5_000): Promise<T> {
  const end = Date.now() + timeout;
  let value = await read();
  while (!done(value) && Date.now() < end) {
    await new Promise((wake) => setTimeout(wake, 50));
    value = await read();
  }
  return value;
}
