// The images' smoke test (packet K9a, D8): runs the `api`, `web` and `games` images once, locked down as the chart runs
// them, against a throwaway PostgreSQL, and checks what a player's browser and the cluster rely on. Zero dependencies;
// runs on Node 26 (type stripping). See docs/guides/development.md, "Images and chart".
//
//   pnpm smoke                       build the three images from the repository root, then run them
//   node deploy/smoke.ts --no-build  run images already built (CI builds them with buildx and its cache)
//
// Images: toheplay-api:smoke, toheplay-web:smoke and toheplay-games:smoke, or TOHE_SMOKE_API_IMAGE,
// TOHE_SMOKE_WEB_IMAGE and TOHE_SMOKE_GAMES_IMAGE.
//
// Every container and the network it creates are named `toheplay-smoke-<random>-*` and removed at the end, whatever
// happens. Ports are published on 127.0.0.1 only, on ports Docker picks. It never uses Compose, never touches another
// container, and never pushes an image.

import { type SpawnSyncOptions, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { request } from 'node:http';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gameFileHeaders } from '../packages/game-kit/src/headers.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const build = !process.argv.includes('--no-build');
const images = {
  api: process.env.TOHE_SMOKE_API_IMAGE || 'toheplay-api:smoke',
  web: process.env.TOHE_SMOKE_WEB_IMAGE || 'toheplay-web:smoke',
  games: process.env.TOHE_SMOKE_GAMES_IMAGE || 'toheplay-games:smoke',
};

const prefix = `toheplay-smoke-${randomBytes(4).toString('hex')}`;
const network = `${prefix}-net`;
const PLAYERS_HOST = 'toheplay.example';
const PLAYERS_ORIGIN = `https://${PLAYERS_HOST}`;
// The origins the players' host may frame, as the chart sets them from `knownGames: hello` (ADR-0010, decision 5).
const GAME_ORIGINS = `https://game-hello.${PLAYERS_HOST}`;
// As the chart runs every pod (D6): read-only root, no capability, no privilege gain, uid 1000, and writable scratch
// folders only where an emptyDir is mounted (an emptyDir is world-writable, so is each tmpfs here).
const LOCKED = [
  '--read-only',
  '--cap-drop',
  'ALL',
  '--security-opt',
  'no-new-privileges',
  '--user',
  '1000',
  '--tmpfs',
  '/tmp:mode=1777',
];

const created: string[] = [];
let networkCreated = false;
const failures: string[] = [];

function log(message: string): void {
  console.log(`smoke: ${message}`);
}

interface Run {
  readonly status: number;
  readonly stdout: string;
  readonly stderr: string;
}

// Runs docker. Values that must not show in a process list go through `env` and `-e NAME`.
function docker(args: readonly string[], options: SpawnSyncOptions & { env?: NodeJS.ProcessEnv } = {}): Run {
  const result = spawnSync('docker', args, { cwd: root, encoding: 'utf8', ...options });
  if (result.error) throw new Error(`cannot run docker: ${result.error.message}`);
  return { status: result.status ?? 1, stdout: String(result.stdout ?? ''), stderr: String(result.stderr ?? '') };
}

function mustDocker(args: readonly string[], options: SpawnSyncOptions & { env?: NodeJS.ProcessEnv } = {}): string {
  const result = docker(args, options);
  if (result.status !== 0) throw new Error(`docker ${args.slice(0, 2).join(' ')} failed:\n${result.stderr}`);
  return result.stdout.trim();
}

function cleanUp(): void {
  for (const name of created.reverse()) docker(['rm', '--force', '--volumes', name]);
  created.length = 0;
  if (networkCreated) docker(['network', 'rm', network]);
  networkCreated = false;
}

function check(name: string, ok: boolean, detail = ''): void {
  if (ok) log(`ok    ${name}`);
  else {
    failures.push(name);
    log(`FAIL  ${name}${detail ? `: ${detail}` : ''}`);
  }
}

interface Answer {
  readonly status: number;
  readonly headers: Record<string, string | string[] | undefined>;
  readonly body: string;
}

