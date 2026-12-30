// What is taken of whose music: one round of a piece for each hour. tools/bake-music.ts makes the files.
import type { Hour } from '../rules/level.ts';

export interface Round {
  /** The file's name in the folder one bakes from. It is not kept here, for its size: assets/credits.json says where it is. */
  readonly file: string;
  /** Where the round begins, in seconds: at a place that sounds like the one a round later. */
  readonly from: number;
}

export const ROUNDS: Readonly<Record<Hour, Round>> = {
  day: { file: 'le-grand-village.ogg', from: 36.3 },
  dusk: { file: 'la-citadelle.ogg', from: 33.5 },
  night: { file: 'childhood-scene.ogg', from: 72.2 },
};
