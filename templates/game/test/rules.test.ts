import { describe, expect, it } from 'vitest';
import { isWon, reach, restore, rules, type State, sideOf } from '../rules/index.ts';

/** The fewest touches that light a small board, found by trying them all; `undefined` when nothing does. */
function solve(state: State): number[] | undefined {
  const count = state.lit.length;
  const answers = Array.from({ length: 2 ** count }, (_, n) =>
    Array.from({ length: count }, (_, lamp) => lamp).filter((lamp) => n & (1 << lamp)),
  ).sort((a, b) => a.length - b.length);
  return answers.find((lamps) => isWon(play(state, lamps)));
}
const play = (state: State, lamps: readonly number[]) =>
  lamps.reduce((now, lamp) => rules.apply(now, { type: 'touch', lamp }), state);

describe('the rules', () => {
  it('reach the lamp and those beside it, never around the edge', () => {
    expect(reach(4, 3).sort()).toEqual([1, 3, 4, 5, 7]);
    expect(reach(2, 3).sort()).toEqual([1, 2, 5]);
  });

  it('give the same board for the same seed, and another for another', () => {
    expect(rules.init(7)).toEqual(rules.init(7));
    expect(rules.init(7).lit).not.toEqual(rules.init(8).lit);
  });

  it('begin with a board that can be solved, and not in one or two touches', () => {
    for (let seed = 0; seed < 20; seed++) expect(solve(rules.init(seed))?.length).toBe(3);
  });

  it('go on to the next board only when this one is done, and never change the state they are given', () => {
    const start = Object.freeze(rules.init(3));
    expect(rules.apply(start, { type: 'next' })).toBe(start);
    const done = play(start, solve(start) ?? []);
    expect(isWon(done)).toBe(true);
    expect(rules.apply(done, { type: 'touch', lamp: 0 })).toBe(done);
    expect(rules.apply(done, { type: 'next' })).toMatchObject({ round: 2, touches: 0 });
  });

  it('make the board larger, and no larger than a thumb can hit', () => {
    expect([1, 3, 4, 7, 40].map(sideOf)).toEqual([3, 3, 4, 5, 5]);
  });
});

describe('a save', () => {
  it('brings the game back as it was', () => {
    const state = play(rules.init(5), [1, 2]);
    expect(restore(JSON.parse(JSON.stringify(state)))).toEqual(state);
  });

  it('that is not one of ours is refused, and never breaks the game', () => {
    const good = rules.init(5);
    for (const bad of [null, 3, [], {}, { ...good, round: 0 }, { ...good, lit: [true] }, { ...good, rng: -1 }])
      expect(restore(bad)).toBeNull();
  });
});
