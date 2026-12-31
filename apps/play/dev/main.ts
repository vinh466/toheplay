// `pnpm dev` (packet dev-form; ADR-0020): the whole app of this worktree on one address, built from the working tree when
// a page is asked for, with a database and players of its own.
//
//   pnpm dev        starts it and stays; prints one link that is already signed in
//   pnpm dev new    the same with an empty database: every player and save of this worktree's form goes
//   pnpm dev stop   stops the one that runs in this worktree
//
// `.dev/dev.json` says where it is. `pnpm agent dev …` plays on it (player/).
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { startForm } from './form.ts';
import { DEV_FILE, DEV_FOLDER, type Running, readRunning } from './place.ts';

const say = (line: string) => console.log(`dev: ${line}`);

const [command = 'start', ...rest] = process.argv.slice(2);
if (rest.length > 0 || !['start', 'new', 'stop'].includes(command)) {
  console.error('usage: pnpm dev [new | stop]');
  process.exit(2);
}
const running = readRunning();
if (command === 'stop') {
  if (running) process.kill(running.pid, 'SIGTERM');
  while (readRunning()) await new Promise((wait) => setTimeout(wait, 50));
  say(running ? 'stopped' : 'nothing runs in this worktree');
  process.exit(0);
}
if (running) {
  say(`it runs already, as pid ${running.pid}: ${running.link}; "pnpm dev stop" stops it`);
  process.exit(command === 'new' ? 1 : 0);
}

const stop = new Promise<string>((done) => {
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.once(signal, () => done(signal));
});
try {
  const form = await startForm(command === 'new', say);
  const { name, play, link, databaseUrl } = form;
  mkdirSync(DEV_FOLDER, { recursive: true });
  const now: Running = { pid: process.pid, name, play, link, databaseUrl };
  writeFileSync(DEV_FILE, `${JSON.stringify(now, null, 2)}\n`);
  say(`ready after ${(performance.now() / 1000).toFixed(1)} s, signed in: ${link}`);
  say(`the app is ${play}/play/; an agent plays with: pnpm agent dev see`);
  say('stop it with Ctrl+C or "pnpm dev stop"');
  say(`stopping (${await stop})`);
  rmSync(DEV_FILE, { force: true });
  await form.close();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
// The build tools may leave something open; everything of ours is closed.
process.exit();
