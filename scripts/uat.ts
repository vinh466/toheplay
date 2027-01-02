// uat (ADR-0020; packet uat-stack): what is merged, run on this machine the way prod would run it, with accounts and
// saves that stay. Zero dependencies; runs on Node 26 (type stripping).
//
//   pnpm uat update    fetch main, build its images, swap them in; what ran before goes on if anything fails
//   pnpm uat up        start what is there
//   pnpm uat down      stop it and remove the containers; accounts and saves stay
//   pnpm uat reset     remove every account and save; asks first
//   pnpm uat invite    make an invite for a new player; `--label <text>`, `--uses <n>`, or `list`, `revoke <id>`;
//                      `allow <username>` lets a player invite from the hub, `deny <username>` takes it back
//   pnpm uat status    which commit runs, how it does, and what main has more
//   pnpm uat logs      follow the logs; a service's name for one: api, web, games, db, idp, edge
//
// `pnpm uat public <command>` does the same to the one on the internet (ADR-0021): Google signs in, and the sign-in
// client and the code key are prod's, from Infisical. It has one command more:
//
//   pnpm uat public setup   ask for what this machine must know first
//
// TOHE_UAT_PORT        its port, chosen once, at the first `update` (7600)
// TOHE_UAT_REF         another commit than origin/main: the way back
// TOHE_UAT_PROJECT     another stack beside it, to try this script: toheplay-uat-<name>, with a port of its own
//
// Keys and releases are in ~/.local/state/<project>/. The decisions are in uat-plan.ts, the build in uat-build.ts,
// the containers in uat-stack.ts, the proof in uat-proof.ts.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gamesIn } from './games.ts';
import { isBusy } from './stack-ports.ts';
import { buildImages, unpack } from './uat-build.ts';
import {
  installed,
  type Keys,
  keysFor,
  LOCAL,
  listed,
  PUBLIC,
  playersOrigin,
  type Release,
  readSettings,
  takenPort,
  withShared,
} from './uat-plan.ts';
import { keepOutside, missing, type Outside, outsideFile, readOutside, readShared, SETTINGS } from './uat-secrets.ts';
import { UatStack } from './uat-stack.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function git(...args: string[]): string {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
}

/** A commit by its hash, day and subject. */
const describe = (commit: string): string => `${commit} (${git('log', '-1', '--format=%cs, "%s"', commit)})`;
/** What `to` has more than `from`. */
const between = (from: string, to: string): string[] =>
  git('log', '--format=%h %s', `${from}..${to}`).split('\n').filter(Boolean);

const isPublic = process.argv[2] === 'public';
const place = isPublic ? PUBLIC : LOCAL;
const settings = readSettings(process.env, homedir(), place);
const stack = new UatStack(settings);

/** One command at a time: two would swap each other's containers. */
function lock(): void {
  // It will hold the keys: nobody else looks in.
  mkdirSync(join(settings.folder, 'releases'), { recursive: true, mode: 0o700 });
  const file = join(settings.folder, 'lock');
  try {
    writeFileSync(file, String(process.pid), { flag: 'wx' });
  } catch {
    const pid = Number(readFileSync(file, 'utf8'));
    if (isAlive(pid)) {
      throw new Error(
        `another \`pnpm uat\` is at work; wait for it. If process ${pid} is something else, remove ${file}`,
      );
    }
    // One that was killed left its file behind.
    writeFileSync(file, String(process.pid));
  }
  process.once('exit', () => rmSync(file, { force: true }));
}

function isAlive(pid: number): boolean {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
}

/** The commit to bring, as main has it now. */
function wantedCommit(): string {
  if (settings.ref.startsWith('origin/')) {
    try {
      git('fetch', '--quiet', 'origin', settings.ref.slice('origin/'.length));
    } catch {
      throw new Error('git cannot fetch from origin (above); nothing was changed');
    }
  }
  return git('rev-parse', '--short=12', `${settings.ref}^{commit}`);
}

/** The keys to run with, once the port is ours to take. */
async function readyKeys(): Promise<Keys> {
  const kept = stack.keys();
  const keys = keysFor(kept, settings.port, stack.hasData(), stack.keysFile, place);
  if (stack.isUp() || !(await isBusy(keys.port))) return keys;
  throw new Error(takenPort(keys.port, stack.holderOf(keys.port), !kept, place));
}

const outsideAt = outsideFile(process.env, homedir());

