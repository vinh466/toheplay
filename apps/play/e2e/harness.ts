// The E2E harness (packets K5a, H16, and K5b, B11): HTTPS on 127.0.0.1, a self-signed certificate made by openssl at
// start, the Play build on one port and each game on a port of its own, so each game has its own origin (ADR-0008). It
// takes its ports first, then starts its own stack: a throwaway PostgreSQL and the mock sign-in provider (Testcontainers,
// the images compose.yaml pins), the migrations, and the API from source on a free port, which the Play server proxies
// at /api/. Then it makes
// the E2E build with `VITE_TOHE_GAME_ORIGINS`. Playwright runs it as global setup; the tests read the origins, the
// database and the code key from the environment.
//
// With `TOHE_E2E_BASE_URL` set, it starts nothing: the tests drive that deployed stack and query
// `TOHE_E2E_DATABASE_URL`, and make codes with `TOHE_E2E_IDENTITY_CODE_KEY` (K9b). Only sync.spec.ts and csp.spec.ts
// run then, in Chromium only (playwright.config.ts); the stack must be on this machine (`*.localhost`), and on port
// 443 Chromium connects to `TOHE_E2E_CONNECT_TO` (deploy/cluster/run.sh sets all four).
import { type ChildProcess, execFileSync, spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { request as httpRequest, type ServerResponse } from 'node:http';
import { createServer } from 'node:https';
import { createRequire } from 'node:module';
import { type AddressInfo, createServer as createNetServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startMockProvider } from '@toheplay/api/test/support/mock-provider.ts';
import { startPostgres } from '@toheplay/api/test/support/postgres.ts';
import { GAME_HOST_PREFIX, manifestSchema } from '@toheplay/contract';
import { contentType, type StaticServer, startGameServer, type Tls } from '@toheplay/game-kit';
import { BASE_URL_ENV, deployedChromiumArgs, deployedOrigin, refuseNonLocal } from './deployed.ts';

export const appRoot = fileURLToPath(new URL('..', import.meta.url));
const repoRoot = resolve(appRoot, '../..');
const fixtures = join(appRoot, 'e2e/fixtures');

/**
 * Chromium's own flag to accept the self-signed certificate. Playwright's `ignoreHTTPSErrors` lets pages load, but
 * Chromium still refuses to register a service worker whose script came with a certificate error ("An SSL
 * certificate error occurred when fetching the script", Chromium 159, 2026-12-13); the flag lets it (packet K5c).
 */
export const CHROMIUM_ARGS = ['--ignore-certificate-errors'];

/** Chromium's flags: `CHROMIUM_ARGS`, and against a deployed stack on port 443 the rules that reach it (K9b, E3). */
export function chromiumArgs(): string[] {
  return [...CHROMIUM_ARGS, ...deployedChromiumArgs(process.env[BASE_URL_ENV], process.env)];
}

/** The environment through which the harness hands the origins to the tests. */
export const PLAY_ENV = 'TOHE_E2E_PLAY_ORIGIN';
export const GAMES_ENV = 'TOHE_E2E_GAME_ORIGINS';
/** The inputs of packet K5b's B11: a deployed stack's players' origin, its database, and its code key. */
export { ALLOW_PROD_ENV, BASE_URL_ENV, CONNECT_TO_ENV } from './deployed.ts';
export const DATABASE_ENV = 'TOHE_E2E_DATABASE_URL';
export const CODE_KEY_ENV = 'TOHE_E2E_IDENTITY_CODE_KEY';
/** The games the harness's API accepts saves for: `hello` only, as in dev. */
export const KNOWN_GAMES = 'hello';
/** How long the API may take to answer ready `[A]`. */
const API_READY_MS = 30_000;

/** Whether the suite runs against a deployed stack (`TOHE_E2E_BASE_URL`). */
export function againstDeployedStack(): boolean {
  return Boolean(process.env[BASE_URL_ENV]);
}

/** The stack's database and code key, as the harness or the caller set them. */
export function e2eBackend(): { databaseUrl: string; codeKey: string } {
  const databaseUrl = process.env[DATABASE_ENV];
  const codeKey = process.env[CODE_KEY_ENV];
  if (!databaseUrl || !codeKey) {
    throw new Error(
      `the E2E stack is not set: start the suite with "pnpm e2e", or set ${DATABASE_ENV} and ${CODE_KEY_ENV}`,
    );
  }
  return { databaseUrl, codeKey };
}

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

/**
 * Serves a Play build at /play/: a file when it exists, otherwise index.html (the SPA's routes). Proxies /api/ to the
 * API on `apiPort()`, as the edge does: headers, status and body pass through, `Set-Cookie` and `Content-Length` too.
 */
function startPlayServer(
  tls: Tls,
  dist: () => string,
  apiPort: () => number | undefined,
): Promise<StaticServer & { port: number }> {
  const notFound = (response: ServerResponse) =>
    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('not found\n');
  const server = createServer({ key: tls.key, cert: tls.cert }, (request, response) => {
    const raw = new URL(request.url ?? '/', 'https://x').pathname;
    if (raw.startsWith('/api/')) {
      const port = apiPort();
      if (port === undefined) return void response.writeHead(502).end();
      const upstream = httpRequest(
        { host: '127.0.0.1', port, method: request.method, path: request.url, headers: request.headers },
        (answer) => {
          response.writeHead(answer.statusCode ?? 502, answer.headers);
          answer.pipe(response);
        },
      );
      upstream.on('error', () => (response.headersSent ? response.destroy() : response.writeHead(502).end()));
      request.pipe(upstream);
      return;
    }
    const path = decodeURIComponent(raw);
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

/** A free port on 127.0.0.1, from the system. */
function freePort(): Promise<number> {
  return new Promise((done, fail) => {
    const probe = createNetServer();
    probe.once('error', fail);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as AddressInfo;
      probe.close(() => done(port));
    });
  });
}

/**
 * Runs the API (argv[1]) and stops it when its parent goes: the harness holds this process's stdin, which closes when
 * the harness exits for any reason, a kill included, so no API outlives a run (review round 2, L6).
 */
const API_GUARD = `
import { spawn } from 'node:child_process';
const api = spawn(process.execPath, [process.argv[1]], { stdio: ['ignore', 'inherit', 'inherit'] });
const stop = () => { if (api.exitCode === null) api.kill('SIGTERM'); };
process.stdin.on('close', stop);
process.stdin.resume();
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, stop);
api.on('exit', (code) => process.exit(code ?? 1));
`;

/** How many free ports the harness tries for its API before it gives up: another process may take one first. */
const API_PORT_TRIES = 3;

/** The API from source, as `pnpm dev` runs it, on a free port; resolves once it answers ready. */
async function startApi(env: NodeJS.ProcessEnv): Promise<{ port: number; close: () => Promise<void> }> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await startApiOnce(env, await freePort());
    } catch (error) {
      // The port went to someone else between the probe and the listen (EADDRINUSE): the API exits early.
      if (!(error instanceof ApiExited) || attempt >= API_PORT_TRIES) throw error;
    }
  }
}

