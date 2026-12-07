// Fixture tests of scripts/check-boundaries.ts, on Node's own test runner (no dependencies):
//   node --test scripts/check-boundaries.test.ts
import { deepStrictEqual } from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkBoundaries } from './check-boundaries.ts';

const here = dirname(fileURLToPath(import.meta.url));
const fixtures = join(here, 'fixtures/check-boundaries');
const prefix = 'scripts/fixtures/check-boundaries/forbidden';

test('allowed imports pass', () => {
  deepStrictEqual(checkBoundaries(join(fixtures, 'allowed')), []);
});

test('every forbidden import is reported, with its file and line', () => {
  deepStrictEqual(checkBoundaries(join(fixtures, 'forbidden')), [
    `${prefix}/main.ts:2: main.ts imports "./modules/alpha/internal.ts", inside module "alpha"; import modules/alpha/index.ts instead`,
    `${prefix}/modules/beta/index.ts:2: module "beta" imports "../alpha/internal.ts", inside module "alpha"; import modules/alpha/index.ts instead`,
    `${prefix}/modules/beta/lazy.ts:2: dynamic import() of a computed path; the boundary check cannot follow it`,
    `${prefix}/modules/beta/lazy.ts:3: subpath import "#alpha"; use a relative import`,
    `${prefix}/platform/http.ts:2: platform/ imports "../modules/alpha/index.ts"; platform/ may not import any module`,
  ]);
});

test('the command exits 1 on the forbidden fixture and 0 on the allowed one', () => {
  const run = (dir: string) =>
    spawnSync(process.execPath, [join(here, 'check-boundaries.ts'), join(fixtures, dir)], { encoding: 'utf8' }).status;
  deepStrictEqual([run('forbidden'), run('allowed')], [1, 0]);
});
