// The lamps of an island, in the order in which they stand and light. The save, the sea and the HUD all read them here.
import type { GradeId } from './grades.ts';

/** The keep was held; no life was lost; and it was held at "Khó". */
export const LAMPS = ['held', 'whole', 'hard'] as const;
export type Lamp = (typeof LAMPS)[number];

/** Those a game of this strength can win. Nothing is said of the third where it is not to be had. */
export const lampsAt = (grade: GradeId): readonly Lamp[] =>
  grade === 'hard' ? LAMPS : LAMPS.filter((lamp) => lamp !== 'hard');
