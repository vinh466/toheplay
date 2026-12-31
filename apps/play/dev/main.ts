// `pnpm dev` (packet dev-form; ADR-0020): the whole app of this worktree on one address, built from the working tree when
// a page is asked for, with a database and players of its own.
//
//   pnpm dev        starts it and stays; prints one link that is already signed in
//   pnpm dev new    the same with an empty database: every player and save of this worktree's form goes
//   pnpm dev stop   stops the one that runs in this worktree, or is starting
//
// `.dev/dev.json` says where it is (note.ts). `pnpm agent dev …` plays on it (player/).
import { startForm } from './form.ts';
import { dropNote, fillNote, isAlive, takeNote, whoRuns } from './note.ts';
import { takePort } from './port.ts';

const say = (line: string) => console.log(`dev: ${line}`);

async function stop(): Promise<void> {
  const running = await whoRuns();
  if (running) process.kill(running.pid, 'SIGTERM');
  while (running && isAlive(running.pid)) await new Promise((wait) => setTimeout(wait, 50));
  say(running ? 'stopped' : 'nothing runs in this worktree');
}

async function start(isNew: boolean): Promise<void> {
  const told = new Promise<string>((done) => {
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.once(signal, () => done(signal));
  });
  const mine = async () => {
    const at = await takePort();
    return { at, note: await takeNote({ pid: process.pid, port: at.port }) };
  };
  const running = await whoRuns();
  const { at, note } = running ? { at: undefined, note: running } : await mine();
  if (!at || note.pid !== process.pid) {
    const where = note.link ?? 'it is still starting';
    say(`it runs already, as pid ${note.pid}: ${where}; "pnpm dev stop" stops it`);
    process.exitCode = isNew ? 1 : 0;
    return;
  }
  at.keep();
  const form = await Promise.race([startForm(at, isNew, say), told]);
  // Told to stop before it was ready: what it began ends with this process.
  if (typeof form === 'string') return say(`stopping (${form})`);
  const { name, play, link, databaseUrl } = form;
  fillNote(note, { name, play, link, databaseUrl });
  say(`ready after ${(performance.now() / 1000).toFixed(1)} s, signed in: ${link}`);
  say(`the app is ${play}/play/; an agent plays with: pnpm agent dev see`);
  say('stop it with Ctrl+C or "pnpm dev stop"');
  say(`stopping (${await told})`);
  dropNote();
  await form.close();
}

const [command = 'start', ...rest] = process.argv.slice(2);
try {
  if (rest.length === 0 && command === 'stop') await stop();
  else if (rest.length === 0 && ['start', 'new'].includes(command)) await start(command === 'new');
  else {
    console.error('usage: pnpm dev [new | stop]');
    process.exitCode = 2;
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
dropNote();
// The build tools may leave something open; everything of ours is closed.
process.exit();
