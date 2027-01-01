import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { matchesGlob } from 'node:path';
import { describe, it } from 'node:test';
import { laneIn, laneOf, outside, RECIPES } from './lane.ts';

describe('a lane', () => {
  it('is read off its page, with the name of what is built in place of a word in brackets', () => {
    const page =
      'Text.\n\n```sh\npnpm check\n```\n\n```lane\ngames/<id>/**\ndocs/product/games/<id>.md\n```\n\nMore.\n';
    assert.deepEqual(laneIn(page, 'memory'), ['games/memory/**', 'docs/product/games/memory.md']);
    assert.throws(() => laneIn('no block', 'memory'), /no lane/);
  });

  it('holds what it names, and nothing beside it', () => {
    const lane = ['games/a/content/levels/b.json', 'games/a/scenes/b*.json'];
    const changed = [
      'games/a/content/levels/b.json',
      'games/a/scenes/b-2.json',
      'games/a/rules/game.ts',
      'package.json',
    ];
    assert.deepEqual(outside(lane, changed), ['games/a/rules/game.ts', 'package.json']);
  });

  it('is there for every recipe, and each of its paths is one that exists', () => {
    const files = spawnSync('git', ['ls-files', '-z'], { cwd: `${import.meta.dirname}/..`, encoding: 'utf8' });
    const all = files.stdout.split('\0');
    for (const recipe of RECIPES)
      for (const glob of laneOf(recipe, '*'))
        assert.ok(
          all.some((path) => matchesGlob(path, glob)),
          `${recipe}: nothing is called ${glob}`,
        );
  });

  it('never holds a rule of the house', () => {
    const CLOSED = ['package.json', 'scripts/check.ts', '.github/workflows/ci.yml', 'games/hex-defense/rules/game.ts'];
    CLOSED.push('games/hex-defense/test/kinds.test.ts', 'packages/contract/package.json', 'AGENTS.md');
    for (const recipe of RECIPES) assert.deepEqual(outside(laneOf(recipe, 'something'), CLOSED), CLOSED, recipe);
  });
});
