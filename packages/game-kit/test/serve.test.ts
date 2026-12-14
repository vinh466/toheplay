import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { gameFileHeaders } from '../src/headers.ts';
import { HEALTH_PATH, readServeConfig, serveGames } from '../src/serve.ts';

const players = 'https://toheplay.example';
let base = '';

function get(
  origin: string,
  path: string,
  host: string,
): Promise<{ status: number; headers: Record<string, unknown> }> {
  const { port } = new URL(origin);
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path, headers: { host } }, (res) => {
      res.resume();
      res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers }));
    });
    req.on('error', reject);
    req.end();
  });
}

beforeAll(() => {
  base = mkdtempSync(join(tmpdir(), 'toheplay-game-kit-serve-'));
  const dist = join(base, 'games', 'hello', 'dist');
  mkdirSync(dist, { recursive: true });
  writeFileSync(join(dist, 'index.html'), '<!doctype html>');
  writeFileSync(join(dist, 'sw.js'), 'self.addEventListener("fetch", () => {});');
  const manifest = { id: 'hello', version: '1.2.3', protocol: 1, entry: 'index.html', title: { vi: 'a', en: 'a' } };
  writeFileSync(join(dist, 'game.json'), JSON.stringify({ ...manifest, capabilities: [] }));
  mkdirSync(join(base, 'empty'), { recursive: true });
});

afterAll(() => {
  if (base) rmSync(base, { recursive: true, force: true });
});

describe('readServeConfig', () => {
  it('needs the players origin, and defaults the rest to a local server on games/', () => {
    expect(readServeConfig({ TOHE_PLAYERS_ORIGIN: players }, '/repo')).toEqual({
      ok: true,
      config: { playersOrigin: players, host: '127.0.0.1', port: 7400, gamesDir: '/repo/games' },
    });
    const env = { TOHE_PLAYERS_ORIGIN: players, TOHE_GAMES_HOST: '0.0.0.0', TOHE_GAMES_PORT: '8080' };
    expect(readServeConfig({ ...env, TOHE_GAMES_DIR: '/app/games' }, '/repo')).toEqual({
      ok: true,
      config: { playersOrigin: players, host: '0.0.0.0', port: 8080, gamesDir: '/app/games' },
    });
  });

  it.each([
    [{}, /TOHE_PLAYERS_ORIGIN/],
    [{ TOHE_PLAYERS_ORIGIN: 'https://toheplay.example/' }, /TOHE_PLAYERS_ORIGIN/],
    [{ TOHE_PLAYERS_ORIGIN: 'toheplay.example' }, /TOHE_PLAYERS_ORIGIN/],
    [{ TOHE_PLAYERS_ORIGIN: players, TOHE_GAMES_PORT: '80a' }, /TOHE_GAMES_PORT/],
    [{ TOHE_PLAYERS_ORIGIN: players, TOHE_GAMES_PORT: '70000' }, /TOHE_GAMES_PORT/],
    [{ TOHE_PLAYERS_ORIGIN: players, TOHE_GAMES_PORT: '0' }, /TOHE_GAMES_PORT/],
  ])('refuses %j, naming the setting and never its value', (environment, problem) => {
    const read = readServeConfig(environment, '/repo');
    expect(read.ok).toBe(false);
    if (read.ok) return;
    expect(read.problems.join('\n')).toMatch(problem);
    expect(read.problems.join('\n')).not.toContain('80a');
  });
});

describe('serveGames', () => {
  it('refuses a folder that holds no built game', async () => {
    const config = { playersOrigin: players, host: '127.0.0.1', port: 0, gamesDir: join(base, 'empty') };
    await expect(serveGames(config)).rejects.toThrow(/TOHE_GAMES_DIR: no built game/);
  });

  it("serves each game on its host with the kit's headers, and the probe on any other host", async () => {
    const config = { playersOrigin: players, host: '127.0.0.1', port: 0, gamesDir: join(base, 'games') };
    const { server, games } = await serveGames(config);
    try {
      expect(games).toEqual(['hello@1.2.3']);
      const worker = await get(server.origin, '/1.2.3/sw.js', 'hello.games.toheplay.example');
      expect(worker.status).toBe(200);
      for (const [name, value] of Object.entries(gameFileHeaders(players, 'sw.js'))) {
        expect(worker.headers[name.toLowerCase()], name).toBe(value);
      }
      expect((await get(server.origin, HEALTH_PATH, '10.42.0.7:8080')).status).toBe(200);
      expect((await get(server.origin, HEALTH_PATH, 'hello.games.toheplay.example')).status).toBe(404);
      expect(server.requests).toEqual([]);
    } finally {
      await server.close();
    }
  });
});
