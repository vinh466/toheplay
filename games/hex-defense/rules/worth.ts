// In what the worth of a tower at a cell is told: of whom it stops how many, in which wave, and how much of the road it
// sees. The numbers themselves are played (trial.ts), which nobody needs for the first picture.
import type { EnemyKind } from '../content/units.ts';
import type { State } from './game.ts';
import { type Hex, hexKey, lengthSquared, UNIT } from './hex.ts';
import type { Level } from './level.ts';
import type { Lit } from './light.ts';

/** Who walks past: of which kind, how many, and how far apart. */
export const LINES = {
  crowd: { enemy: 'walker', count: 9, apart: 620 },
  armour: { enemy: 'shell', count: 4, apart: 1100 },
  large: { enemy: 'brute', count: 1, apart: 0 },
} as const satisfies Readonly<Record<string, { enemy: EnemyKind; count: number; apart: number }>>;
export type Line = keyof typeof LINES;
export const LINE_IDS = Object.keys(LINES) as Line[];
export type Worth = Readonly<Record<Line, number>>;

/** The wave a tower would meet: the one under way, or the next. */
export const waveAhead = (level: Level, { phase, wave }: Pick<State, 'phase' | 'wave'>): number =>
  Math.min(level.waves.length, phase === 'wave' ? wave : wave + 1);

/** How many cells of road are in reach, each counted once however many roads share it; without those of `lit`. */
export const roadSeen = ({ map }: Level, hex: Hex, range: number, lit?: Lit): number =>
  map.cells.filter(
    (cell) =>
      cell.ground === 'road' &&
      lengthSquared(cell.q - hex.q, cell.r - hex.r) * UNIT * UNIT <= range * range &&
      !lit?.has(hexKey(cell)),
  ).length;
