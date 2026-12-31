import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { networkInterfaces, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { gameFileHeaders } from '../src/headers.ts';
import {
  findBuiltGames,
  gameIdFromHost,
  resolveMountedFile,
  type StaticServer,
  startGameServer,
  startHostGamesServer,
} from '../src/server.ts';

const players = 'http://127.0.0.1:7300';
let base = '';
let root = '';
let otherRoot = '';
let server: StaticServer;
let other: StaticServer;
let byHost: StaticServer;

/** A raw GET, so paths like `/../` reach the server as written. */
function get(
  on: StaticServer,
  path: string,
  method = 'GET',
  host?: string,
): Promise<{ status: number; headers: Record<string, unknown>; body: string }> {
  const { port } = new URL(on.origin);
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path, method, headers: host ? { host } : {} }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk: string) => {
        body += chunk;
      });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
    });
    req.on('error', reject);
    req.end();
  });
}

/** A built game under `<base>/games/<folder>/dist`, with its manifest and the files given. */
function builtGame(folder: string, id: string, version: string, files: Record<string, string>): string {
  const dist = join(base, 'games', folder, 'dist');
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(join(dist, name, '..'), { recursive: true });
    writeFileSync(join(dist, name), content);
  }
  const manifest = { id, version, protocol: 1, entry: 'index.html', title: { vi: id, en: id }, capabilities: [] };
  writeFileSync(join(dist, 'game.json'), JSON.stringify(manifest));
  return dist;
}

beforeAll(async () => {
  base = mkdtempSync(join(tmpdir(), 'toheplay-game-kit-server-'));
  root = builtGame('hello', 'hello', '1.0.0', {
    'index.html': '<!doctype html>',
    'assets/main.js': 'export {};',
    'sw.js': 'self.addEventListener("fetch", () => {});',
    'assets/sw.js': 'not the worker',
  });
  otherRoot = builtGame('other-folder', 'other', '1.0.0', {
    'index.html': '<!doctype html><title>other</title>',
    'only-other.js': 'other',
  });
  writeFileSync(join(base, 'games', 'secret.txt'), 'secret');
  mkdirSync(join(base, 'games', 'unbuilt'), { recursive: true });
  server = await startGameServer({ root, version: '1.0.0', playersOrigin: players });
  other = await startGameServer({ root: otherRoot, version: '1.0.0', playersOrigin: players });
  byHost = await startHostGamesServer({ gamesDir: join(base, 'games'), playersOrigin: players });
});

afterAll(async () => {
  await Promise.all([server?.close(), other?.close(), byHost?.close()]);
  if (base) rmSync(base, { recursive: true, force: true });
});

describe('the game server, one game per origin', () => {
  it('binds to 127.0.0.1', () => {
    expect(server.origin).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
  });

  it('serves a file under /<version>/ with the production headers and its type', async () => {
    const response = await get(server, '/1.0.0/assets/main.js');
    expect(response.status).toBe(200);
    expect(response.body).toBe('export {};');
    expect(response.headers['content-type']).toBe('text/javascript; charset=utf-8');
    for (const [name, value] of Object.entries(gameFileHeaders(players))) {
      expect(response.headers[name.toLowerCase()], name).toBe(value);
    }
  });

  it('serves the worker, sw.js at the top of the folder, no-cache and with every other production header', async () => {
    const response = await get(server, '/1.0.0/sw.js');
    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toBe('text/javascript; charset=utf-8');
    expect(response.headers['cache-control']).toBe('no-cache');
    expect(response.headers['service-worker-allowed']).toBeUndefined();
    for (const [name, value] of Object.entries(gameFileHeaders(players, 'sw.js'))) {
      expect(response.headers[name.toLowerCase()], name).toBe(value);
    }
    expect((await get(server, '/1.0.0/assets/sw.js')).headers['cache-control']).toBe(
      'public, max-age=31536000, immutable',
    );
  });

  it('answers HEAD without a body', async () => {
    const response = await get(server, '/1.0.0/index.html', 'HEAD');
    expect(response.status).toBe(200);
    expect(response.body).toBe('');
  });

  it.each([
    '/1.0.0/',
    '/1.0.0',
    '/1.0.0/assets',
    '/1.0.0/missing.js',
    '/2.0.0/index.html',
    '/hello/1.0.0/index.html',
    '/index.html',
    '/1.0.0/../secret.txt',
    '/1.0.0/%2e%2e/%2e%2e/%2e%2e/%2e%2e/games/secret.txt',
    '/1.0.0/assets/..%2f..%2f..%2f..%2fsecret.txt',
    '/1.0.0/%00',
    '/1.0.0/%E0%A4%A',
  ])('answers 404 for %s, never cached', async (path) => {
    const response = await get(server, path);
    expect(response.status).toBe(404);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['x-robots-tag']).toBe('noindex');
    expect(response.body).not.toContain('secret');
  });

  it("serves none of another game's files on a game's origin", async () => {
    expect(server.origin).not.toBe(other.origin);
    expect((await get(other, '/1.0.0/only-other.js')).status).toBe(200);
    expect((await get(server, '/1.0.0/only-other.js')).status).toBe(404);
    expect((await get(server, '/1.0.0/index.html')).body).toBe('<!doctype html>');
    expect((await get(other, '/1.0.0/assets/main.js')).status).toBe(404);
  });

  it('refuses other methods', async () => {
    const response = await get(server, '/1.0.0/index.html', 'POST');
    expect(response.status).toBe(405);
    expect(response.headers.allow).toBe('GET, HEAD');
  });

  it('records every request, and when it came', async () => {
    const from = Date.now();
    await get(server, '/1.0.0/index.html');
    const { at } = server.requests.at(-1) ?? { at: 0 };
    expect(at).toBeGreaterThanOrEqual(from);
    expect(at).toBeLessThanOrEqual(Date.now());
    expect(server.requests.every((r) => typeof r.status === 'number')).toBe(true);
  });
});

