// The way a boss will go: while it comes in, red arrows run once along its road, from its gate to the keep. Read off how
// far it has walked and nothing else: so they stand still in a pause, and are the same after a save. And the gates of the
// wave that comes, on a land with more than one: a few pale arrows lie there as long as the game waits for the horn.
import { BufferGeometry, Color, Float32BufferAttribute } from 'three';
import { UNIT } from '../../rules/hex.ts';

/**
 * A red as bright as a road is not seen on it, and by day a road is too bright for white. So red and edge stand 9 to 1 off
 * each other: whatever lies below, at whatever hour, one of the two stands off it by 3 to 1.
 */
export const WAY = new Color('#8e0a24');
export const WAY_EDGE = new Color('#fffaf5');

/** Pale, in the violet of a gate: a boss alone is red. */
export const COMES = new Color('#fff6e8');
export const COMES_EDGE = new Color('#65519e');

/** They have run through when it has come so far. */
export const LEADS = 2.5 * UNIT;
/** So many cells of them are seen at once. */
const LONG = 9;

/**
 * How large the arrow so many cells from the gate is, 0 to 1. `calm`: all of them are there, and they only lie there. The
 * keep has none. Asked for each picture, so it makes nothing.
 */
export function arrowAt(cell: number, length: number, distance: number, calm: boolean): number {
  const last = Math.floor(length / UNIT);
  if (distance >= LEADS || cell < 1 || cell >= last) return 0;
  if (calm) return 1;
  const behind = (distance / LEADS) * (last + LONG) - cell;
  // It comes quickly and goes slowly.
  return Math.max(0, Math.min(1, 2 * behind, 2 * (1 - behind / LONG)));
}

/** So many of them lie before a gate. */
export const FEW = 5;
/**
 * How large the one so many cells from its gate is: each is a little smaller than the one before. They only lie there, for
 * whoever wants motion too: between waves nothing is drawn.
 */
export const comesAt = (cell: number, length: number): number =>
  cell < 1 || cell > FEW || cell * UNIT >= length ? 0 : 1 - 0.11 * (cell - 1);

/** Half of how thick a stroke is, and how far the pale edge reaches beyond it. */
const THICK = 0.12;
export const RIM = 0.07;

/** The head of an arrow, flat on the ground, that points along z: two strokes with round ends. `rim`: so much wider. */
export function arrow(rim = 0): BufferGeometry {
  const corners: number[] = [];
  for (const [x, z] of [
    [0.34, -0.32],
    [-0.34, -0.32],
  ] as const) {
    // From its middle to all around it: seven corners about its end, then seven about the tip.
    const at = (i: number) => {
      const turn = Math.atan2(x, z) + ((i - 3 - Math.floor(i / 7)) * Math.PI) / 6;
      const end = i % 14 < 7 ? 1 : 0;
      return [x * end + (THICK + rim) * Math.sin(turn), 0, z * end + (THICK + rim) * Math.cos(turn)];
    };
    for (let i = 0; i < 14; i++) corners.push(x / 2, 0, z / 2, ...at(i), ...at(i + 1));
  }
  return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(corners, 3));
}