/** The public one takes what it shares with prod anew at every update. */
async function sharedKeys(keys: Keys): Promise<Keys> {
  if (!isPublic) return keys;
  const outside = readOutside(outsideAt);
  if (missing(outside).length > 0) throw new Error('this machine is not set up for it: pnpm uat public setup');
  const { UAT_LISTEN } = outside as Outside;
  return withShared(keys, await readShared(outside as Outside), UAT_LISTEN, stack.hasData());
}

/** Asks for what is not known yet, and keeps it only when Infisical answers with all that is needed. */
async function setup(): Promise<void> {
  if (!isPublic) throw new Error('only the public one needs it: pnpm uat public setup');
  const known: Record<string, string | undefined> = readOutside(outsideAt);
  const asking = createInterface({ input: process.stdin, output: process.stdout, terminal: false });
  const answers = asking[Symbol.asyncIterator]();
  for (const name of missing(known)) {
    process.stdout.write(`${SETTINGS[name]}: `);
    const isSecret = name === 'INFISICAL_CLIENT_SECRET' && process.stdin.isTTY;
    // The terminal shows what is typed; for a secret it is told not to.
    if (isSecret) execFileSync('stty', ['-echo'], { stdio: 'inherit' });
    try {
      known[name] = (await answers.next()).value?.trim();
    } finally {
      if (isSecret) execFileSync('stty', ['echo'], { stdio: 'inherit' });
    }
    if (isSecret) console.log();
    if (!known[name]) throw new Error('nothing was kept');
  }
  asking.close();
  await readShared(known as Outside);
  keepOutside(outsideAt, known as Outside);
  console.log('uat: set up. Infisical gives the sign-in client and the code key. Next: pnpm uat public update');
}

/** Keeps what a commit runs with, its compose file, its door and what release.json says, and builds its images. */
async function prepare(commit: string, keys: Keys): Promise<Release> {
  const sources = unpack(root, commit);
  const headers = pathToFileURL(join(sources, 'packages/game-kit/src/headers.ts')).href;
  const kit = (await import(headers)) as typeof import('../packages/game-kit/src/headers.ts');
  const gameHeaders = kit.gameFileHeaders(playersOrigin(keys.port, place));
  const release = { commit, games: gamesIn(sources), gameHeaders };
  // First what fails in a second, then what takes a minute.
  stack.keepRelease(release, join(sources, 'deploy/compose'));
  stack.check(release, keys);
  await buildImages(sources, settings.project, commit, settings.folder);
  return release;
}

/** After a failed update: what ran before runs, or nothing does. Says which. */
async function putBack(before: Release | undefined, keys: Keys, wasUp: boolean, isSwapped: boolean): Promise<string> {
  if (!wasUp || !before) {
    stack.takeDown();
    return 'nothing runs, as before';
  }
  if (!isSwapped) return `${before.commit} runs on, untouched`;
  try {
    await stack.swapTo(before, keys);
    return `${before.commit} is back and runs`;
  } catch (error) {
    return `${before.commit} did not come back either: ${(error as Error).message}`;
  }
}

async function update(): Promise<void> {
  const keys = await sharedKeys(await readyKeys());
  const commit = wantedCommit();
  const last = stack.installed();
  const before = last && stack.release(last.current);
  const isNew = !stack.hasData() && !stack.keys();
  const wasUp = stack.isUp();
  console.log(`uat: bringing ${describe(commit)}`);
  let isSwapped = false;
  try {
    const release = stack.built(commit) ?? (await prepare(commit, keys));
    stack.keepKeys(keys);
    stack.startDatabase(release, keys);
    if (last?.current !== commit) stack.copyData(commit);
    stack.migrate(release, keys);
    isSwapped = true;
    // Before it is so: whoever ends this half way finds the commit that then runs.
    stack.keepInstalled(installed(last, commit));
    await stack.swapTo(release, keys);
  } catch (error) {
    const state = await putBack(before, keys, wasUp, isSwapped);
    stack.keepInstalled(last);
    // A database of this very run holds nothing, and the next one may want another port.
    if (isNew) stack.dropData();
    throw new Error(
      `${(error as Error).message}\n\n${commit} is not up; ${state}. Mend it on main, then: ${place.command} update`,
    );
  } finally {
    tidy();
  }
  tell(commit, last?.current, keys);
}

/** Keeps what runs and the way back. Docker refuses to remove what a container still uses, which must hide no error. */
function tidy(): void {
  const now = stack.installed();
  try {
    stack.forgetAllBut([now?.current, now?.previous]);
  } catch (error) {
    console.error(`uat: some old images stay until the next update: ${(error as Error).message}`);
  }
}

