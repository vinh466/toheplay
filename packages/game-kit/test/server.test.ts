import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { gameFileHeaders } from '../src/headers.ts';
import { resolveMountedFile, type StaticServer, startGameServer } from '../src/server.ts';

const players = 'http://127.0.0.1:7300';
let root = '';
let outside = '';
let server: StaticServer;

/** A raw GET, so paths like `/../` reach the server as written. */
function get(
  path: string,
  method = 'GET',
): Promise<{ status: number; headers: Record<string, unknown>; body: string }> {
  const { port } = new URL(server.origin);
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path, method }, (res) => {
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

beforeAll(async () => {
  const base = mkdtempSync(join(tmpdir(), 'toheplay-game-kit-server-'));
  root = join(base, 'dist');
  outside = join(base, 'secret.txt');
  mkdirSync(join(root, 'assets'), { recursive: true });
  writeFileSync(join(root, 'index.html'), '<!doctype html>');
  writeFileSync(join(root, 'assets', 'main.js'), 'export {};');
  writeFileSync(outside, 'secret');
  server = await startGameServer({ root, id: 'hello', version: '1.0.0', playersOrigin: players });
});

afterAll(async () => {
  await server?.close();
  if (root) rmSync(join(root, '..'), { recursive: true, force: true });
});

describe('the game server', () => {
  it('binds to 127.0.0.1', () => {
    expect(server.origin).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
  });

  it('serves a file under /<id>/<version>/ with the production headers and its type', async () => {
    const response = await get('/hello/1.0.0/assets/main.js');
    expect(response.status).toBe(200);
    expect(response.body).toBe('export {};');
    expect(response.headers['content-type']).toBe('text/javascript; charset=utf-8');
    for (const [name, value] of Object.entries(gameFileHeaders(players))) {
      expect(response.headers[name.toLowerCase()], name).toBe(value);
    }
  });

  it('answers HEAD without a body', async () => {
    const response = await get('/hello/1.0.0/index.html', 'HEAD');
    expect(response.status).toBe(200);
    expect(response.body).toBe('');
  });

  it.each([
    '/hello/1.0.0/',
    '/hello/1.0.0',
    '/hello/1.0.0/assets',
    '/hello/1.0.0/missing.js',
    '/hello/2.0.0/index.html',
    '/index.html',
    '/hello/1.0.0/../secret.txt',
    '/hello/1.0.0/%2e%2e/%2e%2e/secret.txt',
    '/hello/1.0.0/assets/..%2f..%2fsecret.txt',
    '/hello/1.0.0/%00',
    '/hello/1.0.0/%E0%A4%A',
  ])('answers 404 for %s, never cached', async (path) => {
    const response = await get(path);
    expect(response.status).toBe(404);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body).not.toContain('secret');
  });

  it('refuses other methods', async () => {
    const response = await get('/hello/1.0.0/index.html', 'POST');
    expect(response.status).toBe(405);
    expect(response.headers.allow).toBe('GET, HEAD');
  });

  it('records every request', () => {
    expect(server.requests.length).toBeGreaterThan(0);
    expect(server.requests.every((r) => typeof r.status === 'number')).toBe(true);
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
