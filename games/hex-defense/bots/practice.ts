// A good player has played a level before. It judges each choice by itself, so it cannot see beforehand that frost and
// cannons together are worth more than each looks; it finds out by trying, and leans towards what did best.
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

/** How far games went: the waves held, and of those that were won the lives left, both as parts of a whole. */
export const howFar = (level: Level, played: readonly Outcome[]): number =>
  played.reduce(
    (sum, { wave, won, livesLost }) =>
      sum + (won ? 1 + (level.lives - livesLost) / level.lives : (wave - 1) / level.waves.length),
    0,
  ) / played.length;

/** The leaning that goes farthest. `play` must play the same games each time. */
export async function practise(
  level: Level,
  kinds: readonly TowerKind[],
  play: (lean: Lean) => Promise<readonly Outcome[]>,
): Promise<Lean> {
  const tried = await Promise.all(
    leaningsFor(kinds).map(async (lean) => ({ lean, far: howFar(level, await play(lean)) })),
  );
  return tried.reduce((best, one) => (one.far > best.far ? one : best)).lean;
}
