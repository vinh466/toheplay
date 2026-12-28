// A map: hexagons, and one fixed road from the gate to the keep. Maps are drawn as text (content/maps.ts), so a map is
// read and changed at a glance; this file turns the text into cells and refuses a road that is not one clear line.
import { DIRECTIONS, fromOffset, type Hex, hexKey, UNIT } from './hex.ts';

/** What stands on a cell. Towers go on `grass` only. */
export type Ground = 'grass' | 'road' | 'tree' | 'rock';

export interface Cell extends Hex {
  readonly ground: Ground;
}

export interface GameMap {
  readonly id: string;
  readonly cells: readonly Cell[];
  readonly byKey: ReadonlyMap<string, Cell>;
  /** The road's cells, from the gate to the keep. */
  readonly road: readonly Hex[];
  /** The road's length in fixed point. */
  readonly length: number;
}

const GROUND: Readonly<Record<string, Ground>> = {
  '.': 'grass',
  '#': 'road',
  S: 'road',
  E: 'road',
  t: 'tree',
  o: 'rock',
};

/** Reads a map: one line a row, odd rows half a cell to the right; `S` the gate, `#` the road, `E` the keep. */
export function parseMap(id: string, text: string): GameMap {
  const rows = text
    .split('\n')
    .map((line) => line.replaceAll(' ', ''))
    .filter((line) => line !== '');
  const cells: Cell[] = [];
  let start: Hex | undefined;
  let end: Hex | undefined;
  rows.forEach((line, row) => {
    [...line].forEach((mark, column) => {
      const ground = GROUND[mark];
      if (!ground) throw new Error(`map ${id}: "${mark}" at row ${row} is not a ground`);
      const hex = fromOffset(column, row);
      if (mark === 'S') start = hex;
      if (mark === 'E') end = hex;
      cells.push({ ...hex, ground });
    });
  });
  if (!start || !end) throw new Error(`map ${id}: it needs one S and one E`);
  const byKey = new Map(cells.map((cell) => [hexKey(cell), cell]));
  const road = follow(id, byKey, start, end);
  return { id, cells, byKey, road, length: (road.length - 1) * UNIT };
}

function follow(id: string, byKey: ReadonlyMap<string, Cell>, start: Hex, end: Hex): Hex[] {
  const road: Hex[] = [start];
  const seen = new Set([hexKey(start)]);
  while (hexKey(road.at(-1) as Hex) !== hexKey(end)) {
    const here = road.at(-1) as Hex;
    const next = DIRECTIONS.map((step) => ({ q: here.q + step.q, r: here.r + step.r })).filter(
      (hex) => byKey.get(hexKey(hex))?.ground === 'road' && !seen.has(hexKey(hex)),
    );
    if (next.length !== 1) throw new Error(`map ${id}: the road has ${next.length} ways on from ${hexKey(here)}`);
    road.push(next[0] as Hex);
    seen.add(hexKey(next[0] as Hex));
  }
  const cells = [...byKey.values()].filter((cell) => cell.ground === 'road').length;
  if (cells !== road.length) throw new Error(`map ${id}: ${cells - road.length} road cells are not on the road`);
  return road;
}

/** Where the road is after `distance`, in fixed point. Exact: a step between neighbours is −1, 0 or 1 on each axis. */
export function roadPoint(map: GameMap, distance: number): Hex {
  const index = Math.min(Math.floor(distance / UNIT), map.road.length - 2);
  const from = map.road[index] as Hex;
  const to = map.road[index + 1] as Hex;
  const along = Math.min(distance - index * UNIT, UNIT);
  return { q: from.q * UNIT + (to.q - from.q) * along, r: from.r * UNIT + (to.r - from.r) * along };
}
