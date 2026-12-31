// Static servers on node:http (or node:https), bound to 127.0.0.1 unless told otherwise: the games host's reference
// and the plain server of the fake hub. Decision C2 of packet K10; one origin per game since ADR-0008 (packet K5a, H15
// and H19):
// - `startGameServer` serves one built game at `/<version>/` on a listener of its own, so each game has its own
//   origin; the kit and the E2E harness use it;
// - `startHostGamesServer` serves every built game of a folder, picking the game from the `Host` header
//   (`game-<id>.<rest>`, ADR-0010), as the games service does behind an edge that routes by host; dev uses it, and
//   the games service runs it (`serve.ts`, packet K9a, D3).
import { readdirSync, readFileSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { createServer as createHttpServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import type { AddressInfo } from 'node:net';
import { join, relative, resolve, sep } from 'node:path';
import { GAME_HOST_PREFIX, gameIdSchema, manifestSchema } from '@toheplay/contract';
import { gameFileHeaders } from './headers.ts';
import { contentType } from './mime.ts';

/** One request a server answered. */
export interface ServedRequest {
  /** When it came, as `Date.now()`. */
  readonly at: number;
  readonly method: string;
  readonly path: string;
  /** The `Host` request header. */
  readonly host: string | undefined;
  /** The `Origin` request header, when sent. */
  readonly origin: string | undefined;
  readonly status: number;
}

export interface StaticServer {
  /** `http://<host>:<port>`, or `https://` with `tls`; `127.0.0.1` when the server listens on every interface. */
  readonly origin: string;
  /** Every request answered so far, in order; always empty with `recordRequests: false`. */
  readonly requests: ServedRequest[];
  close(): Promise<void>;
}

/** A folder served under a URL path prefix, which starts and ends with `/`. */
export interface Mount {
  readonly prefix: string;
  readonly root: string;
  /** The file served for the prefix itself. Without it, the prefix alone is a 404. */
  readonly index?: string;
}

/** A certificate and its key, PEM, for a server on `https:`. */
export interface Tls {
  readonly key: string | Buffer;
  readonly cert: string | Buffer;
}

/** What one origin serves: its mounts and the headers of every file. */
export interface Site {
  readonly mounts: readonly Mount[];
  /** Headers added to every file served, except `Content-Type`; or a function of the file's absolute path. */
  readonly headers?: Record<string, string> | ((file: string) => Record<string, string>);
}

export interface ListenOptions {
  /** Default 0: a free port. Never 80, 443 or 5432 on a dev host. */
  readonly port?: number;
  /**
   * The address to listen on. Default `127.0.0.1`, so a dev or test server is never reachable from the network; the
   * games image sets `0.0.0.0`, where the pod's network is the boundary (packet K9a, D3).
   */
  readonly host?: string;
  /** Keep every request in `requests`. Default true; a long-running service turns it off, or the list only grows. */
  readonly recordRequests?: boolean;
  /** Serve `https:` with this certificate. Default: `http:`. */
  readonly tls?: Tls;
}

export interface StaticServerOptions extends Site, ListenOptions {}

// The headers of every answer that is not a game's file: an error, or the probe's `ok`.
const ERROR_HEADERS = {
  'Content-Type': 'text/plain; charset=utf-8',
  'X-Content-Type-Options': 'nosniff',
  // An error is not part of an immutable build: never cache it. CORS lets a game see the status.
  'Cache-Control': 'no-store',
  'Access-Control-Allow-Origin': '*',
  // Every response of the games host, errors too (ADR-0009, decision 1).
  'X-Robots-Tag': 'noindex',
};

/** The file a URL path names under one of the mounts, or `undefined`. Never leaves a mount's root. */
export function resolveMountedFile(mounts: readonly Mount[], urlPath: string): string | undefined {
  let path: string;
  try {
    path = decodeURIComponent(urlPath);
  } catch {
    return undefined;
  }
  if (path.includes('\0') || path.includes('\\')) return undefined;
  for (const mount of mounts) {
    if (!path.startsWith(mount.prefix)) continue;
    const rest = path.slice(mount.prefix.length);
    const name = rest === '' ? mount.index : rest;
    if (!name) return undefined;
    if (name.split('/').some((segment) => segment === '..' || segment === '.' || segment === '')) return undefined;
    const root = resolve(mount.root);
    const file = resolve(root, name);
    return file.startsWith(root + sep) ? file : undefined;
  }
  return undefined;
}

/** A fixed plain-text answer, which is no file: the probe's `ok`. */
interface Reply {
  readonly reply: string;
}

/** What a request is answered from: a site's files, a fixed reply, or nothing (404). */
type Target = Site | Reply | undefined;

async function answer(target: Target, request: IncomingMessage, response: ServerResponse): Promise<number> {
  const method = request.method ?? 'GET';
  if (method !== 'GET' && method !== 'HEAD') {
    response.writeHead(405, { ...ERROR_HEADERS, Allow: 'GET, HEAD' }).end('method not allowed\n');
    return 405;
  }
  if (target !== undefined && 'reply' in target) {
    response.writeHead(200, ERROR_HEADERS).end(method === 'HEAD' ? undefined : target.reply);
    return 200;
  }
  const site = target;
  const urlPath = new URL(request.url ?? '/', 'http://localhost').pathname;
  const file = site ? resolveMountedFile(site.mounts, urlPath) : undefined;
  const info = file ? await stat(file).catch(() => undefined) : undefined;
  if (!file || !info?.isFile()) {
    response.writeHead(404, ERROR_HEADERS).end('not found\n');
    return 404;
  }
  const body = await readFile(file);
  const headers = typeof site?.headers === 'function' ? site.headers(file) : site?.headers;
  response.writeHead(200, {
    ...headers,
    'Content-Type': contentType(file),
    'Content-Length': String(body.length),
  });
  response.end(method === 'HEAD' ? undefined : body);
  return 200;
}

function checkMounts(site: Site): void {
  for (const mount of site.mounts) {
    if (!mount.prefix.startsWith('/') || !mount.prefix.endsWith('/')) {
      throw new TypeError(`a mount prefix starts and ends with "/", got ${mount.prefix}`);
    }
  }
}

/** The host part of a URL for a listening address: loopback for a wildcard address, brackets for IPv6. */
function urlHost(address: string): string {
  if (address === '0.0.0.0') return '127.0.0.1';
  if (address === '::') return '[::1]';
  return address.includes(':') ? `[${address}]` : address;
}

/** Starts a server (on 127.0.0.1 by default) that answers each request with what `route` picks for it. */
function listen(route: (request: IncomingMessage) => Target, options: ListenOptions): Promise<StaticServer> {
  const requests: ServedRequest[] = [];
  const handle = (request: IncomingMessage, response: ServerResponse) => {
    const at = Date.now();
    const record = (status: number) =>
      options.recordRequests !== false &&
      requests.push({
        at,
        method: request.method ?? 'GET',
        path: request.url ?? '/',
        host: request.headers.host,
        origin: request.headers.origin,
        status,
      });
    Promise.resolve()
      .then(() => answer(route(request), request, response))
      .then(record, (error: unknown) => {
        if (!response.headersSent) response.writeHead(500, ERROR_HEADERS);
        response.end('internal error\n');
        record(500);
        console.error(error);
      });
  };
  const server = options.tls
    ? createHttpsServer({ key: options.tls.key, cert: options.tls.cert }, handle)
    : createHttpServer(handle);
  const scheme = options.tls ? 'https' : 'http';
  return new Promise((resolvePromise, reject) => {
    server.once('error', reject);
    server.listen(options.port ?? 0, options.host ?? '127.0.0.1', () => {
      const { address, port } = server.address() as AddressInfo;
      resolvePromise({
        origin: `${scheme}://${urlHost(address)}:${port}`,
        requests,
        close: () =>
          new Promise((done, fail) => {
            server.close((error) => (error ? fail(error) : done()));
            server.closeAllConnections();
          }),
      });
    });
  });
}

/** Starts a static server on 127.0.0.1. */
export function startStaticServer(options: StaticServerOptions): Promise<StaticServer> {
  checkMounts(options);
  return listen(() => options, options);
}

export interface GameServerOptions extends ListenOptions {
  /** The built game's folder: what `dist/` holds. */
  readonly root: string;
  /** The game's version, from its built `game.json`. */
  readonly version: string;
  /** The origin of the hub that frames the game (`frame-ancestors`). */
  readonly playersOrigin: string;
  /** Production headers to leave out. Only the kit's probes use it, to show what a header does. */
  readonly omitHeaders?: readonly string[];
}

/** The URL path a game's folder is served at on its own origin: `/<version>/` (contract §2). */
export function gamePath(version: string): string {
  return `/${version}/`;
}

/** The site of one built game: its folder at `/<version>/`, with the production headers of each file. */
function gameSite(root: string, version: string, playersOrigin: string, omitHeaders: readonly string[] = []): Site {
  const folder = resolve(root);
  const headers = (file: string) => {
    const all = gameFileHeaders(playersOrigin, relative(folder, file).split(sep).join('/'));
    for (const name of omitHeaders) delete all[name];
    return all;
  };
  return { mounts: [{ prefix: gamePath(version), root }], headers };
}

/**
 * Serves one built game at `/<version>/` with the production headers, on a listener of its own: the game's own
 * origin (ADR-0008, decision 1). Every other path answers `404`.
 */
export function startGameServer(options: GameServerOptions): Promise<StaticServer> {
  const site = gameSite(options.root, options.version, options.playersOrigin, options.omitHeaders);
  return listen(() => site, options);
}

/** A built game found in a folder of games: its id, version and built folder. */
export interface BuiltGame {
  readonly id: string;
  readonly version: string;
  readonly dist: string;
}

/**
 * Every built game under `gamesDir`: each `<gamesDir>/<folder>/dist/game.json`. A folder without one is not built and
 * is skipped; a manifest that does not parse, or a second game with the same id, throws.
 */
export function findBuiltGames(gamesDir: string): BuiltGame[] {
  let folders: string[];
  try {
    folders = readdirSync(gamesDir);
  } catch {
    return [];
  }
  const games: BuiltGame[] = [];
  for (const folder of folders) {
    const dist = join(gamesDir, folder, 'dist');
    const file = join(dist, 'game.json');
    let text: string;
    try {
      text = readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch (error) {
      throw new Error(`games: the manifest ${file} is not JSON`, { cause: error });
    }
    const parsed = manifestSchema.safeParse(json);
    if (!parsed.success) throw new Error(`games: the manifest ${file} is invalid: ${parsed.error.message}`);
    const { id, version } = parsed.data;
    if (games.some((game) => game.id === id)) throw new Error(`games: two built games have the id "${id}" (${file})`);
    games.push({ id, version, dist });
  }
  return games;
}

/**
 * The game id a `Host` header names, `game-<id>.<rest>` with or without a port (ADR-0010), or `undefined`: for any
 * other host, an id the contract refuses, or no `<rest>`.
 */
export function gameIdFromHost(host: string | undefined): string | undefined {
  if (!host) return undefined;
  const name = host.replace(/:\d+$/, '').toLowerCase();
  const dot = name.indexOf('.');
  if (dot < 0 || dot === name.length - 1 || !name.startsWith(GAME_HOST_PREFIX)) return undefined;
  const id = name.slice(GAME_HOST_PREFIX.length, dot);
  return gameIdSchema.safeParse(id).success ? id : undefined;
}

export interface HostGamesServerOptions extends ListenOptions {
  /** A folder of games, each with its build in `<folder>/dist/`: the repository's `games/`. */
  readonly gamesDir: string;
  /** The origin of the hub that frames the games (`frame-ancestors`). */
  readonly playersOrigin: string;
  /**
   * A path, such as `/healthz`, answered `200 ok` on a host that names no game: the probe of the games service, which
   * the kubelet sends with the pod's address as `Host` (packet K9a, D4). The edge routes only game hosts here, so no
   * player reaches it. Default: none.
   */
  readonly healthPath?: string;
}

/**
 * Serves every built game of `gamesDir`, one per host: `game-<id>.<rest>` serves the game whose built `game.json`
 * has that id, at `/<version>/`. Any other host, and any other path, answers `404`, except `healthPath` on a host that
 * names no game. The games are looked up on every request, so a game built after the start is served too. Dev runs it
 * behind Caddy's `*.toheplay.localhost`; the games service runs it from `serve.ts`.
 */
export function startHostGamesServer(options: HostGamesServerOptions): Promise<StaticServer> {
  const health: Reply = { reply: 'ok\n' };
  return listen((request) => {
    const id = gameIdFromHost(request.headers.host);
    if (id === undefined) {
      const path = new URL(request.url ?? '/', 'http://localhost').pathname;
      return options.healthPath !== undefined && path === options.healthPath ? health : undefined;
    }
    const game = findBuiltGames(options.gamesDir).find((g) => g.id === id);
    return game ? gameSite(game.dist, game.version, options.playersOrigin) : undefined;
  }, options);
}
