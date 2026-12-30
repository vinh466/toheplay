// node --test scripts/ci-plan.test.ts
import assert from 'node:assert/strict';
import { dirname, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { type Game, gamesOf, suitesFor } from './ci-plan.ts';

const GAMES: Game[] = [
  { id: 'hello', checks: [], specs: [] },
  { id: 'towers', checks: ['engines:touch', 'engines:mouse'], specs: ['towers.spec.ts'] },
  { id: 'cards', checks: ['engines'], specs: ['cards.spec.ts', 'cards-modes.spec.ts'] },
];
const names = (files: readonly string[] | undefined, isDraft: boolean) =>
  suitesFor(files, isDraft, GAMES).map(({ name }) => name);
const HUB = ['e2e (chromium 1 of 2)', 'e2e (chromium 2 of 2)', 'e2e (webkit 1 of 2)', 'e2e (webkit 2 of 2)'];
const KIT = ['conformance (self-test chromium)', 'conformance (self-test webkit)'];
const PLAYED = ['conformance (games)', 'towers (touch)', 'towers (mouse)', 'cards (engines)'];

test('documents alone need no browser', () => {
  assert.deepEqual(names(['docs/plans/roadmap.md', 'README.md'], true), []);
  assert.deepEqual(names(['docs/plans/roadmap.md'], false), []);
  assert.notDeepEqual(names(['docs/plans/roadmap.md', 'games/towers/README.md'], true), []);
});

test('everything runs before a merge, and when nobody knows what changed', () => {
  const all = [...KIT, ...PLAYED, ...HUB];
  assert.deepEqual(names(['games/towers/rules/game.ts'], false), all);
  assert.deepEqual(names(undefined, false), all);
  assert.deepEqual(names(undefined, true), all);
});

test('a draft that changes one game is checked in that game', () => {
  const files = ['games/towers/rules/game.ts', 'apps/play/e2e/towers.spec.ts', 'docs/plans/roadmap.md'];
  const suites = suitesFor(files, true, GAMES);
  assert.deepEqual(
    suites.map(({ name }) => name),
    ['conformance (games)', 'towers (touch)', 'towers (mouse)', 'e2e (chromium)', 'e2e (webkit)'],
  );
  assert.equal(suites[0]?.run, 'pnpm conformance --part games towers');
  assert.equal(suites[1]?.run, 'pnpm build && pnpm --filter @toheplay/game-towers run engines:touch');
  assert.equal(suites[3]?.run, 'pnpm e2e towers.spec.ts --project chromium');
});

test('a draft that changes two games is checked in both', () => {
  const suites = suitesFor(['games/towers/a.ts', 'games/cards/b.ts'], true, GAMES);
  assert.equal(suites[0]?.run, 'pnpm conformance --part games towers cards');
  assert.equal(suites.at(-1)?.run, 'pnpm e2e towers.spec.ts cards.spec.ts cards-modes.spec.ts --project webkit');
});

test('a draft that changes what games share runs all of them, and the self-test where the kit may answer otherwise', () => {
  assert.deepEqual(names(['games/towers/a.ts', 'apps/play/src/main.ts'], true), [...PLAYED, ...HUB]);
  assert.deepEqual(names(['apps/play/e2e/support.ts'], true), [...PLAYED, ...HUB]);
  assert.deepEqual(names(['games/towers-two/a.ts'], true), [...PLAYED, ...HUB]);
  assert.deepEqual(names(['packages/contract/src/index.ts'], true), [...KIT, ...PLAYED, ...HUB]);
  assert.deepEqual(names(['pnpm-lock.yaml'], true), [...KIT, ...PLAYED, ...HUB]);
  assert.deepEqual(names(['games/hello/src/main.ts'], true), [...KIT, ...PLAYED, ...HUB]);
});

test('an end-to-end test runs as often as asked, in every plan', () => {
  const runs = (isDraft: boolean) =>
    suitesFor(['games/towers/a.ts'], isDraft, GAMES, 5).filter(({ name }) => name.startsWith('e2e'));
  for (const { run } of [...runs(true), ...runs(false)]) assert.match(run, / --repeat-each 5$/);
});

test("this repository's games are found with their checks", () => {
  const games = gamesOf(resolve(dirname(fileURLToPath(import.meta.url)), '..'));
  const towers = games.find(({ id }) => id === 'hex-defense');
  assert.ok(towers?.checks.includes('engines:touch'), String(towers?.checks));
  assert.deepEqual(towers?.specs, ['hex-defense.spec.ts']);
  assert.deepEqual(games.find(({ id }) => id === 'tap-merge')?.specs, ['tap-merge-modes.spec.ts', 'tap-merge.spec.ts']);
  assert.deepEqual(games.find(({ id }) => id === 'hello')?.specs, []);
});