describe('the games server that picks the game from Host (dev)', () => {
  it.each([
    ['a manifest that is not JSON', '{', /is not JSON/],
    ['a manifest that does not parse', JSON.stringify({ id: 'x' }), /is invalid/],
  ])('refuses %s', (_, content, message) => {
    const dir = mkdtempSync(join(tmpdir(), 'toheplay-game-kit-bad-'));
    mkdirSync(join(dir, 'x', 'dist'), { recursive: true });
    writeFileSync(join(dir, 'x', 'dist', 'game.json'), content);
    expect(() => findBuiltGames(dir)).toThrow(message);
    rmSync(dir, { recursive: true, force: true });
  });

  it('refuses two built games with the same id', () => {
    const dir = mkdtempSync(join(tmpdir(), 'toheplay-game-kit-twice-'));
    const manifest = { id: 'same', version: '1.0.0', protocol: 1, entry: 'index.html', title: { vi: 'a', en: 'a' } };
    for (const folder of ['a', 'b']) {
      mkdirSync(join(dir, folder, 'dist'), { recursive: true });
      writeFileSync(join(dir, folder, 'dist', 'game.json'), JSON.stringify({ ...manifest, capabilities: [] }));
    }
    expect(() => findBuiltGames(dir)).toThrow(/two built games have the id "same"/);
    rmSync(dir, { recursive: true, force: true });
  });

  it('finds every built game by the id in its manifest, not its folder', () => {
    expect(findBuiltGames(join(base, 'games')).map((g) => [g.id, g.version])).toEqual(
      expect.arrayContaining([
        ['hello', '1.0.0'],
        ['other', '1.0.0'],
      ]),
    );
    expect(findBuiltGames(join(base, 'nothing-here'))).toEqual([]);
  });

  it.each([
    ['game-hello.toheplay.localhost:8443', 'hello'],
    ['game-hello.toheplay.localhost', 'hello'],
    ['Game-Quiet-Garden.toheplay.io.vn', 'quiet-garden'],
    [`game-${'a'.repeat(58)}.toheplay.vn`, 'a'.repeat(58)],
    [`game-${'a'.repeat(59)}.toheplay.vn`, undefined],
    ['game-.toheplay.localhost', undefined],
    ['game-a_b.toheplay.localhost', undefined],
    ['game-hello.', undefined],
    ['game-hello', undefined],
    ['toheplay.localhost:8443', undefined],
    ['www.toheplay.localhost', undefined],
    // The shape of ADR-0008, superseded by ADR-0010: refused.
    ['hello.games.toheplay.localhost', undefined],
    ['games.toheplay.localhost', undefined],
    [undefined, undefined],
  ])('reads the game id of %s as %s', (host, id) => {
    expect(gameIdFromHost(host)).toBe(id);
  });

  it("serves a game's files on its host, with the production headers", async () => {
    const response = await get(byHost, '/1.0.0/assets/main.js', 'GET', 'game-hello.toheplay.localhost:8443');
    expect(response.status).toBe(200);
    expect(response.body).toBe('export {};');
    expect(response.headers['content-security-policy']).toBe(gameFileHeaders(players)['Content-Security-Policy']);
    const others = await get(byHost, '/1.0.0/only-other.js', 'GET', 'game-other.toheplay.localhost:8443');
    expect(others.status).toBe(200);
  });

  it("serves none of another game's files on a game's host", async () => {
    expect((await get(byHost, '/1.0.0/only-other.js', 'GET', 'game-hello.toheplay.localhost:8443')).status).toBe(404);
    expect((await get(byHost, '/1.0.0/assets/main.js', 'GET', 'game-other.toheplay.localhost:8443')).status).toBe(404);
  });

  it.each([
    ['an unknown game', 'game-nope.toheplay.localhost', '/1.0.0/index.html'],
    ['a game folder without a build', 'game-unbuilt.toheplay.localhost', '/1.0.0/index.html'],
    ['the folder of a game, not its id', 'game-other-folder.toheplay.localhost', '/1.0.0/index.html'],
    ['the old shape of a game host (ADR-0008)', 'hello.games.toheplay.localhost', '/1.0.0/index.html'],
    ['a platform host', 'www.toheplay.localhost', '/1.0.0/index.html'],
    ['the players host', 'toheplay.localhost', '/1.0.0/index.html'],
    ['a path outside the folder', 'game-hello.toheplay.localhost', '/1.0.0/../../secret.txt'],
  ])('answers 404 for %s', async (_, host, path) => {
    const response = await get(byHost, path, 'GET', host);
    expect(response.status).toBe(404);
    expect(response.body).not.toContain('secret');
  });
});