class ApiExited extends Error {}

async function startApiOnce(
  env: NodeJS.ProcessEnv,
  port: number,
): Promise<{ port: number; close: () => Promise<void> }> {
  const child: ChildProcess = spawn(
    process.execPath,
    ['--input-type=module', '-e', API_GUARD, join(repoRoot, 'apps/api/src/main.ts')],
    {
      cwd: join(repoRoot, 'apps/api'),
      env: { ...env, TOHE_API_HOST: '127.0.0.1', TOHE_API_PORT: String(port), LOG_LEVEL: 'error' },
      stdio: ['pipe', 'inherit', 'inherit'],
      // Its own process group, so one signal stops the guard and the API together.
      detached: true,
    },
  );
  const pid = child.pid;
  const killGroup = (signal: NodeJS.Signals) => {
    try {
      if (pid !== undefined) process.kill(-pid, signal);
    } catch {
      // Already gone.
    }
  };
  const onExit = () => killGroup('SIGKILL');
  process.once('exit', onExit);
  const exited = new Promise<void>((done) => child.once('exit', () => done()));
  const close = async () => {
    process.off('exit', onExit);
    if (child.exitCode === null && child.signalCode === null) killGroup('SIGTERM');
    child.stdin?.end();
    await exited;
  };
  const deadline = Date.now() + API_READY_MS;
  for (;;) {
    if (child.exitCode !== null || child.signalCode !== null) {
      process.off('exit', onExit);
      throw new ApiExited(`e2e: the API exited with ${child.exitCode ?? child.signalCode} before it was ready`);
    }
    const ready = await fetch(`http://127.0.0.1:${port}/api/health/ready`).then(
      (answer) => answer.ok,
      () => false,
    );
    if (ready) return { port, close };
    if (Date.now() > deadline) {
      await close();
      throw new Error(`e2e: the API was not ready within ${API_READY_MS} ms`);
    }
    await new Promise((wait) => setTimeout(wait, 200));
  }
}

