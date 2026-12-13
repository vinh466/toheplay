// The E2E harness (packet K5a, H16): HTTPS on 127.0.0.1, a self-signed certificate made by openssl at start, the Play
// build on one port and each game on a port of its own, so each game has its own origin (ADR-0008). It takes its ports
// first, then makes the E2E build with `VITE_TOHE_GAME_ORIGINS`. Playwright runs it as global setup; the tests read
// the origins from the environment.
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import type { ServerResponse } from 'node:http';
import { createServer } from 'node:https';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { manifestSchema } from '@toheplay/contract';
import { contentType, type StaticServer, startGameServer, type Tls } from '@toheplay/game-kit';

export const appRoot = fileURLToPath(new URL('..', import.meta.url));
const repoRoot = resolve(appRoot, '../..');
const fixtures = join(appRoot, 'e2e/fixtures');

/**
 * Chromium's own flag to accept the self-signed certificate. Playwright's `ignoreHTTPSErrors` lets pages load, but
 * Chromium still refuses to register a service worker whose script came with a certificate error ("An SSL
 * certificate error occurred when fetching the script", Chromium 159, 2026-12-13); the flag lets it (packet K5c).
 */
export const CHROMIUM_ARGS = ['--ignore-certificate-errors'];

/** The environment through which the harness hands the origins to the tests. */
export const PLAY_ENV = 'TOHE_E2E_PLAY_ORIGIN';
export const GAMES_ENV = 'TOHE_E2E_GAME_ORIGINS';

/** The Play build's origin and each game's, as the harness set them. */
export function e2eOrigins(): { play: string; games: Record<string, string> } {
  const play = process.env[PLAY_ENV];
  const games = process.env[GAMES_ENV];
  if (!play || !games) throw new Error('the E2E harness did not run: start the suite with "pnpm e2e"');
  return { play, games: JSON.parse(games) as Record<string, string> };
}

function selfSignedCertificate(dir: string): Tls {
  const key = join(dir, 'key.pem');
  const cert = join(dir, 'cert.pem');
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-keyout',
      key,
      '-out',
      cert,
      '-days',
      '2',
      '-subj',
      '/CN=127.0.0.1',
      '-addext',
      'subjectAltName=IP:127.0.0.1',
    ],
    { stdio: 'ignore' },
  );
  return { key: readFileSync(key), cert: readFileSync(cert) };
}

/** Serves a Play build at /play/: a file when it exists, otherwise index.html (the SPA's routes). */
function startPlayServer(tls: Tls, dist: () => string): Promise<StaticServer & { port: number }> {
  const notFound = (response: ServerResponse) =>
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('not found\n');
  const server = createServer({ key: tls.key, cert: tls.cert }, (request, response) => {
    const path = decodeURIComponent(new URL(request.url ?? '/', 'https://x').pathname);
    if (path !== '/play' && !path.startsWith('/play/')) return notFound(response);
    const root = dist();
    const file = resolve(root, path.slice('/play/'.length) || 'index.html');
    if (file !== root && !file.startsWith(root + sep)) return notFound(response);
    void stat(file)
      .then((info) => (info.isFile() ? file : join(root, 'index.html')))
      .catch(() => join(root, 'index.html'))
      .then(async (served) => {
        const body = await readFile(served);
        response.writeHead(200, { 'Content-Type': contentType(served), 'Cache-Control': 'no-store' }).end(body);
      })
      .catch(() => notFound(response));
  });
  return new Promise((done, fail) => {
    server.once('error', fail);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      done({
        origin: `https://127.0.0.1:${port}`,
        port,
        requests: [],
        close: () =>
          new Promise((closed) => {
            server.close(() => closed());
            server.closeAllConnections();
          }),
      });
    });
  });
}

/** A game the harness serves: its built folder, id and version. */
interface ServedGame {
  readonly dist: string;
  readonly id: string;
  readonly version: string;
}

function readGame(dist: string): ServedGame {
  const manifest = manifestSchema.parse(JSON.parse(readFileSync(join(dist, 'game.json'), 'utf8')));
  return { dist, id: manifest.id, version: manifest.version };
}

export default async function globalSetup(): Promise<() => Promise<void>> {
  const work = mkdtempSync(join(tmpdir(), 'toheplay-play-e2e-'));
  const closers: (() => Promise<void>)[] = [];
  try {
    const tls = selfSignedCertificate(work);
    const out = join(work, 'play');
    const play = await startPlayServer(tls, () => out);
    closers.push(play.close);

    // games/hello as built, and each fixture copied with the shared fixture.js.
    const helloDist = join(repoRoot, 'games/hello/dist');
    if (!existsSync(join(helloDist, 'game.json'))) throw new Error('e2e: build games/hello first (pnpm build)');
    const served = [readGame(helloDist)];
    for (const id of ['saver', 'wanderer', 'other-version']) {
      const dist = join(work, 'games', id);
      cpSync(join(fixtures, 'games', id), dist, { recursive: true });
      cpSync(join(fixtures, 'fixture.js'), join(dist, 'fixture.js'));
      served.push(readGame(dist));
    }
    const origins: Record<string, string> = {};
    for (const game of served) {
      const server = await startGameServer({ root: game.dist, version: game.version, playersOrigin: play.origin, tls });
      closers.push(server.close);
      origins[game.id] = server.origin;
    }

    // The E2E build, once the origins are known.
    const vite = join(createRequire(join(appRoot, 'package.json')).resolve('vite/package.json'), '../bin/vite.js');
    const build = spawnSync(process.execPath, [vite, 'build', '--outDir', out, '--emptyOutDir', '--logLevel', 'warn'], {
      cwd: appRoot,
      stdio: 'inherit',
      env: {
        ...process.env,
        TOHE_PLAY_E2E: '1',
        VITE_TOHE_GAME_ORIGINS: JSON.stringify(origins),
        TOHE_PLAYERS_ORIGIN: play.origin,
      },
    });
    if (build.status !== 0) throw new Error(`e2e: the E2E build failed (exit ${build.status})`);

    process.env[PLAY_ENV] = play.origin;
    process.env[GAMES_ENV] = JSON.stringify(origins);
  } catch (error) {
    for (const close of closers) await close();
    rmSync(work, { recursive: true, force: true });
    throw error;
  }
  return async () => {
    for (const close of closers) await close();
    rmSync(work, { recursive: true, force: true });
  };
}
