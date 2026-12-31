// A whole throwaway stack on this machine (packets K5a, H16; K5b, B11; local-loop, L1): HTTPS on 127.0.0.1 with a
// self-signed certificate made by openssl at start, the Play build on one port and each game on a port of its own, so
// each game has its own origin (ADR-0008). It takes its ports first, then starts a throwaway PostgreSQL and the mock
// sign-in provider (Testcontainers, the images compose.yaml pins), the migrations, and the API from source on a free
// port, which the Play server proxies at /api/. Then it builds Play with `VITE_TOHE_GAME_ORIGINS`. Every port is free
// and every folder is its own, so any number of stacks run at once, beside the dev stack.
//
// Two shelves: `fixtures` is the E2E build, with the fixture games and the test hook; `players` is the build players
// get, with the entry page at `/`.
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
import { manifestSchema } from '@toheplay/contract';
import { contentType, type StaticServer, startGameServer, type Tls } from '@toheplay/game-kit';
import { gamesIn } from '../../../scripts/games.ts';

export const appRoot = fileURLToPath(new URL('..', import.meta.url));
export const repoRoot = resolve(appRoot, '../..');
const fixtures = join(appRoot, 'e2e/fixtures');
const FIXTURE_GAMES = ['saver', 'wanderer', 'other-version', 'quiet'];
/** hello's build that holds the whole screen, which no player's shelf has (packet whole-screen, W6). */
const WHOLE_HELLO = join(repoRoot, 'games/hello/variants/whole/dist');
/** How long the API may take to answer ready `[A]`. */
const API_READY_MS = 30_000;

export interface Stack {
  /** The players' origin. */
  readonly play: string;
  /** Each served game's origin, by id. */
  readonly games: Readonly<Record<string, string>>;
  readonly databaseUrl: string;
  readonly codeKey: string;
  close(): Promise<void>;
}

