// A good player has played a level before. It judges each choice by itself, so it cannot see beforehand that frost and
// cannons together are worth more than each looks; it finds out by trying, and leans towards what did best.
import type { TowerKind } from '../content/units.ts';
import type { Level } from '../rules/level.ts';
import { formsFor } from '../rules/options.ts';
import type { Hurry, Lean, Outcome } from './player.ts';

/** How much more or less it tries to think of one kind. */
const MORE = 3;

/** What it tries: as it judges, and then of each kind more, less, and none. */
export const leaningsFor = (kinds: readonly TowerKind[]): Lean[] => [
  {},
  ...kinds.flatMap((kind) => [{ [kind]: MORE }, { [kind]: 1 / MORE }, { [kind]: 0 }]),
];
/** How it tries to finish one tower before others: none, and one of each kind, a little or as soon as it can. */
export const hurriesFor = (kinds: readonly TowerKind[]): Hurry[] => [
  {},
  ...kinds.flatMap((kind) => [1.5, 2, 3].map((by) => ({ [kind]: by }))),
];

/** How far games went: the waves held, and of those that were won the lives left, both as parts of a whole. */
export const howFar = (level: Level, played: readonly Outcome[]): number =>
  played.reduce(
    (sum, { wave, won, livesLost }) =>
      sum + (won ? 1 + (level.lives - livesLost) / level.lives : (wave - 1) / level.waves.length),
    0,
  ) / played.length;

/** The way of these that goes farthest. `play` must play the same games each time. */
export async function bestOf<Way>(
  level: Level,
  ways: readonly Way[],
  play: (way: Way) => Promise<readonly Outcome[]>,
): Promise<Way> {
  const tried = await Promise.all(ways.map(async (way) => ({ way, far: howFar(level, await play(way)) })));
  return tried.reduce((best, one) => (one.far > best.far ? one : best)).way;
}
/** How it leans on a level where these kinds may be built. */
export const practise = (
  level: Level,
  kinds: readonly TowerKind[],
  play: (lean: Lean) => Promise<readonly Outcome[]>,
): Promise<Lean> => bestOf(level, leaningsFor(kinds), play);

/** What it knows of a level it has played: what to lean towards, and where there are last forms, what to finish first. */
export interface Learnt {
  readonly lean: Lean;
  readonly hurry?: Hurry;
}
/** The good player of the lab and of the Studio learns this way, so that both speak of the same one. */
export async function learn(
  level: Level,
  kinds: readonly TowerKind[],
  play: (known: Learnt) => Promise<readonly Outcome[]>,
): Promise<Learnt> {
  const lean = await practise(level, kinds, (one) => play({ lean: one }));
  const formed = kinds.filter((kind) => formsFor(kind, level.options).length > 0);
  if (formed.length === 0) return { lean };
  const { hurry = {} } = await bestOf<Learnt>(
    level,
    hurriesFor(formed).map((one) => ({ lean, hurry: one })),
    play,
  );
  return { lean, hurry };
}
