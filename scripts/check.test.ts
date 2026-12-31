// node --test scripts/check.test.ts
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { globSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { test } from 'node:test';
import { CHECKS } from './check.ts';

const root = join(import.meta.dirname, '..');
const run = (command: string, ...args: string[]) =>
  execFileSync(command, args, {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'ignore'],
  });
const argsOf = (name: string) => CHECKS.find((check) => check.name === name)?.args ?? [];

test('no package is left out', () => {
  for (const name of ['types', 'tests'])
    assert.ok(!argsOf(name).some((arg) => /^--(filter|affected|only)/.test(arg)), name);
});

test('only the tests leave files out, and only by the two names a slow file has', () => {
  assert.ok(!argsOf('types').includes('--'));
  const own = argsOf('tests').slice(argsOf('tests').indexOf('--') + 1);
  assert.deepEqual(own.slice(0, 4), ['--project', '!slow', '--exclude', '**/*.int.test.ts']);
  assert.equal(own.filter((arg) => arg === '--exclude' || arg === '--project').length, 2);
  // Those of the scripts too, and `pnpm check:scripts` runs every one.
  const all = globSync('scripts/*.test.ts', { cwd: root });
  const quick = globSync(argsOf('scripts').at(-1) ?? '', { cwd: root });
  assert.deepEqual(quick.toSorted(), all.filter((file) => !file.endsWith('.int.test.ts')).toSorted());
  assert.ok(quick.length > 0 && quick.length < all.length);
});

interface Plan {
  readonly globalCacheInputs: { readonly files: Readonly<Record<string, string>> };
  readonly tasks: readonly {
    readonly task: string;
    readonly directory: string;
    readonly inputs: Readonly<Record<string, string>>;
  }[];
}
const plan = JSON.parse(run('node_modules/.bin/turbo', 'run', 'typecheck', 'test', '--dry=json')) as Plan;
const everywhere = Object.keys(plan.globalCacheInputs.files);
const packages = plan.tasks.filter(({ task }) => task === 'test').map(({ directory }) => directory);
const isFile = (path: string) => statSync(join(root, path), { throwIfNoEntry: false })?.isFile() === true;

/** Whether turbo runs the task again when this file of the repository changes. */
function counts(directory: string, task: string, file: string): boolean {
  const inputs = plan.tasks.find((one) => one.directory === directory && one.task === task)?.inputs ?? {};
  return everywhere.includes(file) || Object.keys(inputs).some((input) => normalize(join(directory, input)) === file);
}

test('turbo runs a check again when a file outside its package changes that it reads', () => {
  const missed = run(
    'git',
    'ls-files',
    '--cached',
    '--others',
    '--exclude-standard',
    '*.ts',
    '*.tsx',
    '*tsconfig*.json',
  )
    .trim()
    .split('\n')
    .flatMap((file) => {
      const directory = packages.find((one) => file.startsWith(`${one}/`));
      if (directory === undefined || !isFile(file)) return [];
      return [...readFileSync(join(root, file), 'utf8').matchAll(/'(\.\.\/[^'\s]+)'|"(\.\.\/[^"\s]+)"/g)]
        .map(([, one, two]) => normalize(join(dirname(file), (one ?? two) as string)))
        .filter((path) => !path.startsWith(`${directory}/`) && !path.startsWith('node_modules/') && isFile(path))
        .flatMap((path) =>
          ['typecheck', 'test']
            // No unit test reads what only `e2e/` does, and no type hangs on a text.
            .filter((task) => (task === 'test' ? !file.includes('/e2e/') : /\.ts$|tsconfig/.test(path)))
            .filter((task) => !counts(directory, task, path))
            .map((task) => `${directory}#${task} does not count ${path}, which ${file} reads`),
        );
    });
  assert.deepEqual([...new Set(missed)], []);
});

test('and when one changes that it finds in another way', () => {
  // Found with strace: by a path put together from the root.
  assert.ok(counts('apps/play', 'test', 'deploy/docker/web.Caddyfile'));
  assert.ok(counts('apps/play', 'test', 'apps/site/src/pages/index.astro'));
});
