import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { loadHubGames, parseGameOrigins } from '../scripts/hub-games.ts';
import { GAME_SANDBOX, gameDocumentUrl, isFromFrame } from '../src/host/game-frame.ts';
import { acquireLock, sessionLockName } from '../src/host/lock.ts';
import { originFor } from '../src/origins.ts';
import { game, settle } from './support.ts';

const dirs: string[] = [];
afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

function gamesDir(manifests: Record<string, unknown>): string {
  const dir = mkdtempSync(join(tmpdir(), 'toheplay-play-games-'));
  dirs.push(dir);
  for (const [folder, manifest] of Object.entries(manifests)) {
    mkdirSync(join(dir, folder));
    writeFileSync(join(dir, folder, 'game.json'), typeof manifest === 'string' ? manifest : JSON.stringify(manifest));
  }
  return dir;
}

const manifest = (id: string) => ({
  id,
  version: '1.0.0',
  protocol: 1,
  entry: 'index.html',
  title: { vi: id, en: id },
  capabilities: ['save'],
});

describe('the games the build gives the hub (H3)', () => {
  it('reads every manifest, applies the default budget, and sorts by id', () => {
    const dir = gamesDir({
      b: {
        ...manifest('beta'),
        orientation: 'portrait',
        screen: 'whole',
        cover: 'cover.png',
        poster: 'poster.webp',
        logo: 'logo.webp',
        hook: { vi: 'Một dòng.', en: 'One line.' },
      },
      a: { ...manifest('alpha'), budgets: { saveBytes: 10 } },
    });
    mkdirSync(join(dir, 'no-manifest'));
    expect(loadHubGames([dir])).toEqual([
      {
        id: 'alpha',
        version: '1.0.0',
        entry: 'index.html',
        title: { vi: 'alpha', en: 'alpha' },
        capabilities: ['save'],
        saveBytes: 10,
        orientation: 'any',
        screen: 'bar',
      },
      {
        id: 'beta',
        version: '1.0.0',
        entry: 'index.html',
        title: { vi: 'beta', en: 'beta' },
        capabilities: ['save'],
        saveBytes: 65536,
        orientation: 'portrait',
        screen: 'whole',
        cover: 'cover.png',
        poster: 'poster.webp',
        logo: 'logo.webp',
        hook: { vi: 'Một dòng.', en: 'One line.' },
      },
    ]);
  });

  it.each([
    ['an invalid manifest', { x: { ...manifest('x'), protocol: 2 } }, /invalid: protocol/],
    ['a manifest that is not JSON', { x: '{' }, /not JSON/],
    ['an id over 63 characters', { x: manifest('a'.repeat(64)) }, /invalid: id/],
    ['two games with one id', { x: manifest('same'), y: manifest('same') }, /two games have the id "same"/],
    ['the id of the entry route', { x: manifest('join') }, /"join" is one of the hub's own paths/],
    ['the id of the profile route', { x: manifest('me') }, /"me" is one of the hub's own paths/],
    ['the id of the build assets', { x: manifest('assets') }, /"assets" is one of the hub's own paths/],
  ])('fails the build on %s', (_, manifests, message) => {
    expect(() => loadHubGames([gamesDir(manifests)])).toThrow(message);
  });

  const games = loadHubGames([gamesDir({ a: manifest('alpha'), b: manifest('beta') })]);

  it('takes no origin map when VITE_TOHE_GAME_ORIGINS is unset or empty', () => {
    expect(parseGameOrigins(undefined, games)).toBeNull();
    expect(parseGameOrigins(' ', games)).toBeNull();
  });

  it('takes a map that names an origin for every game', () => {
    const raw = JSON.stringify({
      alpha: 'https://127.0.0.1:1001',
      beta: 'https://127.0.0.1:1002',
      extra: 'https://x.y',
    });
    expect(parseGameOrigins(raw, games)).toEqual({ alpha: 'https://127.0.0.1:1001', beta: 'https://127.0.0.1:1002' });
  });

  it("refuses the hub's own origin for a game, when the build knows it", () => {
    const raw = JSON.stringify({ alpha: 'https://toheplay.vn', beta: 'https://game-b.toheplay.vn' });
    expect(() => parseGameOrigins(raw, games, 'https://toheplay.vn')).toThrow(/alpha the hub's own origin/);
    expect(parseGameOrigins(raw, games, 'https://other.vn')).toMatchObject({ alpha: 'https://toheplay.vn' });
  });

  it('matches only ids the map names itself, never inherited keys', () => {
    const named = loadHubGames([gamesDir({ c: manifest('constructor'), t: manifest('to-string') })]);
    expect(() => parseGameOrigins(JSON.stringify({ 'to-string': 'https://a.b' }), named)).toThrow(
      /no origin for constructor/,
    );
  });

  it.each([
    ['a game missing', { alpha: 'https://127.0.0.1:1001' }, /no origin for beta/],
    ['a value that is not an origin', { alpha: 'https://a.b/path', beta: 'https://c.d' }, /no http\(s\) origin/],
    ['two games on one origin', { alpha: 'https://a.b', beta: 'https://a.b' }, /share an origin/],
    ['an array', ['https://a.b'], /JSON object/],
  ])('fails the build on a map with %s', (_, map, message) => {
    expect(() => parseGameOrigins(JSON.stringify(map), games)).toThrow(message);
  });
});

describe("a game's origin (ADR-0010)", () => {
  const dev = { host: 'toheplay.localhost:8443', origin: 'https://toheplay.localhost:8443' };

  it('is game-<id>.<players host> by default', () => {
    expect(originFor('hello', dev, null)).toBe('https://game-hello.toheplay.localhost:8443');
    expect(originFor('hello', { host: 'toheplay.vn', origin: 'https://toheplay.vn' }, null)).toBe(
      'https://game-hello.toheplay.vn',
    );
  });

  it("follows the hub's scheme, http: on this machine (ADR-0020)", () => {
    const local = { host: 'uat.toheplay.localhost:7600', origin: 'http://uat.toheplay.localhost:7600' };
    expect(originFor('hello', local, null)).toBe('http://game-hello.uat.toheplay.localhost:7600');
  });

  it("is the build's map when it is set", () => {
    expect(originFor('hello', dev, { hello: 'https://127.0.0.1:4001' })).toBe('https://127.0.0.1:4001');
  });

  it("never matches an inherited key of the build's map", () => {
    expect(originFor('constructor', dev, { hello: 'https://127.0.0.1:4001' })).toBe(
      'https://game-constructor.toheplay.localhost:8443',
    );
  });

  it("throws when the game's origin is the hub's own", () => {
    expect(() => originFor('hello', dev, { hello: dev.origin })).toThrow(/hub's own origin/);
  });
});

describe('the frame seam (H4)', () => {
  it('frames the game with allow-scripts and allow-same-origin only', () => {
    expect(GAME_SANDBOX).toBe('allow-scripts allow-same-origin');
  });

  it('loads <origin>/<version>/<entry>#hub=<hub origin>', () => {
    expect(gameDocumentUrl(game, 'https://game-hello.toheplay.localhost:8443', 'https://toheplay.localhost:8443')).toBe(
      'https://game-hello.toheplay.localhost:8443/1.0.0/index.html#hub=https%3A%2F%2Ftoheplay.localhost%3A8443',
    );
  });

  it("accepts a message only from the frame's window and the game's origin", () => {
    const frame = {} as MessageEventSource;
    const origin = 'https://game-hello.toheplay.localhost:8443';
    expect(isFromFrame({ source: frame, origin }, frame, origin)).toBe(true);
    expect(isFromFrame({ source: {} as MessageEventSource, origin }, frame, origin)).toBe(false);
    expect(isFromFrame({ source: frame, origin: 'https://game-other.toheplay.localhost:8443' }, frame, origin)).toBe(
      false,
    );
    expect(isFromFrame({ source: frame, origin: 'null' }, frame, origin)).toBe(false);
    expect(isFromFrame({ source: null, origin }, null, origin)).toBe(false);
  });
});

describe('the session lock (H7)', () => {
  it('is named after the profile and the game', () => {
    expect(sessionLockName('p-1', 'hello')).toBe('tohe-session:p-1:hello');
  });

  it('is granted at once without navigator.locks', async () => {
    expect(await acquireLock(undefined, 'x', () => {}).granted).toBe(true);
  });

  it('waits in the queue while held elsewhere, and is granted when freed', async () => {
    const name = `test-${crypto.randomUUID()}`;
    const first = acquireLock(navigator.locks, name, () => {});
    expect(await first.granted).toBe(true);
    let waiting = 0;
    const second = acquireLock(navigator.locks, name, () => waiting++);
    let granted: boolean | undefined;
    void second.granted.then((value) => {
      granted = value;
    });
    await settle();
    expect(waiting).toBe(1);
    expect(granted).toBeUndefined();
    first.release();
    expect(await second.granted).toBe(true);
    second.release();
  });

  it('resolves false when released while waiting', async () => {
    const name = `test-${crypto.randomUUID()}`;
    const first = acquireLock(navigator.locks, name, () => {});
    await first.granted;
    const second = acquireLock(navigator.locks, name, () => {});
    await settle();
    second.release();
    expect(await second.granted).toBe(false);
    first.release();
  });
});
