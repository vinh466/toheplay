// Static servers on node:http, bound to 127.0.0.1: the games host's reference (a built game at /<id>/<version>/ with
// the production headers) and the plain server of the fake hub. Decision C2 of packet K10.
import { readFile, stat } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve, sep } from 'node:path';
import { gameFileHeaders } from './headers.ts';
import { contentType } from './mime.ts';

/** One request a server answered. */
export interface ServedRequest {
  readonly method: string;
  readonly path: string;
  /** The `Origin` request header, when sent. */
  readonly origin: string | undefined;
  readonly status: number;
}

export interface StaticServer {
  /** `http://127.0.0.1:<port>`. */
  readonly origin: string;
  /** Every request answered so far, in order. */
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

export interface StaticServerOptions {
  readonly mounts: readonly Mount[];
  /** Headers added to every file served, except `Content-Type`. */
  readonly headers?: Record<string, string>;
  /** Default 0: a free port. Never 80, 443 or 5432 on a dev host. */
  readonly port?: number;
}

const ERROR_HEADERS = {
  'Content-Type': 'text/plain; charset=utf-8',
  'X-Content-Type-Options': 'nosniff',
  // An error is not part of an immutable build: never cache it. CORS lets a game see the status.
  'Cache-Control': 'no-store',
  'Access-Control-Allow-Origin': '*',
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

async function answer(
  options: StaticServerOptions,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<number> {
  const method = request.method ?? 'GET';
  if (method !== 'GET' && method !== 'HEAD') {
    response.writeHead(405, { ...ERROR_HEADERS, Allow: 'GET, HEAD' }).end('method not allowed\n');
    return 405;
  }
  const urlPath = new URL(request.url ?? '/', 'http://localhost').pathname;
  const file = resolveMountedFile(options.mounts, urlPath);
  const info = file ? await stat(file).catch(() => undefined) : undefined;
  if (!file || !info?.isFile()) {
    response.writeHead(404, ERROR_HEADERS).end('not found\n');
    return 404;
  }
  const body = await readFile(file);
  response.writeHead(200, {
    ...options.headers,
    'Content-Type': contentType(file),
    'Content-Length': String(body.length),
  });
  response.end(method === 'HEAD' ? undefined : body);
  return 200;
}

/** Starts a static server on 127.0.0.1. */
export function startStaticServer(options: StaticServerOptions): Promise<StaticServer> {
  for (const mount of options.mounts) {
    if (!mount.prefix.startsWith('/') || !mount.prefix.endsWith('/')) {
      throw new TypeError(`a mount prefix starts and ends with "/", got ${mount.prefix}`);
    }
  }
  const requests: ServedRequest[] = [];
  const server = createServer((request, response) => {
    const record = (status: number) =>
      requests.push({
        method: request.method ?? 'GET',
        path: request.url ?? '/',
        origin: request.headers.origin,
        status,
      });
    answer(options, request, response).then(record, (error: unknown) => {
      if (!response.headersSent) response.writeHead(500, ERROR_HEADERS);
      response.end('internal error\n');
      record(500);
      console.error(error);
    });
  });
  return new Promise((resolvePromise, reject) => {
    server.once('error', reject);
    server.listen(options.port ?? 0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      resolvePromise({
        origin: `http://127.0.0.1:${port}`,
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

export interface GameServerOptions {
  /** The built game's folder: what `dist/` holds. */
  readonly root: string;
  readonly id: string;
  readonly version: string;
  /** The origin of the hub that frames the game (`frame-ancestors`). */
  readonly playersOrigin: string;
  /** Production headers to leave out. Only the kit's probes use it, to show what a header does. */
  readonly omitHeaders?: readonly string[];
  readonly port?: number;
}

/** The URL path a game's folder is served at: `/<id>/<version>/` (contract §2; the manifest limits both). */
export function gamePath(id: string, version: string): string {
  return `/${id}/${version}/`;
}

/** Serves a built game at `/<id>/<version>/` with the production headers, as the games host does. */
export function startGameServer(options: GameServerOptions): Promise<StaticServer> {
  const headers = gameFileHeaders(options.playersOrigin);
  for (const name of options.omitHeaders ?? []) delete headers[name];
  return startStaticServer({
    mounts: [{ prefix: gamePath(options.id, options.version), root: options.root }],
    headers,
    ...(options.port === undefined ? {} : { port: options.port }),
  });
}