/** The status a GET of `/` gets from `address:port`, or the error code of the connection. */
function statusAt(address: string, port: number): Promise<number | string> {
  return new Promise((resolve) => {
    const req = request({ host: address, port, path: '/', timeout: 2000 }, (res) => {
      res.resume();
      resolve(res.statusCode ?? 0);
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', (error: NodeJS.ErrnoException) => resolve(error.code ?? error.message));
    req.end();
  });
}

/** An IPv4 address of this machine that is not loopback, when it has one. */
function outsideAddress(): string | undefined {
  for (const list of Object.values(networkInterfaces())) {
    for (const entry of list ?? []) if (entry.family === 'IPv4' && !entry.internal) return entry.address;
  }
  return undefined;
}

describe('the games service options (packet K9a, D3)', () => {
  let open: StaticServer;
  const health = '/healthz';

  beforeAll(async () => {
    open = await startHostGamesServer({
      gamesDir: join(base, 'games'),
      playersOrigin: players,
      host: '0.0.0.0',
      healthPath: health,
      recordRequests: false,
    });
  });

  afterAll(async () => {
    await open?.close();
  });

  it('listens on the address it is given, and on 127.0.0.1 only by default', async () => {
    expect(open.origin).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    expect(byHost.origin).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    const response = await get(open, '/1.0.0/assets/main.js', 'GET', 'game-hello.toheplay.localhost');
    expect(response.status).toBe(200);
    expect(response.headers['content-security-policy']).toBe(gameFileHeaders(players)['Content-Security-Policy']);
    const address = outsideAddress();
    if (address === undefined) return;
    expect(await statusAt(address, Number(new URL(open.origin).port))).toBe(404);
    expect(await statusAt(address, Number(new URL(byHost.origin).port))).toBe('ECONNREFUSED');
  });

  it('answers the health path with 200 ok on a host that names no game, never cached', async () => {
    for (const host of ['10.42.0.7:8080', '127.0.0.1', 'games.toheplay.localhost']) {
      const response = await get(open, health, 'GET', host);
      expect(response.status).toBe(200);
      expect(response.body).toBe('ok\n');
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.headers['x-robots-tag']).toBe('noindex');
    }
    expect((await get(open, health, 'HEAD', '10.42.0.7:8080')).body).toBe('');
    expect((await get(open, health, 'POST', '10.42.0.7:8080')).status).toBe(405);
  });

  it("never answers the health path on a game's host, nor any other path on another host", async () => {
    expect((await get(open, health, 'GET', 'game-hello.toheplay.localhost')).status).toBe(404);
    expect((await get(open, `${health}/`, 'GET', '10.42.0.7:8080')).status).toBe(404);
    expect((await get(open, '/', 'GET', '10.42.0.7:8080')).status).toBe(404);
    expect((await get(byHost, health, 'GET', '10.42.0.7:8080')).status).toBe(404);
  });

  it('keeps no list of requests with recordRequests: false', () => {
    expect(open.requests).toEqual([]);
    expect(byHost.requests.length).toBeGreaterThan(0);
  });
});

describe('resolveMountedFile', () => {
  const mounts = [{ prefix: '/g/1/', root: '/srv/g' }];

  it('stays inside the mount', () => {
    expect(resolveMountedFile(mounts, '/g/1/a/b.js')).toBe('/srv/g/a/b.js');
    expect(resolveMountedFile(mounts, '/g/1/a/../../x')).toBeUndefined();
    expect(resolveMountedFile(mounts, '/g/1/a//b.js')).toBeUndefined();
    expect(resolveMountedFile(mounts, '/g/1/a\\..\\x')).toBeUndefined();
  });

  it('serves the index only when the mount names one', () => {
    expect(resolveMountedFile(mounts, '/g/1/')).toBeUndefined();
    expect(resolveMountedFile([{ ...mounts[0], index: 'index.html' } as never], '/g/1/')).toBe('/srv/g/index.html');
  });
});
