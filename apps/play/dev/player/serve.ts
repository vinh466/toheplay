// The process that holds the agent's browser between two calls of `pnpm agent` (packet dev-form, V8). The first call
// starts it (agent.ts). It goes when nobody used it for a while, when it is told to, and with the form it plays on.
//
//   node apps/play/dev/player/serve.ts <dev | uat>
import { chmodSync, rmSync } from 'node:fs';
import { createServer, get } from 'node:http';
import { openBrowser } from './browser.ts';
import { Player } from './player.ts';
import { socketFile } from './socket.ts';
import { readStep } from './steps.ts';
import { isTarget, targetOf } from './target.ts';

/** A browser with a game in it holds about 0.9 GB. */
const IDLE_MS = 15 * 60_000;
const CLOSE_MS = 3000;

const [name] = process.argv.slice(2);
if (!isTarget(name)) throw new Error('usage: serve.ts <dev | uat>');
const target = await targetOf(name);
const socket = socketFile(name);

let leaving = false;
let browser: Awaited<ReturnType<typeof openBrowser>>['browser'] | undefined;
async function leave(why: string): Promise<void> {
  if (leaving) return;
  leaving = true;
  console.log(`agent: closing: ${why}`);
  rmSync(socket, { force: true });
  // One that hangs does not close; what is left of it goes with this process.
  await Promise.race([browser?.close(), new Promise((wait) => setTimeout(wait, CLOSE_MS))]);
  process.exit(0);
}
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.once(signal, () => void leave(signal));

/** The player signs in while the first call waits. */
const ready = (async () => {
  const opened = await openBrowser();
  browser = opened.browser;
  browser.once('disconnected', () => void leave('the browser is gone'));
  const player = new Player(target, browser);
  await player.signIn();
  console.log(`agent: ready after ${(performance.now() / 1000).toFixed(1)} s; ${opened.draws} draws`);
  return player;
})();
ready.catch(() => {});

let idle = setTimeout(() => {}, 0);
const rest = () => {
  clearTimeout(idle);
  idle = setTimeout(() => void leave('nobody used it for a while'), IDLE_MS);
};

/** One call after the other: they share the page. */
let last: Promise<unknown> = Promise.resolve();
const server = createServer((request, response) => {
  void (async () => {
    let body = '';
    for await (const piece of request.setEncoding('utf8')) body += piece;
    const before = last;
    const turn = Promise.withResolvers<void>();
    last = turn.promise;
    await before;
    clearTimeout(idle);
    try {
      const steps = (JSON.parse(body) as string[]).map(readStep);
      const { text, isWell, isStuck } = await (await ready).do(steps);
      response.writeHead(isWell ? 200 : 422, { 'Content-Type': 'text/plain; charset=utf-8' }).end(`${text}\n`);
      if (isStuck) response.once('close', () => void leave('a step had no end'));
      else if (steps.some(({ verb }) => verb === 'close')) response.once('close', () => void leave('asked to'));
    } catch (error) {
      response.writeHead(500).end(`agent: ${error instanceof Error ? error.message : String(error)}\n`);
      // It could not even sign in: the next call begins anew.
      ready.catch(() => leave('it did not get ready'));
    } finally {
      turn.resolve();
      rest();
    }
  })();
});
server.on('error', (error) => {
  // Two first calls at once: the other's browser serves both.
  console.log(`agent: ${error.message}`);
  process.exit(0);
});
server.listen(socket, () => chmodSync(socket, 0o600));
rest();

if (name === 'dev') {
  // Cut when the form stops, however it does.
  const { hostname, port, host } = new URL(target.play);
  const line = get({ host: '127.0.0.1', port, path: '/__dev/line', headers: { host } }, (answer) => {
    answer.resume();
    answer.once('close', () => void leave(`${hostname} has stopped`));
  });
  line.on('error', () => void leave(`${hostname} does not answer`));
}
