// `pnpm check` (packet dev-form, V10): what `pnpm verify` runs, without the slow tests and the builds of the apps, side by
// side, for before a commit. Nothing is left out for not having changed: turbo knows what every package's types and
// tests read (turbo.json, and scripts/check.test.ts holds it to that) and answers from its cache where that is as it was.
//
// The slow test files are those named `*.int.test.ts`, which start a database or many programs, and those of a project
// called `slow` in a package's vitest.config.ts. `pnpm verify` runs them all, and so does CI.
import { spawn } from 'node:child_process';
import { join } from 'node:path';

export interface Check {
  readonly name: string;
  readonly command: string;
  readonly args: readonly string[];
  /** What to do about most of what it finds, said when it fails. */
  readonly mend?: string;
}

const turbo = (name: string, ...args: string[]): Check => ({
  name,
  command: 'turbo',
  args: ['run', ...args.slice(0, 1), '--output-logs=errors-only', ...args.slice(1)],
});

/** Types and tests both read what the shared packages were built into, so this one goes first and alone. */
const PACKAGES = turbo('packages', 'build', '--filter=./packages/*');
/** Half the machine for one package's tests, and two packages at once: more of them only wait for each other. */
const SHARE = { packages: '--concurrency=2', files: '--maxWorkers=50%' };

export const CHECKS: readonly Check[] = [
  {
    name: 'lint',
    command: 'biome',
    args: ['check'],
    mend: 'pnpm exec biome check --write <your files> lays them out; what it still names is yours to mend',
  },
  turbo('types', 'typecheck'),
  turbo(
    ...(['tests', 'test', SHARE.packages, '--'] as const),
    ...['--project', '!slow', '--exclude', '**/*.int.test.ts', '--passWithNoTests', SHARE.files],
  ),
  { name: 'scripts', command: 'node', args: ['--test', 'scripts/!(*.int).test.ts'] },
  { name: 'boundaries', command: 'node', args: ['scripts/check-boundaries.ts'] },
  { name: 'docs', command: 'node', args: ['scripts/check-docs.ts'] },
];

const root = join(import.meta.dirname, '..');
const env = { ...process.env, PATH: `${join(root, 'node_modules/.bin')}:${process.env.PATH}` };

/** Says how it went, and all it printed when it did not go well. */
function run({ name, command, args, mend }: Check): Promise<boolean> {
  const begun = performance.now();
  return new Promise((done, fail) => {
    const child = spawn(command, args, { cwd: root, env });
    let output = '';
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (part) => (output += part));
    child.on('error', fail);
    child.on('close', (code) => {
      if (code !== 0) console.log(output.trimEnd());
      const seconds = ((performance.now() - begun) / 1000).toFixed(1);
      console.log(`check: ${name} ${code === 0 ? 'ok' : 'FAILED'} (${seconds} s)`);
      if (code !== 0 && mend) console.log(`check: ${mend}`);
      done(code === 0);
    });
  });
}

if (import.meta.main) {
  const isWell = (await run(PACKAGES)) && (await Promise.all(CHECKS.map(run))).every(Boolean);
  if (isWell) {
    console.log('check: all well. Left to CI: the builds, what needs a browser, and the slow test files (`SLOW` in a');
    console.log(
      "package's vitest.config.ts, *.int.test.ts). Run one that is about your change by its name, with vitest.",
    );
  }
  process.exitCode = isWell ? 0 : 1;
}
