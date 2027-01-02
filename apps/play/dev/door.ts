// What the dev form answers on its one address (packet dev-form, V2 to V5): the hub, each game on its own host, and the API behind
// `/api/`, at the paths and with the headers prod has.
//
// Three things are not as in prod. Nothing is kept by the browser, for here a file changes under the same name. A worker
// that removes itself stands in for the hub's and the games' own. And `/__dev/` is the form's own: what stands now, the
// way in for a person, an invite for the agent's player, and a line that is cut when the form stops.
import { readFileSync } from 'node:fs';
import { request as httpRequest, type IncomingMessage, type RequestListener, type ServerResponse } from 'node:http';
import { join } from 'node:path';
import { GAME_HOST_PREFIX } from '@toheplay/contract';
import { contentType } from '@toheplay/game-kit';
import { GAME_WORKER_FILE, gameFileHeaders } from '@toheplay/game-kit/headers';
import type { Files } from './build.ts';
import type { SourceGame } from './games.ts';
import type { Part, Standing } from './part.ts';

export interface DoorOptions {
  /** The players' host with its port. */
  readonly host: string;
  readonly work: {
    readonly hub: Part<Files>;
    readonly api: Part<number>;
    games(): SourceGame[];
    game(id: string): Part<Files> | undefined;
    fresh(...parts: readonly (Part<unknown> | undefined)[]): Promise<Standing[]>;
    at(path: string, isAgain?: boolean): Promise<Standing[]>;
  };
  /** The players' headers, for the origins of the games there are. */
  readonly headers: (gameOrigins: readonly string[]) => Record<string, string>;
  /** Where a person's browser goes to be signed in, and what it takes along. */
  readonly enter: () => Promise<{ readonly path: string; readonly cookies: readonly string[] }>;
  readonly invite: () => Promise<string>;
}

type Headers = Record<string, string | string[]>;

const UNKEPT = { 'Cache-Control': 'no-store' };
/** Says which build a page is, for whoever must know whether it is still the newest. */
export const BUILD_HEADER = 'X-Tohe-Dev-Build';

const read = (name: string) => readFileSync(join(import.meta.dirname, 'page', name));
const TOLD = read('told.js');
const NO_WORKER = read('no-worker.js');

/** The file in the newest build, or in the last one that had it. */
const fileOf = (part: Part<Files>, name: string): Buffer | undefined =>
  part.made.find((files) => files.has(name))?.get(name);

const text = (response: ServerResponse, status: number, body: string, headers: Headers = {}) =>
  response.writeHead(status, { ...headers, ...UNKEPT, 'Content-Type': 'text/plain; charset=utf-8' }).end(`${body}\n`);

