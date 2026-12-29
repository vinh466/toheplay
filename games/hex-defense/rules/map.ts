// A map: hexagons, gates, and the roads from each gate to the one keep. Roads may join, and a gate may have several.
// It is read from a level's file (level.ts), which has checked it.
import { type Hex, UNIT } from './hex.ts';

/** What stands on a cell. Towers go on `grass` only. */
export type Ground = 'grass' | 'road' | 'tree' | 'rock';

export interface Cell extends Hex {
  readonly ground: Ground;
}

export interface Road {
  /** Its cells, from the gate to the keep. */
  readonly cells: readonly Hex[];
  /** Its length in fixed point. */
  readonly length: number;
}

export interface Gate extends Hex {
  /** Its roads, as places in the map's `roads`. With more than one, its enemies take them in turn. */
  readonly roads: readonly number[];
}

export interface GameMap {
  readonly cells: readonly Cell[];
  readonly byKey: ReadonlyMap<string, Cell>;
  readonly gates: readonly Gate[];
  readonly roads: readonly Road[];
  readonly keep: Hex;
}

/** Where a road is after `distance`, in fixed point. Exact: a step between neighbours is −1, 0 or 1 on each axis. */
export function roadPoint(road: Road, distance: number): Hex {
  const index = Math.min(Math.floor(distance / UNIT), road.cells.length - 2);
  const from = road.cells[index] as Hex;
  const to = road.cells[index + 1] as Hex;
  const along = Math.min(distance - index * UNIT, UNIT);
  return { q: from.q * UNIT + (to.q - from.q) * along, r: from.r * UNIT + (to.r - from.r) * along };
}
