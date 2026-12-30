// Where a cell is in the picture, and back; and how high things lie. The rules are flat and know nothing of heights.
import type { Vector3Like } from 'three';
import { DIRECTIONS, type Hex, hexKey, roundHex, UNIT } from '../../rules/hex.ts';
import type { GameMap, Road } from '../../rules/map.ts';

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
const BRIDGE_TOP = 0.2 * PACK_SIZE;

/** A cell's centre on the ground, with a cell's corner 1 away from it. */
export const toWorld = (q: number, r: number) => ({ x: SQRT3 * (q + r / 2), z: 1.5 * r });
/** The cell under a point of the ground. */
export const toHex = (x: number, z: number): Hex => roundHex(x / SQRT3 - z / 3, z / 1.5);

/**
 * How high the ground is at a point, given in cells: up a slope, over a bridge. Everything that stands, walks, flies or
 * is pointed at asks here. Out at sea it is the sea.
 */
export function surfaceAt({ byKey }: Pick<GameMap, 'byKey'>, { q, r }: Hex): number {
  const cell = byKey.get(hexKey(roundHex(q, r)));
  if (!cell) return SEA;
  const [right, down] = [q - cell.q, r - cell.r];
  let height = cell.height * RISE;
  if (cell.slope) {
    // From its low edge, half a cell before the middle, to the high one. The pack's slopes are steep below and flat above.
    const way = DIRECTIONS[cell.slope.direction] as Hex;
    const along = right * way.q + down * way.r + (right * way.r + down * way.q) / 2;
    const climbed = Math.min(1, Math.max(0, along + 0.5));
    height += climbed * (2 - climbed) * cell.slope.rise * RISE;
  }
  if (cell.ground !== 'road') return height;
  // The pack's bridges are flat over the river and steep at the banks.
  const arch = cell.river ? Math.max(0, 1 - (4 * (right * right + right * down + down * down)) ** 2) : 0;
  return height - ROAD_DEPTH + arch * (ROAD_DEPTH + BRIDGE_TOP);
}

/** Where a road is after a distance in the rules' fixed point. */
export function alongRoad(map: GameMap, road: Road, distance: number): Vector3Like {
  const index = Math.min(Math.floor(distance / UNIT), road.cells.length - 2);
  const [from, to] = [road.cells[index] as Hex, road.cells[index + 1] as Hex];
  const part = Math.min(1, distance / UNIT - index);
  const at = { q: from.q + (to.q - from.q) * part, r: from.r + (to.r - from.r) * part };
  return { ...toWorld(at.q, at.r), y: surfaceAt(map, at) };
}

/** The chosen block with what stands on it, or may stand there soon, on the glass: its middle, its two ends, and half its width. */
export interface Block {
  readonly x: number;
  readonly top: number;
  readonly low: number;
  readonly half: number;
}
