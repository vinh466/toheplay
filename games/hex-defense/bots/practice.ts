// A good player has played a level before. It judges each choice by itself, so it cannot see beforehand that frost and
// cannons together are worth more than each looks; it finds out by trying, and leans towards what did best.
import type { FormId } from '../content/forms.ts';
import type { TowerKind } from '../content/units.ts';
import type { Level } from '../rules/level.ts';
import type { Lean, Outcome } from './player.ts';

/** How much more or less it tries to think of one kind. */
const MORE = 3;

/** What it tries: as it judges, and then of each kind more, less, and none. */
export const leaningsFor = (kinds: readonly TowerKind[]): Lean[] => [
  {},
  ...kinds.flatMap((kind) => [{ [kind]: MORE }, { [kind]: 1 / MORE }, { [kind]: 0 }]),
];
/** How much it tries to hurry to a last form of these, whichever that is: as it judges, more and more, and to none. */
export const hurriesTo = (forms: readonly FormId[]): Lean[] =>
  [1, 1.5, 2, 3, 0].map((by) => Object.fromEntries(forms.map((form) => [form, by])));

/** How far games went: the waves held, and of those that were won the lives left, both as parts of a whole. */
export const howFar = (level: Level, played: readonly Outcome[]): number =>
  played.reduce(
    (sum, { wave, won, livesLost }) =>
      sum + (won ? 1 + (level.lives - livesLost) / level.lives : (wave - 1) / level.waves.length),
    0,
  ) / played.length;

type Play = (lean: Lean) => Promise<readonly Outcome[]>;

/** The leaning of these that goes farthest. `play` must play the same games each time. */
export async function bestOf(level: Level, leanings: readonly Lean[], play: Play): Promise<Lean> {
  const tried = await Promise.all(leanings.map(async (lean) => ({ lean, far: howFar(level, await play(lean)) })));
  return tried.reduce((best, one) => (one.far > best.far ? one : best)).lean;
}
/** How it leans on a level where these kinds may be built. */
export const practise = (level: Level, kinds: readonly TowerKind[], play: Play): Promise<Lean> =>
  bestOf(level, leaningsFor(kinds), play);
