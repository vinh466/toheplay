// `pnpm check` (packet dev-form, V10): what a change can break and a few seconds can tell, while one works. Types, lint
// and quick tests, side by side; of the packages that differ from `main`, and of those that use them.
//
//   pnpm check           what differs from origin/main, with what is not committed yet
//   pnpm check <commit>  what differs from that commit
//
// It leaves out the slow test files: those named `*.int.test.ts`, which start a database, and those of a project called
// `slow` in a package's vitest.config.ts. `pnpm verify` runs them all, and so does CI. Tests: scripts/check.test.ts.
import { spawn, spawnSync } from 'node:child_process';
import { join } from 'node:path';

export interface Check {
  readonly name: string;
  readonly command: string;
  readonly args: readonly string[];
}

const QUIET = '--output-logs=errors-only';
const TURBO = ['--affected', QUIET];
/** Half the machine for one package's tests, and two packages at once: more of them only wait for each other. */
const SHARE = { packages: '--concurrency=2', files: '--maxWorkers=50%' };
const QUICK = ['--project', '!slow', '--exclude', '**/*.int.test.ts', '--passWithNoTests', SHARE.files];
const SCENES = ['run', 'test', '--filter=@toheplay/play', QUIET, '--', 'test/dev/scenes.test.ts'];

/** `files`: what differs, from the repository's root. Types and tests find their packages by themselves (turbo). */
export function checksFor(files: readonly string[]): Check[] {
  const isAny = (path: RegExp) => files.some((file) => path.test(file));
  return [
    { name: 'lint', command: 'biome', args: ['check'] },
    { name: 'types', command: 'turbo', args: ['run', 'typecheck', ...TURBO] },
    { name: 'tests', command: 'turbo', args: ['run', 'test', ...TURBO, SHARE.packages, '--', ...QUICK] },
    // The hub's package tests that a game takes up its scenes, and turbo sees no tie between the two.
    ...(isAny(/^games\//) ? [{ name: 'scenes', command: 'turbo', args: SCENES }] : []),
    ...(isAny(/^scripts\//) ? [{ name: 'scripts', command: 'node', args: ['--test', 'scripts/*.test.ts'] }] : []),
    ...(isAny(/^apps\/api\//) ? [{ name: 'boundaries', command: 'node', args: ['scripts/check-boundaries.ts'] }] : []),
    ...(isAny(/\.md$/) ? [{ name: 'docs', command: 'node', args: ['scripts/check-docs.ts'] }] : []),
  ];
}

const root = join(import.meta.dirname, '..');
const env = { ...process.env, PATH: `${join(root, 'node_modules/.bin')}:${process.env.PATH}` };

function git(...args: string[]): string {
  const { status, stdout, stderr } = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  if (status !== 0) throw new Error(stderr.trim());
  return stdout.trim();
}

interface Outcome {
  readonly isWell: boolean;
  readonly output: string;
  readonly seconds: string;
}

function run({ command, args }: Check, base: string): Promise<Outcome> {
  const begun = performance.now();
  return new Promise((done, fail) => {
    const child = spawn(command, args, { cwd: root, env: { ...env, TURBO_SCM_BASE: base } });
    let output = '';
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (part) => (output += part));
    child.on('error', fail);
    child.on('close', (code) =>
      done({ isWell: code === 0, output, seconds: ((performance.now() - begun) / 1000).toFixed(1) }),
    );
  });
}

async function main(): Promise<void> {
  const base = git('merge-base', process.argv[2] ?? 'origin/main', 'HEAD');
  const files = `${git('diff', '--name-only', base)}\n${git('ls-files', '--others', '--exclude-standard')}`;
  // First and alone: types and tests both read what the shared packages were built into.
  const built = await run(
    { name: 'build', command: 'turbo', args: ['run', 'build', '--filter=./packages/*', QUIET] },
    base,
  );
  if (!built.isWell) {
    console.error(`${built.output}\ncheck: a shared package does not build`);
    process.exit(1);
  }
  const outcomes = await Promise.all(
    checksFor(files.split('\n').filter(Boolean)).map(async (check) => {
      const outcome = await run(check, base);
      if (!outcome.isWell) console.log(outcome.output.trimEnd());
      console.log(`check: ${check.name} ${outcome.isWell ? 'ok' : 'FAILED'} (${outcome.seconds} s)`);
      return outcome;
    }),
  );
  if (outcomes.some(({ isWell }) => !isWell)) process.exit(1);
  console.log('check: all well; the slow tests and those in a browser run in CI');
}

if (import.meta.main) await main();
