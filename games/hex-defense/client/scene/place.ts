// Where a cell is in the picture, and back; and how high things lie. The rules are flat and know nothing of heights.
import { DIRECTIONS, type Hex, hexKey, roundHex, UNIT } from '../../rules/hex.ts';
import { heightTowards } from '../../rules/land.ts';
import type { Cell, GameMap, Road } from '../../rules/map.ts';

export const SQRT3 = Math.sqrt(3);
/** The pack's cells are 2 wide, ours the root of 3. */
export const PACK_SIZE = SQRT3 / 2;
/** A step of height in the picture. */
export const RISE = 0.5 * PACK_SIZE;
/** The sea, below land of height 0. */
export const SEA = -0.2 * PACK_SIZE;
/** A sixth of a turn: from one direction to the next. */
export const SIXTH = Math.PI / 3;
/** A road lies a little lower than the grass beside it. */
const ROAD_DEPTH = 0.05 * PACK_SIZE;
/** The middle of a bridge over a river. */
const BRIDGE_TOP = 0.14 * PACK_SIZE;

/** A cell's centre on the ground, with a cell's corner 1 away from it. */
export const toWorld = (q: number, r: number) => ({ x: SQRT3 * (q + r / 2), z: 1.5 * r });
/** The cell under a point of the ground. */
export const toHex = (x: number, z: number): Hex => roundHex(x / SQRT3 - z / 3, z / 1.5);

/** How high the middle of a cell lies. */
export function groundOf({ ground, height, slope, river }: Cell): number {
  const middle = (height + (slope ? slope.rise / 2 : 0)) * RISE;
  if (ground !== 'road') return middle;
  return river ? middle + BRIDGE_TOP : middle - ROAD_DEPTH;
}

export interface Along {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** Where a road is after a distance in the rules' fixed point: up a slope, over a bridge. */
export function alongRoad({ byKey }: GameMap, { cells }: Road, distance: number): Along {
  const index = Math.min(Math.floor(distance / UNIT), cells.length - 2);
  const [from, to] = [cells[index] as Hex, cells[index + 1] as Hex];
  const part = Math.min(1, distance / UNIT - index);
  const { x, z } = toWorld(from.q + (to.q - from.q) * part, from.r + (to.r - from.r) * part);
  const [here, there] = [byKey.get(hexKey(from)), byKey.get(hexKey(to))];
  if (!here || !there) return { x, y: 0, z };
  // The edge between two cells is at one height; the middle of a cell may be higher or lower.
  const direction = DIRECTIONS.findIndex(({ q, r }) => from.q + q === to.q && from.r + r === to.r);
  const edge = heightTowards(here, direction) * RISE - ROAD_DEPTH;
  const middle = groundOf(part < 0.5 ? here : there);
  return { x, y: middle + (edge - middle) * (1 - Math.abs(part * 2 - 1)), z };
}