export default async function globalSetup(): Promise<() => Promise<void>> {
  const baseUrl = process.env[BASE_URL_ENV];
  if (baseUrl) {
    // A deployed stack: nothing to start. The players' origin, and hello on game-<id>.<host> (ADR-0010).
    const origin = deployedOrigin(baseUrl, process.env);
    refuseNonLocal(origin);
    e2eBackend();
    process.env[PLAY_ENV] = origin;
    process.env[GAMES_ENV] = JSON.stringify({ hello: `https://${GAME_HOST_PREFIX}hello.${new URL(origin).host}` });
    return async () => {};
  }
  const work = mkdtempSync(join(tmpdir(), 'toheplay-play-e2e-'));
  const closers: (() => Promise<void>)[] = [];
  try {
    const tls = selfSignedCertificate(work);
    const out = join(work, 'play');
    let apiPort: number | undefined;
    const play = await startPlayServer(
      tls,
      () => out,
      () => apiPort,
    );
    closers.push(play.close);

    // The stack: a throwaway PostgreSQL, the migrations, and the API with this harness's origin.
    const postgres = await startPostgres();
    closers.push(async () => {
      await postgres.stop();
    });
    const databaseUrl = postgres.getConnectionUri();
    const migrate = spawnSync(process.execPath, [join(repoRoot, 'apps/api/src/migrate.ts')], {
      cwd: join(repoRoot, 'apps/api'),
      env: { ...process.env, DATABASE_URL: databaseUrl, LOG_LEVEL: 'error' },
      stdio: 'inherit',
    });
    if (migrate.status !== 0) throw new Error(`e2e: the migrations failed (exit ${migrate.status})`);
    // The mock provider: the API and the browsers both reach it at http://localhost:<port>/tohe, which the players'
    // origin on 127.0.0.1 allows (identity §4.1).
    const provider = await startMockProvider();
    closers.push(async () => {
      await provider.container.stop();
    });
    const codeKey = randomBytes(32).toString('base64url');
    const api = await startApi({
      ...process.env,
      DATABASE_URL: databaseUrl,
      TOHE_PLAYERS_ORIGIN: play.origin,
      TOHE_IDENTITY_CODE_KEY: codeKey,
      TOHE_KNOWN_GAMES: KNOWN_GAMES,
      TOHE_OIDC_ISSUER: provider.issuer.href,
      TOHE_OIDC_CLIENT_ID: 'toheplay-e2e',
      TOHE_OIDC_CLIENT_SECRET: 'e2e-only',
    });
    closers.unshift(api.close);
    apiPort = api.port;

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
    process.env[DATABASE_ENV] = databaseUrl;
    process.env[CODE_KEY_ENV] = codeKey;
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