function get(address: string, path: string, host?: string): Promise<Answer> {
  const [hostname, port] = address.split(':') as [string, string];
  return new Promise((resolvePromise, reject) => {
    const headers = host ? { host } : {};
    const req = request({ host: hostname, port: Number(port), path, headers, timeout: 5000 }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk: string) => {
        body += chunk;
      });
      res.on('end', () => resolvePromise({ status: res.statusCode ?? 0, headers: res.headers, body }));
    });
    req.on('timeout', () => req.destroy(new Error('timed out')));
    req.on('error', reject);
    req.end();
  });
}

async function waitFor(what: string, probe: () => Promise<boolean>, seconds: number, container?: string) {
  const until = Date.now() + seconds * 1000;
  while (Date.now() < until) {
    if (await probe().catch(() => false)) return;
    await new Promise((done) => setTimeout(done, 500));
  }
  if (container) console.error(docker(['logs', '--tail', '50', container]).stderr);
  throw new Error(`${what} not ready within ${seconds} s`);
}

// The `image: postgres:<tag>` line of compose.yaml: the dev stack's and the tests' PostgreSQL, prod's version.
function postgresImage(): string {
  const compose = readFileSync(join(root, 'deploy/compose/compose.yaml'), 'utf8');
  const images = [...compose.matchAll(/^\s*image:\s*["']?(postgres:[^\s"']+)["']?\s*$/gm)].map((m) => m[1]);
  if (images.length !== 1 || images[0] === undefined) throw new Error('expected one postgres image in compose.yaml');
  return images[0];
}

function run(name: string, args: readonly string[], env: NodeJS.ProcessEnv = {}): string {
  const container = `${prefix}-${name}`;
  created.push(container);
  mustDocker(['run', '--detach', '--name', container, '--network', network, ...args], {
    env: { ...process.env, ...env },
  });
  return container;
}

function published(container: string, port: number): string {
  const line = mustDocker(['port', container, `${port}/tcp`]).split('\n')[0] ?? '';
  if (!line.startsWith('127.0.0.1:')) throw new Error(`${container}: port ${port} is not on 127.0.0.1 (${line})`);
  return line;
}

function header(answer: Answer, name: string): string | undefined {
  const value = answer.headers[name.toLowerCase()];
  return Array.isArray(value) ? value.join(', ') : value;
}

function checkHeaders(name: string, answer: Answer, expected: Record<string, string>): void {
  const wrong = Object.entries(expected)
    .filter(([key, value]) => header(answer, key) !== value)
    .map(([key, value]) => `${key} is ${JSON.stringify(header(answer, key))}, not ${JSON.stringify(value)}`);
  check(name, wrong.length === 0, wrong.join('; '));
}

// Every process of the container runs as uid 1000 and holds no capability.
function checkLockedDown(container: string): void {
  const rows = mustDocker(['top', container, '-o', 'uid,pid,args']).split('\n').slice(1).filter(Boolean);
  const uids = rows.map((row) => row.trim().split(/\s+/)[0]);
  check(
    `${container}: every process runs as uid 1000`,
    uids.length > 0 && uids.every((uid) => uid === '1000'),
    rows.join(' | '),
  );
  const status = mustDocker(['exec', container, 'cat', '/proc/1/status']);
  const effective = /^CapEff:\s*([0-9a-f]+)$/m.exec(status)?.[1];
  check(`${container}: no effective capability`, effective !== undefined && /^0+$/.test(effective), String(effective));
}

// The players' host's full Content Security Policy (packet K9b, E5): its own files only, and frames and covers
// (ADR-0013) from the known games' origins, TOHE_GAME_ORIGINS (ADR-0010, decision 5). The E2E suite proves it in a browser against the chart
// (apps/play/e2e/csp.spec.ts).
const WEB_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  `img-src 'self' data: ${GAME_ORIGINS}`,
  "font-src 'self'",
  "connect-src 'self'",
  `frame-src ${GAME_ORIGINS}`,
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const WEB_HEADERS = {
  'X-Robots-Tag': 'noindex',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': WEB_CSP,
};