/** What the owner is told after an update. */
function tell(commit: string, before: string | undefined, keys: Keys): void {
  sayWhere(commit, keys);
  if (before === undefined) {
    console.log(`uat: let the first player in with: ${place.command} invite`);
    return;
  }
  if (before === commit) return;
  const news = between(before, commit);
  console.log(news.length === 0 ? `uat: this is a way back from ${before}` : `uat: new since ${before}:`);
  for (const line of listed(news)) console.log(line);
  console.log("uat: the first visit still plays a game's old build, the second the new one (Game Contract §11)");
  console.log(`uat: the way back, while no migration came between: TOHE_UAT_REF=${before} ${place.command} update`);
}

function sayWhere(commit: string, keys: Keys): void {
  console.log(`uat: ${describe(commit)} is up`);
  const also = isPublic ? '' : ` (http://localhost:${keys.port} leads there)`;
  console.log(`uat: ${playersOrigin(keys.port, place)}/play/${also}`);
}

/** What was brought up last. */
function current(): Release {
  const last = stack.installed();
  const release = last && stack.release(last.current);
  if (!release) throw new Error(`there is no uat yet: ${place.command} update`);
  return release;
}

async function up(): Promise<void> {
  const release = current();
  const keys = await readyKeys();
  if (!stack.hasData()) throw new Error(`its accounts and saves are gone. Begin anew with: ${place.command} reset`);
  // No migrations: its own `update` ran them, and they refuse a database that a later one has been at.
  await stack.swapTo(release, keys);
  sayWhere(release.commit, keys);
}

function down(): void {
  stack.takeDown();
  console.log(`uat: down; accounts and saves stay. Start it again with: ${place.command} up`);
}

async function reset(): Promise<void> {
  console.log(
    `uat: this removes every account and every save of ${settings.project}, for good, and its keys and images.`,
  );
  process.stdout.write(`uat: to go on, type its name, ${settings.project}: `);
  let answer = '';
  for await (const line of createInterface({ input: process.stdin })) {
    answer = line.trim();
    break;
  }
  if (answer !== settings.project) throw new Error('nothing was removed');
  stack.takeDown();
  stack.dropData();
  stack.forgetAll();
  console.log(`uat: all of it is gone. Begin anew with: ${place.command} update`);
}

function invite(args: readonly string[]): number {
  if (!stack.isUp()) throw new Error(`uat is down: ${place.command} up`);
  const command = ['list', 'revoke', 'allow', 'deny'].includes(args[0] ?? '') ? args : ['create', ...args];
  return stack.attach('exec', 'api', 'node', 'dist/identity-cli.js', 'invite', ...command);
}

function status(): void {
  const commit = stack.commitUp() ?? current().commit;
  const isUp = stack.isUp();
  console.log(`uat: ${describe(commit)} ${isUp ? 'runs' : `is down: ${place.command} up`}`);
  for (const { name, status } of stack.services()) console.log(`  ${name.padEnd(6)} ${status}`);
  const port = stack.keys()?.port;
  if (isUp && port) console.log(`uat: ${playersOrigin(port, place)}/play/`);
  let wanted: string;
  try {
    wanted = wantedCommit();
  } catch {
    console.log(`uat: what ${settings.ref} has more cannot be told: git cannot fetch it`);
    return;
  }
  const more = between(commit, wanted);
  const brings = more.length === 0 ? 'nothing more' : `${more.length} more; ${place.command} update brings:`;
  console.log(`uat: ${settings.ref} has ${brings}`);
  for (const line of listed(more)) console.log(line);
}

const commands: Record<string, (args: string[]) => unknown> = {
  update,
  up,
  down,
  reset,
  invite,
  status,
  setup,
  logs: (args) => stack.attach('logs', '--follow', '--tail', '100', ...args),
};
/** Those that change what runs. */
const ALONE = new Set(['update', 'up', 'down', 'reset']);

// Leaving by a signal is leaving: what waits for `exit` is done then too.
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.once(signal, () => process.exit(130));

const [name = '', ...args] = process.argv.slice(isPublic ? 3 : 2);
const command = Object.hasOwn(commands, name) ? commands[name] : undefined;
if (!command) {
  console.error(`usage: pnpm uat [public] <${Object.keys(commands).join(' | ')}>`);
  process.exit(2);
}
try {
  if (ALONE.has(name)) lock();
  const code = await command(args);
  process.exitCode = typeof code === 'number' ? code : 0;
} catch (error) {
  console.error(`uat: ${(error as Error).message}`);
  process.exitCode = 1;
}
