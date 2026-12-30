// The Game Contract's browser suite for this repository's games (packet K10; packet local-loop, L7). Build first:
// `pnpm conformance` does.
//
//   node scripts/conformance.ts                 every built game; the kit's self-test when it is due (below)
//   node scripts/conformance.ts hello ...       only the games named, and never the self-test
//   node scripts/conformance.ts --self-test     every built game, and always the self-test
//   node scripts/conformance.ts --part <part>   one part alone, as CI runs them side by side: `self-test`, `games` (the
//                                               suite) or `engines` (the games' own checks, below)
//   node scripts/conformance.ts ... -- <args>   arguments after `--` go to Playwright
//
// A game whose package.json has a script `engines` has it run too, after the suite.
//
// The self-test proves the kit finds broken games. It takes about five minutes and can only change its answer when the
// kit or what it stands on changes (conformance-plan.ts), so it runs then, always in CI, and when git cannot tell.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gameBuilds, gamesToCheck, type Request, readRequest, selfTestReason } from './conformance-plan.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const kit = join(root, 'packages/game-kit');

/** The element the kit taps to make each game save. A game that declares `save` needs one. */
const TAPS: Readonly<Record<string, string>> = {
  hello: '#tap',
  'hello-whole': '#tap',
  'tap-merge': '#board',
  'hex-defense': '#speed',
};

function fail(message: string): never {
  console.error(`conformance: ${message}`);
  process.exit(2);
}

function run(script: string, args: string[]): void {
  const { status, error } = spawnSync(process.execPath, [join(kit, script), ...args], { cwd: root, stdio: 'inherit' });
  if (error) fail(error.message);
  if (status !== 0) process.exit(status ?? 1);
}

/** The lines a git command prints, or `undefined` when it fails. */
function git(...args: string[]): string[] | undefined {
  const { status, stdout } = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  return status === 0 ? stdout.split('\n').filter(Boolean) : undefined;
}

const args = process.argv.slice(2);
const split = args.indexOf('--');
const own = split < 0 ? args : args.slice(0, split);
const passThrough = split < 0 ? [] : args.slice(split);
let request: Request;
let games: string[];
try {
  request = readRequest(own);
  games = gamesToCheck(root, request.named);
} catch (error) {
  fail((error as Error).message);
}
const { forced, named, parts } = request;

if (parts.includes('self-test')) {
  const reason = forced ? 'asked for' : named.length > 0 ? undefined : selfTestReason(Boolean(process.env.CI), git);
  if (reason) {
    console.log(`conformance: the kit's self-test runs: ${reason}`);
    run('conformance/self-test.ts', parts.length === 1 ? passThrough.slice(1) : []);
  } else {
    console.log("conformance: the kit's self-test is skipped: nothing it depends on changed, or games were named");
  }
}

if (parts.includes('games')) {
  const builds = games.flatMap((id) => gameBuilds(root, id));
  const taps = builds.flatMap(({ id }) => (TAPS[id] ? ['--tap', `${id}=${TAPS[id]}`] : []));
  run('src/cli.ts', [...taps, ...builds.map(({ dist }) => dist), ...passThrough]);
}

// A game may bring a check of its own that needs the browsers: that its rules play the same game in each, for one.
for (const id of parts.includes('engines') ? games : []) {
  const folder = join(root, 'games', id);
  const { scripts } = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')) as {
    scripts?: Readonly<Record<string, string>>;
  };
  if (!scripts?.engines) continue;
  console.log(`conformance: ${id} in each engine`);
  const { status, error } = spawnSync('pnpm', ['run', 'engines'], { cwd: folder, stdio: 'inherit' });
  if (error) fail(error.message);
  if (status !== 0) process.exit(status ?? 1);
}
