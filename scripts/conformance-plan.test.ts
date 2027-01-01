// node --test scripts/conformance-plan.test.ts
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { type Git, gameBuilds, gamesToCheck, PARTS, readRequest, selfTestReason } from './conformance-plan.ts';
import { savesAt } from './games.ts';

function repository(games: Readonly<Record<string, boolean>>): string {
  const root = mkdtempSync(join(tmpdir(), 'toheplay-plan-'));
  for (const [id, built] of Object.entries(games)) {
    mkdirSync(join(root, 'games', id, 'dist'), { recursive: true });
    writeFileSync(join(root, 'games', id, 'game.json'), JSON.stringify({ id, capabilities: ['save'] }));
    writeFileSync(join(root, 'games', id, 'package.json'), JSON.stringify({ toheplay: { savesAt: `#${id}` } }));
    if (built) writeFileSync(join(root, 'games', id, 'dist/game.json'), '{}');
  }
  return root;
}

test('every game is checked, or the ones named', (t) => {
  const root = repository({ one: true, two: true });
  t.after(() => rmSync(root, { recursive: true }));
  assert.deepEqual(gamesToCheck(root, []).sort(), ['one', 'two']);
  assert.deepEqual(gamesToCheck(root, ['two']), ['two']);
  assert.throws(() => gamesToCheck(root, ['three']), /no game games\/three/);
});

test('all parts run, or the one asked for, which the self-test then is', () => {
  assert.deepEqual(readRequest([]), { parts: PARTS, forced: false, named: [] });
  assert.deepEqual(readRequest(['hello', '--self-test']), { parts: PARTS, forced: true, named: ['hello'] });
  assert.deepEqual(readRequest(['--part', 'self-test']), { parts: ['self-test'], forced: true, named: [] });
  assert.deepEqual(readRequest(['--part', 'engines', 'one']), { parts: ['engines'], forced: false, named: ['one'] });
  assert.throws(() => readRequest(['--part']), /--part takes one of self-test, games, engines/);
  assert.throws(() => readRequest(['--part', 'all']), /--part takes one of/);
  assert.throws(() => readRequest(['--fast']), /unknown option --fast/);
});

test('a game with no build stops the run, it is never skipped in silence', (t) => {
  const root = repository({ one: true, two: false });
  t.after(() => rmSync(root, { recursive: true }));
  assert.throws(() => gamesToCheck(root, []), /games\/two has no dist\/game\.json/);
  assert.deepEqual(gamesToCheck(root, ['one']), ['one']);
});

test("a game's variants are checked with it, and one with no build stops the run", (t) => {
  const root = repository({ one: true, two: true });
  t.after(() => rmSync(root, { recursive: true }));
  const variant = join(root, 'games/one/variants/whole');
  mkdirSync(join(variant, 'dist'), { recursive: true });
  assert.throws(() => gameBuilds(root, 'one'), /games\/one\/variants\/whole\/dist has no game\.json/);
  writeFileSync(join(variant, 'dist/game.json'), '{"id":"one-whole"}');
  assert.deepEqual(gameBuilds(root, 'one'), [
    { id: 'one', dist: 'games/one/dist', savesAt: '#one' },
    { id: 'one-whole', dist: 'games/one/variants/whole/dist', savesAt: '#one' },
  ]);
  assert.deepEqual(gameBuilds(root, 'two'), [{ id: 'two', dist: 'games/two/dist', savesAt: '#two' }]);
});

test('a game that saves and does not say how is told what to write; one that does not save need not say', (t) => {
  const root = repository({ one: true });
  t.after(() => rmSync(root, { recursive: true }));
  writeFileSync(join(root, 'games/one/package.json'), '{}');
  assert.throws(() => savesAt(root, 'games/one'), /games\/one saves, and nothing says how: give its package\.json/);
  writeFileSync(join(root, 'games/one/game.json'), JSON.stringify({ id: 'one', capabilities: [] }));
  assert.equal(savesAt(root, 'games/one'), undefined);
});

test('the self-test runs in CI, when something it depends on changed, and when git cannot tell', () => {
  const git =
    (answers: Readonly<Record<string, string[] | undefined>>): Git =>
    (command = '') =>
      answers[command];
  const quiet = { 'merge-base': ['abc'], diff: [], 'ls-files': [] };
  assert.equal(selfTestReason(false, git(quiet)), undefined);
  assert.match(selfTestReason(true, git(quiet)) ?? '', /CI/);
  assert.match(
    selfTestReason(false, git({ ...quiet, diff: ['packages/rules/src/index.ts'] })) ?? '',
    /rules.* changed/,
  );
  assert.match(selfTestReason(false, git({ ...quiet, 'ls-files': ['games/hello/new.ts'] })) ?? '', /new\.ts changed/);
  assert.match(selfTestReason(false, git({ ...quiet, 'merge-base': undefined })) ?? '', /no common commit/);
  assert.match(selfTestReason(false, git({ ...quiet, diff: undefined })) ?? '', /could not list/);
});
