// The lab's front door (`pnpm lab open`): the throwaway stack on one fixed port, over plain HTTP, for a browser on
// another machine that reaches this one through a tunnel (VS Code Remote SSH forwards the port by itself).
//
// Why not the stack's own addresses: they are many ports with a self-signed certificate, and a browser shows no "go on
// anyway" for a game's frame. Browsers treat `*.localhost` as secure without a certificate, so service workers and
// `__Host-` cookies work here. The stack stays as it is, HTTPS and all; this server only passes requests on.
//
// Each run has a host of its own, so nothing a browser kept of an earlier run is ever used. `/enter` signs the browser
// in with the lab's player. It listens on 127.0.0.1 only.
import { randomBytes } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { request as httpsRequest } from 'node:https';
import type { BrowserContextOptions } from '@playwright/test';
import { GAME_HOST_PREFIX } from '@toheplay/contract';
import type { Shown, Stack } from './stack.ts';

export type State = Exclude<BrowserContextOptions['storageState'], string | undefined>;

export interface Front {
  /** The addresses the browser sees; the stack is built for them. */
  readonly shown: Shown;
  /** What a person opens. */
  readonly link: string;
  /** Lets requests through, once the stack is up and the player signed in. */
  open(stack: Stack, state: State): void;
  close(): Promise<void>;
}

/** Runs in the browser: writes the signed-in player where the hub looks for it, then goes to the hub. */
const ENTER = `
const databases = JSON.parse(document.getElementById('state').textContent);
const path = (part) => part.keyPathArray ?? part.keyPath;
Promise.all(databases.map(({ name, version, stores }) => new Promise((done, fail) => {
  const opening = indexedDB.open(name, version);
  opening.onerror = () => fail(opening.error);
  opening.onupgradeneeded = () => {
    for (const store of stores) {
      const made = opening.result.createObjectStore(store.name, { keyPath: path(store), autoIncrement: store.autoIncrement });
      for (const index of store.indexes) made.createIndex(index.name, path(index), { unique: index.unique, multiEntry: index.multiEntry });
      for (const record of store.records) made.put(record.value);
    }
  };
  opening.onsuccess = () => { opening.result.close(); done(); };
}))).then(() => location.replace('/play/'), (error) => { document.body.append(String(error)); });
`;

export function startFront(port: number): Promise<Front> {
  const host = `lab-${randomBytes(3).toString('hex')}.toheplay.localhost:${port}`;
  const shown: Shown = { play: `http://${host}`, game: (id) => `http://${GAME_HOST_PREFIX}${id}.${host}` };
  const link = `http://localhost:${port}/`;
  let behind: { stack: Stack; state: State } | undefined;

  const text = (response: ServerResponse, status: number, body: string) =>
    response.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }).end(body);

  function enter(state: State, response: ServerResponse): void {
    const databases = state.origins.flatMap((origin) => (origin as { indexedDB?: unknown[] }).indexedDB ?? []);
    const data = JSON.stringify(databases).replaceAll('<', '\\u003c');
    response
      .writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Set-Cookie': state.cookies
          .filter((cookie) => cookie.name.startsWith('__Host-'))
          .map((cookie) => `${cookie.name}=${cookie.value}; Path=/; Secure; HttpOnly; SameSite=Lax`),
      })
      .end(
        `<!doctype html><meta charset="utf-8"><title>lab</title><script type="application/json" id="state">${data}</script><body><script>${ENTER}</script>`,
      );
  }

  function pass(origin: string, stack: Stack, request: IncomingMessage, response: ServerResponse): void {
    const headers = { ...request.headers, host: new URL(origin).host };
    // The API answers only to its own origin (identity §5.3): the one behind this door.
    if (headers.origin === shown.play) headers.origin = stack.play;
    const upstream = httpsRequest(
      new URL(request.url ?? '/', origin),
      // The certificate is the one the stack made for itself, on this machine.
      { method: request.method, headers, rejectUnauthorized: false },
      (answer) => {
        response.writeHead(answer.statusCode ?? 502, answer.headers);
        answer.pipe(response);
      },
    );
    upstream.on('error', () => (response.headersSent ? response.destroy() : text(response, 502, 'the lab is gone\n')));
    request.pipe(upstream);
  }

  const server = createServer((request, response) => {
    const asked = request.headers.host ?? '';
    if (!behind) return void text(response, 503, 'The lab is starting. Try again in a moment.\n');
    const { stack, state } = behind;
    const game = Object.keys(stack.games).find((id) => shown.game(id) === `http://${asked}`);
    if (game) return pass(stack.games[game] as string, stack, request, response);
    if (asked !== host) {
      if (!asked.endsWith(`:${port}`)) {
        return void text(
          response,
          421,
          `Forward port ${port} to the same number, ${port}: the games' addresses hold it.\n`,
        );
      }
      return void response.writeHead(302, { Location: `${shown.play}/enter`, 'Cache-Control': 'no-store' }).end();
    }
    if (request.url === '/enter') return enter(state, response);
    pass(stack.play, stack, request, response);
  });

  return new Promise((done, fail) => {
    server.once('error', fail);
    server.listen(port, '127.0.0.1', () =>
      done({
        shown,
        link,
        open: (stack, state) => {
          behind = { stack, state };
        },
        close: () =>
          new Promise((closed) => {
            server.close(() => closed());
            server.closeAllConnections();
          }),
      }),
    );
  });
}