export function createDoor({ host, work, headers, enter, invite }: DoorOptions): RequestListener {
  const play = `http://${host}`;
  const gameOrigin = (id: string) => `http://${GAME_HOST_PREFIX}${id}.${host}`;

  async function answerGame(id: string, path: string, response: ServerResponse): Promise<unknown> {
    const manifest = work.games().find((game) => game.manifest.id === id)?.manifest;
    const part = work.game(id);
    const [, version, ...rest] = path.split('/');
    const file = rest.join('/');
    if (!manifest || !part || version !== manifest.version) return text(response, 404, 'not found');
    const answer = (body: Buffer, more: Headers = {}) =>
      response
        .writeHead(200, { ...gameFileHeaders(play, file), ...UNKEPT, 'Content-Type': contentType(file), ...more })
        .end(body);
    if (file === GAME_WORKER_FILE) return answer(NO_WORKER);
    // The page itself is asked for first, so what it asks for after belongs to it. A picture on the shelf comes alone.
    if (file === manifest.entry || part.made.length === 0) await work.fresh(part);
    const body = fileOf(part, file);
    return body ? answer(body, { [BUILD_HEADER]: part.standing.build }) : text(response, 404, 'not found');
  }

  async function answerHub(path: string, response: ServerResponse): Promise<unknown> {
    const own = headers(work.games().map(({ manifest }) => gameOrigin(manifest.id)));
    if (path === '/play/sw.js')
      return response.writeHead(200, { ...own, ...UNKEPT, 'Content-Type': contentType(path) }).end(NO_WORKER);
    const file = path.slice('/play/'.length);
    const isPage = !/\.\w+$/.test(file) || file === 'index.html';
    if (isPage || work.hub.made.length === 0) await work.fresh(work.hub, work.api);
    const body = fileOf(work.hub, isPage ? 'index.html' : file);
    if (!isPage) {
      if (!body) return text(response, 404, 'not found', own);
      return response.writeHead(200, { ...own, ...UNKEPT, 'Content-Type': contentType(file) }).end(body);
    }
    const { build, error } = work.hub.standing;
    const told = `<script src="/__dev/told.js" data-build="${build}"></script>`;
    // Never built yet: an empty page that shows why, and loads again once it is mended.
    const page = body?.toString('utf8') ?? `<!doctype html><html lang="en"><head></head><body></body></html>`;
    const status = body || !error ? 200 : 500;
    return response
      .writeHead(status, { ...own, ...UNKEPT, 'Content-Type': 'text/html; charset=utf-8', [BUILD_HEADER]: build })
      .end(page.replace('<head>', `<head>${told}`));
  }

  async function answerDev(url: URL, request: IncomingMessage, response: ServerResponse): Promise<unknown> {
    const { 'sec-fetch-site': site, 'sec-fetch-dest': kind } = request.headers;
    // Another site may only bring a person here: a link that is clicked goes by the short address to the way in.
    if (site === 'cross-site' && !(url.pathname === '/__dev/enter' && kind === 'document'))
      return text(response, 403, 'not for another site');
    switch (`${request.method} ${url.pathname}`) {
      case 'GET /__dev/told.js':
        return response.writeHead(200, { ...UNKEPT, 'Content-Type': 'text/javascript; charset=utf-8' }).end(TOLD);
      case 'GET /__dev/state': {
        const { searchParams: asked } = url;
        const standings = await work.at(asked.get('at') ?? '/play/', asked.has('again'));
        return response
          .writeHead(200, { ...UNKEPT, 'Content-Type': 'application/json' })
          .end(JSON.stringify(standings));
      }
      case 'GET /__dev/line':
        // Never ends by itself: who holds it knows by its end that the form has stopped, however it did.
        return response.writeHead(200, { ...UNKEPT, 'Content-Type': 'text/plain' }).write('here\n');
      case 'GET /__dev/enter': {
        await work.fresh(work.hub, work.api);
        const { path, cookies } = await enter();
        return response.writeHead(302, { ...UNKEPT, Location: path, 'Set-Cookie': [...cookies] }).end();
      }
      case 'POST /__dev/invite':
        return text(response, 200, await invite());
      default:
        return text(response, 404, 'not found');
    }
  }

  async function passToApi(request: IncomingMessage, response: ServerResponse): Promise<unknown> {
    if (work.api.made.length === 0) await work.fresh(work.api);
    const [port] = work.api.made;
    if (port === undefined) return text(response, 502, 'the API does not stand');
    const { method, url: path, headers: sent } = request;
    const upstream = httpRequest({ host: '127.0.0.1', port, method, path, headers: sent }, (answer) => {
      response.writeHead(answer.statusCode ?? 502, answer.headers);
      answer.pipe(response);
    });
    upstream.on('error', () => (response.headersSent ? response.destroy() : text(response, 502, 'the API is gone')));
    return request.pipe(upstream);
  }

  async function answer(request: IncomingMessage, response: ServerResponse): Promise<unknown> {
    const asked = request.headers.host ?? '';
    const url = new URL(request.url ?? '/', play);
    const path = decodeURIComponent(url.pathname);
    if (asked === host) {
      if (path.startsWith('/api/')) return passToApi(request, response);
      if (path.startsWith('/__dev/')) return answerDev(url, request, response);
      if (path.startsWith('/play/')) return answerHub(path, response);
      // The entry page is a build of its own (apps/site) and no part of the loop.
      if (path === '/' || path === '/play') return response.writeHead(302, { ...UNKEPT, Location: '/play/' }).end();
      return text(response, 404, 'not found');
    }
    const id = asked.endsWith(`.${host}`) ? asked.slice(0, -host.length - 1) : '';
    if (id.startsWith(GAME_HOST_PREFIX)) return answerGame(id.slice(GAME_HOST_PREFIX.length), path, response);
    // By the short address: a tunnel from another machine opens that one.
    const port = host.slice(host.indexOf(':'));
    if (asked === `localhost${port}` || asked === `127.0.0.1${port}`)
      return response.writeHead(302, { ...UNKEPT, Location: `${play}/__dev/enter` }).end();
    return text(response, 421, `this is ${play}; forward the port to the same number`);
  }

  return (request, response) => {
    answer(request, response).catch((error: unknown) => {
      if (response.headersSent) response.destroy();
      else text(response, 500, error instanceof Error ? error.message : String(error));
    });
  };
}