/** The addresses a browser uses when it reaches the stack through another server (front.ts). */
export interface Shown {
  readonly play: string;
  game(id: string): string;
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
 * Serves a Play build at /play/: a file when it exists, otherwise index.html (the SPA's routes); and `site`, when
 * given, everywhere else. Proxies /api/ to the API on `apiPort()`, as the edge does: headers, status and body pass
 * through, `Set-Cookie` and `Content-Length` too.
 */
function startPlayServer(
  tls: Tls,
  dist: () => string,
  apiPort: () => number | undefined,
  site: string | undefined,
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
    let path: string;
    try {
      path = decodeURIComponent(raw);
    } catch {
      return notFound(response);
    }
    const inPlay = path === '/play' || path.startsWith('/play/');
    if (!inPlay && site === undefined) return notFound(response);
    const root = inPlay ? dist() : (site as string);
    const file = resolve(root, path.slice(inPlay ? '/play/'.length : 1) || 'index.html');
    if (file !== root && !file.startsWith(root + sep)) return notFound(response);
    // Play answers every other path with its page; the site has no such routes.
    const otherwise = inPlay ? join(root, 'index.html') : join(root, '404.html');
    void stat(file)
      .then((info) => (info.isFile() ? file : otherwise))
      .catch(() => otherwise)
      .then(async (served) => {
        const body = await readFile(served);
        const status = !inPlay && served === otherwise ? 404 : 200;
        response.writeHead(status, { 'Content-Type': contentType(served), 'Cache-Control': 'no-store' }).end(body);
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

/** A game the stack serves: its built folder, id, version and save budget. */
interface ServedGame {
  readonly dist: string;
  readonly id: string;
  readonly version: string;
  readonly saveBytes: number;
}

function readGame(dist: string): ServedGame {
  const manifest = manifestSchema.parse(JSON.parse(readFileSync(join(dist, 'game.json'), 'utf8')));
  return { dist, id: manifest.id, version: manifest.version, saveBytes: manifest.budgets.saveBytes };
}

/** Every game of the repository (scripts/games.ts), as built: `games/<id>/dist`. */
function builtGames(): ServedGame[] {
  const root = join(repoRoot, 'games');
  const ids = gamesIn(repoRoot).map(({ id }) => id);
  // A game left out in silence would look tested.
  const missing = ids.find((id) => !existsSync(join(root, id, 'dist/game.json')));
  if (missing) throw new Error(`e2e: build games/${missing} first (pnpm build)`);
  return ids.map((id) => readGame(join(root, id, 'dist')));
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

/** How many free ports the stack tries for its API before it gives up: another process may take one first. */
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

/**
 * Starts the stack; needs `pnpm build` first. On any failure it stops what it started. With `shown`, the build and the
 * games' headers name those addresses instead of the stack's own.
 */
export async function startStack(shelf: 'fixtures' | 'players', shown?: Shown): Promise<Stack> {
  const work = mkdtempSync(join(tmpdir(), 'toheplay-play-e2e-'));
  const closers: (() => Promise<void>)[] = [];
  const close = async () => {
    for (const closer of closers.splice(0)) await closer();
    rmSync(work, { recursive: true, force: true });
  };
  try {
    const tls = selfSignedCertificate(work);
    const out = join(work, 'play');
    const site = join(repoRoot, 'apps/site/dist');
    let apiPort: number | undefined;
    const play = await startPlayServer(
      tls,
      () => out,
      () => apiPort,
      shelf === 'players' ? site : undefined,
    );
    closers.push(play.close);

    // The games as built, and each fixture copied with the shared fixture.js.
    const real = builtGames();
    const served = [...real];
    if (shelf === 'fixtures') {
      for (const id of FIXTURE_GAMES) {
        const dist = join(work, 'games', id);
        cpSync(join(fixtures, 'games', id), dist, { recursive: true });
        cpSync(join(fixtures, 'fixture.js'), join(dist, 'fixture.js'));
        served.push(readGame(dist));
      }
      served.push(readGame(WHOLE_HELLO));
    }

    // The stack: a throwaway PostgreSQL, the migrations, and the API with this stack's origin.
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
      // The repository's games, never a fixture: the API accepts saves for the games players have.
      TOHE_KNOWN_GAMES: real.map((game) => `${game.id}:${game.saveBytes}`).join(','),
      TOHE_OIDC_ISSUER: provider.issuer.href,
      TOHE_OIDC_CLIENT_ID: 'toheplay-e2e',
      TOHE_OIDC_CLIENT_SECRET: 'e2e-only',
    });
    closers.unshift(api.close);
    apiPort = api.port;

    const origins: Record<string, string> = {};
    for (const game of served) {
      const playersOrigin = shown?.play ?? play.origin;
      const server = await startGameServer({ root: game.dist, version: game.version, playersOrigin, tls });
      closers.push(server.close);
      origins[game.id] = server.origin;
    }

    // The build, once the origins are known. `--bypass-lock`: Vite refuses two builds of one project at a time, but each
    // stack builds into a folder of its own.
    const vite = join(createRequire(join(appRoot, 'package.json')).resolve('vite/package.json'), '../bin/vite.js');
    const { TOHE_PLAY_E2E: _, ...env } = process.env;
    const build = spawnSync(
      process.execPath,
      [vite, 'build', '--bypass-lock', '--outDir', out, '--emptyOutDir', '--logLevel', 'warn'],
      {
        cwd: appRoot,
        stdio: 'inherit',
        env: {
          ...env,
          ...(shelf === 'fixtures' ? { TOHE_PLAY_E2E: '1' } : {}),
          VITE_TOHE_GAME_ORIGINS: JSON.stringify(
            shown ? Object.fromEntries(Object.keys(origins).map((id) => [id, shown.game(id)])) : origins,
          ),
          TOHE_PLAYERS_ORIGIN: shown?.play ?? play.origin,
        },
      },
    );
    if (build.status !== 0) throw new Error(`e2e: the ${shelf} build failed (exit ${build.status})`);
    return { play: play.origin, games: origins, databaseUrl, codeKey, close };
  } catch (error) {
    await close();
    throw error;
  }
}
