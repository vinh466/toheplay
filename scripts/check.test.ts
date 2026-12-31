// node --test scripts/check.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checksFor } from './check.ts';

const names = (...files: string[]) => checksFor(files).map(({ name }) => name);

test('lint, types and tests look at every change', () => {
  assert.deepEqual(names(), ['lint', 'types', 'tests']);
  assert.deepEqual(names('packages/ui/src/tokens.ts'), ['lint', 'types', 'tests']);
});

test('what turbo does not see is looked at when it changed', () => {
  assert.deepEqual(names('scripts/check.ts').slice(3), ['scripts']);
  assert.deepEqual(names('games/hello/client/main.ts').slice(3), ['scenes']);
  assert.deepEqual(names('apps/api/src/main.ts').slice(3), ['boundaries']);
  assert.deepEqual(names('docs/guides/development.md', 'AGENTS.md').slice(3), ['docs']);
});

test('only the tests leave something out, and only by the two names a slow file has', () => {
  const [lint, types, tests] = checksFor([]);
  assert.deepEqual(lint?.args, ['check']);
  assert.ok(!types?.args.includes('--'));
  const own = tests?.args.slice(tests.args.indexOf('--') + 1) ?? [];
  assert.deepEqual(own.slice(0, 4), ['--project', '!slow', '--exclude', '**/*.int.test.ts']);
  assert.equal(own.filter((arg) => arg === '--exclude' || arg === '--project').length, 2);
});
