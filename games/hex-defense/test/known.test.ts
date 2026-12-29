import { expect, it } from 'vitest';
import known from './known.json' with { type: 'json' };
import { playKnown } from './known.ts';

// A changed number is a changed game: a save from before would go on differently, and two phones would part.
it('plays the games these rules are known by', () => {
  expect(playKnown(), 'if this is meant: raise RULES in rules/level.ts, then `node tools/known.ts`').toEqual(known);
});
