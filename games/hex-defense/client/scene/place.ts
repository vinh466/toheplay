// Where a cell is in the picture, and back.
import { type Hex, roundHex } from '../../rules/hex.ts';

export const SQRT3 = Math.sqrt(3);

/** A cell's centre on the ground, with a cell's corner 1 away from it. */
export const toWorld = (q: number, r: number) => ({ x: SQRT3 * (q + r / 2), z: 1.5 * r });
/** The cell under a point of the ground. */
export const toHex = (x: number, z: number): Hex => roundHex(x / SQRT3 - z / 3, z / 1.5);
