import { describe, expect, it } from 'vitest';
import known from './known.json' with { type: 'json' };
import { changedByRules, type Known, playKnown, WITH_POISON } from './known.ts';

describe('the known games', () => {
  const now = playKnown();

  // A changed number is a changed game: a save from before would go on differently, and two phones would part.
  it('are played as these rules are known to play them', () => {
    if (now.rules === known.rules) {
      expect(changedByRules(known, now), 'if this is meant: raise RULES in rules/level.ts').toEqual([]);
    }
    expect(now, 'write them down: node tools/known.ts').toEqual(known);
  });

  it('ask for new rules when a game changed and its level did not', () => {
    const file = (hash: string, bows: number): Known => ({ rules: 2, levels: { first: { hash, games: { bows } } } });
    expect(changedByRules(file('a', 1), file('a', 1))).toEqual([]);
    expect(changedByRules(file('a', 1), file('a', 2))).toEqual(['first, bows']);
    expect(changedByRules(file('a', 1), file('b', 2)), 'the level changed').toEqual([]);
    expect(changedByRules({ rules: 2, levels: {} }, file('a', 1)), 'a new level').toEqual([]);
  });

  it('ask for none when only what no level of the game has yet is played in another way', () => {
    const { id } = WITH_POISON;
    const file = (poison: number): Known => ({ rules: 2, levels: { [id]: { hash: 'a', games: { poison } } } });
    expect(changedByRules(file(1), file(2), [id])).toEqual([]);
    expect(changedByRules(file(1), file(2), [])).toEqual([`${id}, poison`]);
  });
});
