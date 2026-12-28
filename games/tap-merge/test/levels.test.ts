// v1's tests of its levels, and every level finished on these rules (packet tap-merge-modes, D1).
import { describe, expect, it } from 'vitest';
import { CHAPTERS, chapterUnlocked, LEVELS, levelStars, nextJourneyLevel, nextLevel } from '../content/levels.ts';
import { newLevelGame, restore, type State } from '../rules/index.ts';
import { step } from './bot.ts';

/** Plays a level until its block is made or the board is stuck. */
function finish(level: (typeof LEVELS)[number], seed: number, greedy: boolean): State {
  let state = newLevelGame(level);
  for (let i = 0; i < 4_000 && !state.over && state.top < level.target; i++) {
    const move = step(state, seed * 7919 + i, greedy);
    if (!move.ok) break;
    state = move.state;
  }
  return state;
}

describe('the 24 levels', () => {
  it('are 3 chapters of 8, each a full board with its target above it and its pars in order', () => {
    expect(LEVELS.map((level) => level.id)).toEqual(
      [1, 2, 3].flatMap((chapter) => [1, 2, 3, 4, 5, 6, 7, 8].map((index) => `c${chapter}-${index}`)),
    );
    for (const level of LEVELS) {
      expect(level.start, level.id).toHaveLength(35);
      expect(Math.max(...level.start), level.id).toBe(level.top);
      expect(level.target - level.top, level.id).toBeGreaterThanOrEqual(1);
      expect(level.target - level.top, level.id).toBeLessThanOrEqual(2);
      expect(level.par.three, level.id).toBeLessThan(level.par.two);
      expect(restore(JSON.parse(JSON.stringify(newLevelGame(level)))), level.id).toEqual(newLevelGame(level));
    }
    expect(new Set(LEVELS.map((level) => level.start.join())).size).toBe(LEVELS.length);
  });

  it.each(LEVELS)('$id can be finished with three stars', { timeout: 30_000 }, (level) => {
    const best = { stars: 0, moves: 0 };
    for (let seed = 0; seed < 60 && best.stars < 3; seed++) {
      const end = finish(level, seed, seed % 2 === 0);
      if (levelStars(end, level) > best.stars) Object.assign(best, { stars: levelStars(end, level), moves: end.moves });
    }
    expect(best).toMatchObject({ stars: 3 });
  });
});

describe('the way through', () => {
  /** One star on the first `count` levels of a chapter. */
  const done = (chapter: number, count: number): Record<string, number> =>
    Object.fromEntries(
      LEVELS.filter((level) => level.chapter === chapter && level.index <= count).map(({ id }) => [id, 1]),
    );

  it('opens a chapter at six finished levels of the one before', () => {
    const [first, second, third] = CHAPTERS;
    if (!first || !second || !third) throw new Error('three chapters');
    expect(chapterUnlocked(first, {})).toBe(true);
    expect(chapterUnlocked(second, done(1, 5))).toBe(false);
    expect(chapterUnlocked(second, done(1, 6))).toBe(true);
    expect(chapterUnlocked(third, done(1, 8))).toBe(false);
    expect(chapterUnlocked(third, { ...done(1, 8), ...done(2, 6) })).toBe(true);
  });

  it('leads to the first level not finished in an open chapter', () => {
    expect(nextJourneyLevel({}).id).toBe('c1-1');
    expect(nextJourneyLevel(done(1, 3)).id).toBe('c1-4');
    // Two hard levels are never a wall: with six done the next is still the seventh, and chapter 2 is open.
    expect(nextJourneyLevel(done(1, 6)).id).toBe('c1-7');
    expect(nextJourneyLevel(done(1, 8)).id).toBe('c2-1');
  });

  it('has a next level inside a chapter, and none after its last', () => {
    const [first] = LEVELS;
    const last = LEVELS[7];
    if (!first || !last) throw new Error('eight levels');
    expect(nextLevel(first)?.id).toBe('c1-2');
    expect(nextLevel(last)).toBeNull();
  });
});
