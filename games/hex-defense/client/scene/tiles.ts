// Which of the pack's pieces a cell's ground is, and how it is turned: a road, a river, a crossing, a slope, a coast or
// plain grass. The pack has one piece for each way in which sides can be open, up to turning.
import { DIRECTIONS, hexKey } from '../../rules/hex.ts';
import type { Cell, GameMap } from '../../rules/map.ts';

export interface Tile {
  readonly name: string;
  /** In sixths. */
  readonly turn: number;
}

/** The open sides of the pack's roads and rivers, one bit for each direction, by the letter of their name. */
const OPEN: Readonly<Record<string, number>> = {
  A: 0b001001,
  B: 0b101000,
  C: 0b011000,
  D: 0b101010,
  E: 0b101001,
  F: 0b001011,
  G: 0b011100,
  H: 0b011101,
  I: 0b110110,
  J: 0b001111,
  K: 0b111110,
  L: 0b111111,
  M: 0b001000,
};
/** The sides at the sea of its coasts. */
const SHORE: Readonly<Record<string, number>> = { A: 0b000010, B: 0b000110, C: 0b000111, D: 0b100111 };

const turned = (sides: number, by: number): number => ((sides << by) | (sides >> (6 - by))) & 0b111111;

function find(table: Readonly<Record<string, number>>, sides: number, kind: string): Tile | undefined {
  for (const [letter, open] of Object.entries(table)) {
    for (let turn = 0; turn < 6; turn++) if (turned(open, turn) === sides) return { name: `${kind}_${letter}`, turn };
  }
  return undefined;
}

const bits = (is: (direction: number) => boolean): number =>
  DIRECTIONS.reduce((sides, _, direction) => (is(direction) ? sides | (1 << direction) : sides), 0);

/** The cell beside another. */
export const besideOn = ({ byKey }: Pick<GameMap, 'byKey'>, { q, r }: Cell, direction: number): Cell | undefined => {
  const step = DIRECTIONS[direction] as (typeof DIRECTIONS)[number];
  return byKey.get(hexKey({ q: q + step.q, r: r + step.r }));
};

/** The sides by which roads go out of each cell, by its key. */
export function roadSides({ roads }: Pick<GameMap, 'roads'>): ReadonlyMap<string, number> {
  const sides = new Map<string, number>();
  const open = (key: string, direction: number) => sides.set(key, (sides.get(key) ?? 0) | (1 << direction));
  for (const { cells } of roads) {
    for (const [i, to] of cells.slice(1).entries()) {
      const from = cells[i] as Cell;
      const direction = DIRECTIONS.findIndex(({ q, r }) => from.q + q === to.q && from.r + r === to.r);
      open(hexKey(from), direction);
      open(hexKey(to), (direction + 3) % 6);
    }
  }
  return sides;
}

/** `road`: the sides by which roads go out of the cell. `roll`, 0 to 1, chooses where the pack has two of a kind. */
export function tileOf(map: Pick<GameMap, 'byKey'>, cell: Cell, road: number, roll: number): Tile {
  const { slope, river, height } = cell;
  if (slope) return { name: `road_A_sloped_${slope.rise === 2 ? 'high' : 'low'}`, turn: slope.direction };
  if (river && road) {
    for (let turn = 0; turn < 6; turn++) {
      if (turned(OPEN.A as number, turn) !== river) continue;
      if (turned(0b010010, turn) === road) return { name: 'river_crossing_A', turn };
      if (turned(0b100100, turn) === road) return { name: 'river_crossing_B', turn };
    }
  }
  if (river) {
    // The pack has no spring: a river that begins on land comes from under a straight piece.
    const found = find(OPEN, river, 'river');
    if (!found || found.name === 'river_M') return { name: 'river_A', turn: Math.log2(river & -river) };
    return found.name === 'river_A' && roll > 0.45 ? { ...found, name: 'river_A_curvy' } : found;
  }
  if (road) return find(OPEN, road, 'road') ?? { name: 'road_L', turn: 0 };
  // A bridge is over water, so it counts as sea.
  const sea = bits((direction) => (besideOn(map, cell, direction)?.bridge ?? true) === true);
  return (height === 0 && find(SHORE, sea, 'coast')) || { name: 'grass', turn: 0 };
}
