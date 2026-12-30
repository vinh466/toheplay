// How small and how large each number of a level may be: for the fields one types in, and for the words of a fault. The
// readers of the rules and of the sketch have the last word; a test holds this against them.
import { MAX_WAVE } from '../../rules/level.ts';

/** How long the name of a level may be: it names a file, and stands in lists. */
export const LONGEST_ID = 40;

export interface Range {
  readonly least: number;
  readonly most: number;
}

export const RANGES = {
  'draft.wish': { least: 1, most: 100 },
  'draft.seed': { least: 0, most: 1_000_000 },
  'draft.woods': { least: 0, most: 100 },
  'draft.clear': { least: 1, most: 9 },
  'draft.bends': { least: 0, most: 100 },
  'play.strength': { least: 1, most: 10_000 },
  'play.gold': { least: 0, most: 100_000 },
  'play.lives': { least: 1, most: 1000 },
  'play.waves.#.health': { least: 1, most: 1_000_000 },
  'play.waves.#.reward': { least: 0, most: 10_000 },
  'play.waves.#.groups.#.count': { least: 1, most: MAX_WAVE },
  'play.waves.#.groups.#.gap': { least: 1, most: 2000 },
  'play.waves.#.groups.#.after': { least: 0, most: 20_000 },
} as const satisfies Readonly<Record<string, Range>>;
export type Ranged = keyof typeof RANGES;

/** A path without its numbers: that of all waves is one. */
export const formOf = (path: string): string => path.replaceAll(/\.\d+(?=\.|$)/g, '.#');
export const rangeOf = (path: string): Range | undefined => (RANGES as Readonly<Record<string, Range>>)[formOf(path)];
