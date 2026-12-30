// The Studio on this machine: node tools/studio.ts, or `pnpm lab studio`. It builds the page into a temporary folder and
// serves it from memory, with the shelf (shelf.ts) behind it. A built page, and not Vite's own server, for that would load
// the page anew whenever a level is written.
//
// Only this machine may ask, and only the page itself may write: another page that is open in the same browser can send a
// request here too. So the name one asks by, where the request comes from, and what it carries are all looked at.
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { withoutSketches } from '../vite.config.ts';
import { type Shelf, shelfAt } from './shelf.ts';

/** Always the same: a page keeps its drafts by its address, so another port would seem to have lost them. */
const PORT = 7610;
/** Many times what the largest level takes. */
const MOST_BYTES = 1_000_000;
const game = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));

const TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.mp3': 'audio/mpeg',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
};

export type Page = ReadonlyMap<string, { readonly type: string; readonly bytes: Buffer }>;

/** The built page, every file by its address. */
export async function buildStudio(): Promise<Page> {
  const folder = mkdtempSync(join(tmpdir(), 'thu-thanh-studio-'));
  try {
    await build({
      configFile: false,
      root: game('studio'),
      base: './',
      publicDir: false,
      logLevel: 'error',
      plugins: [withoutSketches()],
      worker: { format: 'es' },
      build: {
        outDir: folder,
        emptyOutDir: true,
        // For the developer's own browser, which is a new one.
        target: 'esnext',
        chunkSizeWarningLimit: 4000,
        rolldownOptions: { input: { index: game('studio/index.html'), try: game('studio/try.html') } },
      },
    });
    const names = readdirSync(folder, { recursive: true, encoding: 'utf8', withFileTypes: true }).filter((entry) =>
      entry.isFile(),
    );
    const page = new Map(
      names.map((entry) => {
        const path = join(entry.parentPath, entry.name);
        const type = TYPES[extname(entry.name)] ?? 'application/octet-stream';
        return [path.slice(folder.length).replaceAll('\\', '/'), { type, bytes: readFileSync(path) }] as const;
      }),
    );
    const index = page.get('/index.html');
    if (index) page.set('/', index);
    return page;
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

/** The lands that are drawn but are no levels yet: what a new level may begin from. Nothing writes them. */
const starts = () =>
  readdirSync(game('test/sketches'))
    .filter((name) => name.endsWith('.json'))
    .map((name) => {
      const { id, draft } = JSON.parse(readFileSync(game(`test/sketches/${name}`), 'utf8')) as Record<string, unknown>;
      return { id, draft };
    });

export interface Studio {
  readonly address: string;
  close(): Promise<void>;
}

export async function serveStudio(page: Page, shelf: Shelf, port = PORT): Promise<Studio> {
  /** The one name the page has, and its number, by which a person may ask too. */
  let [name, number] = ['', ''];

  async function answer(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const { method = '', url = '/', headers } = request;
    const say = (status: number, body: unknown) => {
      response.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      response.end(JSON.stringify(body));
    };
    // To the browser they are two places, with drafts for each alone; so there is one.
    if (method === 'GET' && headers.host === number) {
      response.writeHead(302, { location: `http://${name}/` });
      response.end();
      return;
    }
    // A name that leads here from outside is none of ours.
    if (headers.host !== name) return say(403, { refused: 'bad-host' });
    const { pathname } = new URL(url, 'http://studio');
    if (method === 'GET' && pathname === '/shelf') return say(200, { levels: shelf.levels(), starts: starts() });
    if (method === 'GET') {
      const file = page.get(pathname);
      if (!file) return say(404, { refused: 'not-there' });
      response.writeHead(200, {
        'content-type': file.type,
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
        // No other page may lay the Studio under its own buttons.
        'content-security-policy': "frame-ancestors 'self'",
      });
      response.end(file.bytes);
      return;
    }
    const [, id] = /^\/levels\/([^/]+)$/.exec(pathname) ?? [];
    if (method !== 'PUT' || id === undefined) return say(405, { refused: 'bad-request' });
    if (headers.origin !== `http://${headers.host}`) return say(403, { refused: 'bad-origin' });
    if (headers['content-type'] !== 'application/json') return say(415, { refused: 'bad-type' });
    const body = await bodyOf(request);
    if (body === undefined) {
      response.setHeader('connection', 'close');
      return say(413, { refused: 'too-large' });
    }
    let asked: unknown;
    try {
      asked = JSON.parse(body);
    } catch {
      return say(400, { refused: 'bad-request' });
    }
    const { file, opened } = (asked ?? {}) as { file?: unknown; opened?: unknown };
    if (opened !== null && typeof opened !== 'string') return say(400, { refused: 'bad-request' });
    // Nothing waits between the look at the old file and the new one in its place, so no other request comes between.
    const put = shelf.put(id, file, opened ?? undefined);
    if ('version' in put) return say(200, put);
    say(put.refused === 'changed' ? 409 : 422, put);
  }

  const server = createServer((request, response) => {
    answer(request, response).catch((error: unknown) => {
      console.error(error);
      if (!response.headersSent) response.writeHead(500, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ refused: 'broken' }));
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    // This machine alone: not the network it is in.
    server.listen(port, '127.0.0.1', resolve);
  });
  const { port: taken } = server.address() as AddressInfo;
  [name, number] = [`localhost:${taken}`, `127.0.0.1:${taken}`];
  return {
    address: `http://${name}/`,
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}

/** What a request carries, or nothing if it is more than any level. */
async function bodyOf(request: IncomingMessage): Promise<string | undefined> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of request as AsyncIterable<Buffer>) {
    size += part.length;
    if (size > MOST_BYTES) return undefined;
    parts.push(part);
  }
  return Buffer.concat(parts).toString('utf8');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.TOHE_STUDIO_PORT ?? PORT);
  console.log('studio: building the page');
  try {
    const { address, close } = await serveStudio(await buildStudio(), shelfAt(game('content')), port);
    console.log(`\nstudio: open this in your browser:\n\n    ${address}\n`);
    console.log('studio: levels are written into games/hex-defense/content/; stop with Ctrl+C');
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.once(signal, () => void close());
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw error;
    console.error(`studio: port ${port} is taken, perhaps by a Studio that is open already; stop it first.`);
    console.error(
      'studio: another port (TOHE_STUDIO_PORT) works too, but the browser keeps drafts for each port alone',
    );
    process.exitCode = 1;
  }
}