async function smoke(): Promise<void> {
  if (build) {
    for (const [name, tag] of Object.entries(images)) {
      log(`building ${tag}`);
      const result = spawnSync('docker', ['build', '-f', `deploy/docker/${name}.Dockerfile`, '-t', tag, '.'], {
        cwd: root,
        stdio: 'inherit',
      });
      if (result.status !== 0) throw new Error(`docker build of ${tag} failed`);
    }
  }

  mustDocker(['network', 'create', network]);
  networkCreated = true;

  // A throwaway PostgreSQL, with prod's role shape: `tohe`, not a superuser, at most 10 connections.
  const adminPassword = randomBytes(16).toString('hex');
  const password = randomBytes(16).toString('hex');
  const postgres = run('postgres', ['--network-alias', 'postgres', '-e', 'POSTGRES_PASSWORD', postgresImage()], {
    POSTGRES_PASSWORD: adminPassword,
  });
  await waitFor(
    'postgres',
    async () => docker(['exec', postgres, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres']).status === 0,
    60,
    postgres,
  );
  mustDocker([
    'exec',
    postgres,
    'psql',
    '-v',
    'ON_ERROR_STOP=1',
    '-U',
    'postgres',
    '-c',
    `create role tohe login password '${password}' connection limit 10`,
    '-c',
    'create database tohe owner tohe',
  ]);

  // As the chart: a URL without a password, and the password in PGPASSWORD (D5).
  const database = {
    DATABASE_URL: 'postgres://tohe@postgres:5432/tohe?sslmode=disable',
    PGPASSWORD: password,
    LOG_LEVEL: 'info',
  };
  const databaseFlags = ['-e', 'DATABASE_URL', '-e', 'PGPASSWORD', '-e', 'LOG_LEVEL'];

  // The migration Job, twice: a second sync finds nothing to do.
  for (const round of [1, 2]) {
    const migrate = `${prefix}-migrate-${round}`;
    created.push(migrate);
    const result = docker(
      [
        'run',
        '--name',
        migrate,
        '--network',
        network,
        ...LOCKED,
        ...databaseFlags,
        images.api,
        'node',
        'dist/migrate.js',
      ],
      { env: { ...process.env, ...database } },
    );
    check(`migrate (run ${round}) exits 0`, result.status === 0, result.stderr || result.stdout);
    if (result.status !== 0) throw new Error('the migration failed');
  }

  const api = run(
    'api',
    [
      ...LOCKED,
      '-p',
      '127.0.0.1::7100',
      ...databaseFlags,
      '-e',
      'TOHE_API_HOST=0.0.0.0',
      '-e',
      'TOHE_API_PORT=7100',
      '-e',
      `TOHE_PLAYERS_ORIGIN=${PLAYERS_ORIGIN}`,
      '-e',
      'TOHE_IDENTITY_CODE_KEY',
      '-e',
      'TOHE_KNOWN_GAMES=hello',
      // The provider is discovered on the first sign-in only, so the API starts and answers ready with no route to it.
      '-e',
      'TOHE_OIDC_ISSUER=https://accounts.google.com',
      '-e',
      'TOHE_OIDC_CLIENT_ID=smoke.apps.googleusercontent.com',
      '-e',
      'TOHE_OIDC_CLIENT_SECRET',
      images.api,
    ],
    {
      ...database,
      TOHE_IDENTITY_CODE_KEY: randomBytes(32).toString('base64url'),
      TOHE_OIDC_CLIENT_SECRET: randomBytes(16).toString('hex'),
    },
  );
  const webFlags = [...LOCKED, '--tmpfs', '/config:mode=1777', '--tmpfs', '/data:mode=1777'];
  // The players' host refuses to start without the games' origins, or with anything but https origins (C5).
  for (const [what, value] of [
    ['without TOHE_GAME_ORIGINS', undefined],
    ['with a blank TOHE_GAME_ORIGINS', ' '],
    ['with a wildcard origin', `https://*.${PLAYERS_HOST}`],
    ['with an http origin off this machine', `http://game-hello.${PLAYERS_HOST}`],
    ['with a directive in TOHE_GAME_ORIGINS', `${GAME_ORIGINS}; script-src *`],
  ] as const) {
    const refused = `${prefix}-web-refused-${randomBytes(2).toString('hex')}`;
    created.push(refused);
    const env = value === undefined ? [] : ['-e', 'TOHE_GAME_ORIGINS'];
    // A web that starts anyway would run until removed: give up on it after 30 s.
    const result = docker(['run', '--name', refused, ...webFlags, ...env, images.web], {
      env: { ...process.env, TOHE_GAME_ORIGINS: value },
      timeout: 30_000,
    });
    check(
      `web: refuses to start ${what}`,
      result.status !== 0 && /TOHE_GAME_ORIGINS/.test(result.stderr),
      `exit ${result.status}: ${result.stderr || result.stdout}`,
    );
  }
  const web = run('web', [...webFlags, '-p', '127.0.0.1::8080', '-e', `TOHE_GAME_ORIGINS=${GAME_ORIGINS}`, images.web]);
  const games = run('games', [
    ...LOCKED,
    '-p',
    '127.0.0.1::8080',
    '-e',
    `TOHE_PLAYERS_ORIGIN=${PLAYERS_ORIGIN}`,
    images.games,
  ]);

  const apiAt = published(api, 7100);
  const webAt = published(web, 8080);
  // As the Ingress forwards them: with the players' host, which the policy's frame-src names.
  const webGet = (path: string) => get(webAt, path, PLAYERS_HOST);
  const gamesAt = published(games, 8080);
  await waitFor('api', async () => (await get(apiAt, '/api/health/ready')).status === 200, 60, api);
  await waitFor('web', async () => (await webGet('/play/')).status === 200, 30, web);
  await waitFor('games', async () => (await get(gamesAt, '/healthz')).status === 200, 30, games);

  // The API.
  const ready = await get(apiAt, '/api/health/ready');
  check('api: /api/health/ready answers 200 ok', ready.status === 200 && ready.body === '{"status":"ok"}', ready.body);
  for (const path of ['/api/health', '/api/nowhere', '/']) {
    const answer = await get(apiAt, path);
    checkHeaders(`api: X-Robots-Tag on ${path} (${answer.status})`, answer, { 'X-Robots-Tag': 'noindex' });
  }
  // The owner's command, as by `kubectl exec -it`: it runs in the API's container; without a terminal it makes no code.
  const list = docker(['exec', api, 'node', 'dist/identity-cli.js', 'invite', 'list']);
  check('api: the owner command `invite list` runs in the API container', list.status === 0, list.stderr);
  const create = docker(['exec', api, 'node', 'dist/identity-cli.js', 'invite', 'create']);
  check('api: `invite create` refuses without a terminal', create.status !== 0 && !/invite=/.test(create.stdout));

  // The players' host's static files (D2).
  const site = await webGet('/');
  check('web: / is the entry page', site.status === 200 && /<html/i.test(site.body), String(site.status));
  checkHeaders('web: / headers', site, { ...WEB_HEADERS, 'Cache-Control': 'no-cache' });
  const bare = await webGet('/play');
  checkHeaders(`web: /play redirects to /play/ (${bare.status})`, bare, { ...WEB_HEADERS, Location: '/play/' });
  check('web: /play is a redirect', bare.status === 301, String(bare.status));
  const hub = await webGet('/play/');
  check('web: /play/ is the hub', hub.status === 200 && /<html/i.test(hub.body), String(hub.status));
  checkHeaders('web: /play/ headers', hub, { ...WEB_HEADERS, 'Cache-Control': 'no-cache' });
  const route = await webGet('/play/hello');
  check('web: a hub route answers the hub', route.status === 200 && route.body === hub.body, String(route.status));
  checkHeaders('web: /play/hello headers', route, { ...WEB_HEADERS, 'Cache-Control': 'no-cache' });
  const worker = await webGet('/play/sw.js');
  check('web: /play/sw.js', worker.status === 200 && /javascript/.test(header(worker, 'content-type') ?? ''));
  checkHeaders('web: /play/sw.js headers', worker, { ...WEB_HEADERS, 'Cache-Control': 'no-cache' });
  const manifest = await webGet('/play/manifest.webmanifest');
  check('web: the web app manifest', manifest.status === 200, String(manifest.status));
  checkHeaders('web: the manifest headers', manifest, {
    ...WEB_HEADERS,
    'Cache-Control': 'no-cache',
    'Content-Type': 'application/manifest+json',
  });
  const asset = /\/play\/assets\/[^"'\s]+\.js/.exec(hub.body)?.[0];
  check('web: the hub names a built script', asset !== undefined);
  if (asset !== undefined) {
    const file = await webGet(asset);
    check(`web: ${asset}`, file.status === 200, String(file.status));
    checkHeaders(`web: ${asset} headers`, file, {
      ...WEB_HEADERS,
      'Cache-Control': 'public, max-age=31536000, immutable',
    });
  }
  const missing = await webGet('/play/assets/missing.js');
  check('web: a missing asset is 404, not the hub', missing.status === 404, String(missing.status));
  checkHeaders('web: a missing asset is never cached', missing, { ...WEB_HEADERS, 'Cache-Control': 'no-store' });
  const nowhere = await webGet('/nowhere');
  check('web: an unknown page is 404', nowhere.status === 404, String(nowhere.status));
  checkHeaders('web: 404 headers', nowhere, { ...WEB_HEADERS, 'Cache-Control': 'no-store' });
  check('web: no build report at /budget.json', (await webGet('/budget.json')).status === 404);
  const hubReport = await webGet('/play/budget.json');
  check('web: no build report at /play/budget.json', !/json/.test(header(hubReport, 'content-type') ?? ''));

  // The games host (D3): one game per host, the kit's headers.
  const hello = JSON.parse(readFileSync(join(root, 'games/hello/game.json'), 'utf8')) as {
    id: string;
    version: string;
    entry: string;
  };
  const gameHost = `game-${hello.id}.${PLAYERS_HOST}`;
  const entry = await get(gamesAt, `/${hello.version}/${hello.entry}`, gameHost);
  check(`games: ${gameHost}/${hello.version}/${hello.entry}`, entry.status === 200, String(entry.status));
  checkHeaders('games: the entry has the headers of gameFileHeaders', entry, gameFileHeaders(PLAYERS_ORIGIN));
  const gameWorker = await get(gamesAt, `/${hello.version}/sw.js`, gameHost);
  check(`games: ${gameHost}/${hello.version}/sw.js`, gameWorker.status === 200, String(gameWorker.status));
  checkHeaders('games: sw.js has the headers of gameFileHeaders', gameWorker, gameFileHeaders(PLAYERS_ORIGIN, 'sw.js'));
  const other = await get(gamesAt, `/${hello.version}/${hello.entry}`, `game-nope.${PLAYERS_HOST}`);
  check('games: an unknown game is 404', other.status === 404, String(other.status));
  const oldShape = await get(gamesAt, `/${hello.version}/${hello.entry}`, `${hello.id}.games.${PLAYERS_HOST}`);
  check('games: the host shape of ADR-0008 is 404 (ADR-0010)', oldShape.status === 404, String(oldShape.status));
  // Every folder uid 1000 can read; the others hold nothing an install writes.
  const noPlaywright = docker([
    'exec',
    games,
    'sh',
    '-c',
    "find / -xdev -iname '*playwright*' 2>/dev/null",
  ]).stdout.trim();
  check('games: the image holds no Playwright', noPlaywright === '', noPlaywright);

  for (const container of [api, web, games]) checkLockedDown(container);
}

let interrupted = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    interrupted = true;
    cleanUp();
    process.exit(130);
  });
}

try {
  await smoke();
} catch (error) {
  failures.push(error instanceof Error ? error.message : String(error));
  log(`FAIL  ${failures.at(-1)}`);
} finally {
  if (failures.length > 0 && !interrupted) {
    for (const container of created.filter((name) => /-(api|web|games)$/.test(name))) {
      console.error(`--- logs of ${container}`);
      const logs = docker(['logs', '--tail', '40', container]);
      console.error(logs.stdout + logs.stderr);
    }
  }
  cleanUp();
}

if (failures.length > 0) {
  log(`${failures.length} failed`);
  process.exit(1);
}
log('every check passed');
