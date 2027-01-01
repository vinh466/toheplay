// What the lab wrote down is true of the game as it is, and misses nothing new. Quick: nobody plays here.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { KNOWN_MISSES, type Measure, missesOf, TARGETS } from '../bots/targets.ts';
import { HEALTH } from '../content/grades.ts';
import { LEVELS } from '../content/levels.ts';
import { RULES } from '../rules/level.ts';
import { playedWith, tries } from './bench.ts';

const TRIES = tries();
const found = JSON.parse(readFileSync(new URL('./balance.json', import.meta.url), 'utf8')) as {
  rules: number;
  levels: Measure[];
};

describe('what the lab wrote down (test/balance.json)', () => {
  const again = 'run: pnpm --filter @toheplay/game-hex-defense balance --write (it plays only what changed)';

  it('is of these rules, of every level, and is in the levels of the game', () => {
    expect(found.rules, again).toBe(RULES);
    const stale = TRIES.filter((one) => found.levels.find(({ id }) => id === one.id)?.with !== playedWith(one));
    expect(
      stale.map(({ id }) => id),
      `new or changed since the lab played them: ${again}`,
    ).toEqual([]);
    expect(found.levels.map(({ id }) => id)).toEqual(TRIES.map(({ id }) => id));
    for (const { id, strength, grades } of LEVELS) {
      const own = found.levels.find((one) => one.id === id);
      expect([id, own?.strength, own?.grades], again).toEqual([id, strength, { ...HEALTH, ...grades }]);
    }
  });

  it('misses no target but those we know of', () => {
    const { fresh, gone } = missesOf(found.levels);
    expect(fresh, 'change the waves. Out after two whole measures: hand it over as it is, this test red').toEqual([]);
    expect(gone, 'missed no more: take it out of KNOWN_MISSES (bots/targets.ts)').toEqual([]);
  });

  it('knows a miss only of a target there is', () => {
    const names = TARGETS.map(({ name }) => name);
    expect(Object.keys(KNOWN_MISSES).filter((name) => !names.includes(name))).toEqual([]);
  });
});
