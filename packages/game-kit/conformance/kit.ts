// What the specs share: the servers, the instrumentation of the game's frame, and one scripted session with the fake
// hub. Runs in Playwright's Node process. Packet K10; spec: docs/architecture/contracts/game-contract.md.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Frame, Page } from '@playwright/test';
import { type GameManifest, HANDSHAKE_TIMEOUT_MS, manifestSchema } from '@toheplay/contract';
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

/** The hub on one origin and a game's folder on another, served with the production headers. */
export async function startServers(
  root: string,
  id: string,
  version: string,
  omitHeaders: readonly string[] = [],
): Promise<Servers> {
  const hub = await startHubServer();
  const games = await startGameServer({ root, id, version, playersOrigin: hub.origin, omitHeaders });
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
  received: { type: unknown; requestId: unknown; origin: string; fromParent: boolean; ports: number }[];
}

/**
 * Runs in every document of the page before its own scripts (Playwright's init script, which no CSP blocks): records
 * CSP violations, uncaught errors and the messages the document receives.
 */
export function instrument(): void {
  const record: FrameRecord = { violations: [], errors: [], received: [] };
  Object.defineProperty(globalThis, '__toheConformance', { value: record });
  addEventListener('securitypolicyviolation', (event) => {
    record.violations.push({ directive: event.violatedDirective, blocked: event.blockedURI, sample: event.sample });
  });
  addEventListener('error', (event) => {
    record.errors.push(String(event.error ?? event.message));
  });
  addEventListener('unhandledrejection', (event) => {
    record.errors.push(`unhandled rejection: ${String(event.reason)}`);
  });
  addEventListener('message', (event) => {
    const data = event.data as { type?: unknown; requestId?: unknown } | null;
    record.received.push({
      type: typeof data === 'object' && data !== null ? data.type : undefined,
      requestId: typeof data === 'object' && data !== null ? data.requestId : undefined,
      origin: event.origin,
      fromParent: event.source === parent,
      ports: event.ports.length,
    });
  });
}

/** The fake hub's record, as `hub/hub.js` keeps it. */
export interface HubRecord {
  fromGame: { at: number; origin: string; data: unknown }[];
  fromOthers: { origin: string; data: unknown }[];
  toGame: { at: number; data: { type: string; requestId?: string } }[];
  initAt: number | null;
  readyAt: number | null;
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
    locale: 'vi',
    muted: false,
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
    record(): HubRecord;
  };
}

/** The URL of a game's entry on the games server. */
export function gameUrl(servers: Servers, manifest: GameManifest): string {
  return `${servers.games.origin}${gamePath(manifest.id, manifest.version)}${manifest.entry}`;
}

export const pause = (hub: HubPage) => hub.page.evaluate(() => (window as unknown as FakeHubWindow).fakeHub.pause());
export const resume = (hub: HubPage) => hub.page.evaluate(() => (window as unknown as FakeHubWindow).fakeHub.resume());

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
