// Reads the land of a level's file (level.ts): its cells, the roads and rivers through them, how high they lie. The
// rules look at the ground and the roads alone; heights, slopes, rivers and bridges are for the picture. They are
// written down and not guessed from the heights: two slopes back to back look like level ground.
import { DIRECTIONS, directionTo, fromOffset, type Hex, hexKey, UNIT } from './hex.ts';
import type { Cell, GameMap, Gate, Ground, Road, Slope } from './map.ts';
import type { Raw, Reader } from './read.ts';

/** The most cells a level for one player may have, and the fewest free ones beside each road. */
export const MAX_CELLS = 700;
export const MIN_FREE = 12;

/**
 * What is wrong with a land. `field`: a value that is missing, of the wrong kind or out of its range, or a name the form
 * does not know, anywhere in the file; `path` says which. For the rest `at` is the cell.
 */
export type LandFault =
  | { readonly code: 'too-large' | 'ways-end-apart' }
  | { readonly code: 'field'; readonly path: string }
  | {
      readonly code:
        | 'mark'
        | 'gate-twice'
        | 'way-twice'
        | 'way-off-road'
        | 'way-crosses-itself'
        | 'road-unused'
        | 'height'
        | 'slope'
        | 'step-in-road'
        | 'river'
        | 'bridge';
      readonly at: Hex;
    }
  | { readonly code: 'few-free'; readonly at: Hex; readonly free: number };

/** A cell while it is read. */
type Draft = { -readonly [Key in keyof Cell]: Cell[Key] };

const GROUND: ReadonlyMap<string, Ground> = new Map([
  ['.', 'grass'],
  ['#', 'road'],
  ['=', 'road'],
  ['~', 'river'],
  ['t', 'tree'],
  ['o', 'rock'],
]);
/** A road over the sea. */
const BRIDGE = '=';
/** Nothing larger is even looked at, so a broken file cannot keep a phone busy. */
const MOST = { rows: 200, columns: 200, gates: 12, ways: 4, rivers: 12, steps: 500 } as const;
const WAY = new RegExp(`^[0-5]{1,${MOST.steps}}$`);

const opposite = (direction: number): number => (direction + 3) % 6;
const beside = (at: Hex, direction: number): Hex => {
  const { q, r } = DIRECTIONS[direction] as Hex;
  return { q: at.q + q, r: at.r + r };
};
/** Two sides, one across from the other. */
const isStraight = (sides: number): boolean => sides === 0b001001 || sides === 0b010010 || sides === 0b100100;
const placeOf = ({ q, r }: Hex): Hex => ({ q, r });

export function readMap(read: Reader, faults: LandFault[], play: Raw): GameMap {
  const cells = readCells(read, faults, play.land);
  const byKey = new Map(cells.map((cell) => [hexKey(cell), cell]));
  const { gates, roads, keep } = readRoads(read, faults, play.gates, cells, byKey);
  const sides = roadSides(roads);
  if (play.heights !== undefined) readHeights(read, faults, play.heights, byKey);
  if (play.slopes !== undefined) readSlopes(read, faults, play.slopes, byKey, sides);
  if (play.rivers !== undefined) readRivers(read, faults, play.rivers, byKey);
  for (const cell of cells) {
    const road = sides.get(hexKey(cell)) ?? 0;
    // What the pieces of the picture can show: a bridge is straight, and crosses a river square on.
    if (cell.ground === 'river' && cell.river === 0) faults.push({ code: 'river', at: placeOf(cell) });
    // All water is the sea's, at one height: a river higher up would be a pit, and a bridge has no hill to stand on.
    if ((cell.bridge || cell.river) && (cell.height > 0 || cell.slope))
      faults.push({ code: 'height', at: placeOf(cell) });
    if ((cell.bridge || cell.river) && road && !isStraight(road)) faults.push({ code: 'bridge', at: placeOf(cell) });
    // A river under a road over the sea would be two bridges in one.
    if (cell.bridge && cell.river) faults.push({ code: 'bridge', at: placeOf(cell) });
    if (road && cell.river && (!isStraight(cell.river) || cell.river === road))
      faults.push({ code: 'bridge', at: placeOf(cell) });
  }
  if (faults.length === 0) {
    for (const { cells } of roads) {
      const step = cells.slice(1).find((to, i) => !areLevel(byKey, cells[i] as Hex, to));
      if (step) faults.push({ code: 'step-in-road', at: step });
    }
  }
  // Only a land that is otherwise whole is worth counting on.
  if (faults.length === 0) {
    for (const road of roads) {
      const free = freeBeside(byKey, road);
      if (free < MIN_FREE) faults.push({ code: 'few-free', at: road.cells[road.cells.length >> 1] as Hex, free });
    }
  }
  return { cells, byKey, gates, roads, keep };
}

function readRows(read: Reader, path: string, value: unknown, take: (mark: string, at: Hex) => void): void {
  read.list(value, path, MOST.rows).forEach((line, row) => {
    if (typeof line !== 'string' || line.length > MOST.columns) read.wrong(`${path}.${row}`);
    // A space is sea.
    else
      [...line].forEach((mark, column) => {
        if (mark !== ' ') take(mark, fromOffset(column, row));
      });
  });
}

function readCells(read: Reader, faults: LandFault[], value: unknown): Draft[] {
  const cells: Draft[] = [];
  readRows(read, 'play.land', value, (mark, at) => {
    const ground = GROUND.get(mark);
    if (ground) cells.push({ ...at, ground, height: 0, river: 0, bridge: mark === BRIDGE });
    else faults.push({ code: 'mark', at });
  });
  if (cells.length > MAX_CELLS) faults.push({ code: 'too-large' });
  return cells;
}

const readPlace = (read: Reader, value: unknown, path: string): Hex => {
  const at = Array.isArray(value) && value.length === 2 ? value : [undefined, undefined];
  return fromOffset(read.whole(at[0], path, 0, MOST.columns), read.whole(at[1], path, 0, MOST.rows));
};

/** Follows a way's digits from its start; each is a direction, so there is no gap. */
function follow(start: Hex, steps: string): Hex[] {
  const cells = [start];
  for (const digit of steps) cells.push(beside(cells.at(-1) as Hex, Number(digit)));
  return cells;
}

/** The sides by which a line of cells goes in and out of each, by the cell's key. */
function* sidesOf(cells: readonly Hex[]): Generator<readonly [key: string, sides: number]> {
  for (const [i, to] of cells.slice(1).entries()) {
    const from = cells[i] as Hex;
    const direction = directionTo(from, to);
    yield [hexKey(from), 1 << direction];
    yield [hexKey(to), 1 << opposite(direction)];
  }
}

/** The sides by which roads go out of each cell, one bit for each direction, by the cell's key. */
export function roadSides(roads: readonly Road[]): ReadonlyMap<string, number> {
  const sides = new Map<string, number>();
  for (const { cells } of roads) for (const [at, bits] of sidesOf(cells)) sides.set(at, (sides.get(at) ?? 0) | bits);
  return sides;
}

function readRoads(
  read: Reader,
  faults: LandFault[],
  value: unknown,
  cells: readonly Cell[],
  byKey: ReadonlyMap<string, Cell>,
): Pick<GameMap, 'gates' | 'roads' | 'keep'> {
  const gates: Gate[] = [];
  const roads: Road[] = [];
  read.list(value, 'play.gates', MOST.gates).forEach((entry, i) => {
    const path = `play.gates.${i}`;
    const gate = read.record(entry, path, ['at', 'ways']);
    const start = readPlace(read, gate.at, `${path}.at`);
    if (gates.some((other) => hexKey(other) === hexKey(start))) faults.push({ code: 'gate-twice', at: start });
    const seen = new Set<string>();
    const mine: number[] = [];
    read.list(gate.ways, `${path}.ways`, MOST.ways).forEach((way, k) => {
      const steps = read.text(way, `${path}.ways.${k}`, WAY);
      if (steps === '') return;
      if (seen.has(steps)) faults.push({ code: 'way-twice', at: start });
      seen.add(steps);
      mine.push(roads.length);
      roads.push(readWay(faults, byKey, start, steps));
    });
    gates.push({ ...start, roads: mine });
  });
  const keep = roads[0]?.cells.at(-1) ?? { q: 0, r: 0 };
  if (roads.some((road) => hexKey(road.cells.at(-1) as Hex) !== hexKey(keep))) faults.push({ code: 'ways-end-apart' });
  const walked = new Set(roads.flatMap((road) => road.cells.map(hexKey)));
  for (const cell of cells) {
    if (cell.ground === 'road' && !walked.has(hexKey(cell))) faults.push({ code: 'road-unused', at: placeOf(cell) });
  }
  return { gates, roads, keep };
}

function readWay(faults: LandFault[], byKey: ReadonlyMap<string, Cell>, start: Hex, steps: string): Road {
  const cells = follow(start, steps);
  const off = cells.find((cell) => byKey.get(hexKey(cell))?.ground !== 'road');
  if (off) faults.push({ code: 'way-off-road', at: off });
  const seen = new Set<string>();
  const again = cells.find((cell) => seen.size === seen.add(hexKey(cell)).size);
  if (again) faults.push({ code: 'way-crosses-itself', at: again });
  return { cells, length: (cells.length - 1) * UNIT };
}

/** Rows of digits, one for each cell of the land and none beside it. */
function readHeights(read: Reader, faults: LandFault[], value: unknown, byKey: ReadonlyMap<string, Draft>): void {
  const given = new Set<string>();
  readRows(read, 'play.heights', value, (mark, at) => {
    const cell = byKey.get(hexKey(at));
    given.add(hexKey(at));
    if (cell && /^[0-9]$/.test(mark)) cell.height = Number(mark);
    else faults.push({ code: 'height', at });
  });
  for (const [key, cell] of byKey) if (!given.has(key)) faults.push({ code: 'height', at: placeOf(cell) });
}

/** A slope lies on a straight piece of road and climbs along it. */
function readSlopes(
  read: Reader,
  faults: LandFault[],
  value: unknown,
  byKey: ReadonlyMap<string, Draft>,
  roads: ReadonlyMap<string, number>,
): void {
  read.list(value, 'play.slopes', MAX_CELLS).forEach((entry, i) => {
    const path = `play.slopes.${i}`;
    const { at, to, rise } = read.record(entry, path, ['at', 'to', 'rise']);
    const place = readPlace(read, at, `${path}.at`);
    const slope: Slope = {
      direction: read.whole(to, `${path}.to`, 0, 5),
      rise: read.whole(rise, `${path}.rise`, 1, 2),
    };
    const cell = byKey.get(hexKey(place));
    const road = roads.get(hexKey(place)) ?? 0;
    if (!cell || cell.slope || cell.bridge || !isStraight(road) || !((road >> slope.direction) & 1))
      faults.push({ code: 'slope', at: place });
    else cell.slope = slope;
  });
}

/** Each from its first cell to its last, either of which may be the sea or a river it comes from or runs into. */
function readRivers(read: Reader, faults: LandFault[], value: unknown, byKey: ReadonlyMap<string, Draft>): void {
  read.list(value, 'play.rivers', MOST.rivers).forEach((entry, i) => {
    const path = `play.rivers.${i}`;
    const river = read.record(entry, path, ['at', 'way']);
    const cells = follow(readPlace(read, river.at, `${path}.at`), read.text(river.way, `${path}.way`, WAY));
    for (const [k, at] of cells.entries()) {
      const ground = byKey.get(hexKey(at))?.ground;
      const isEnd = k === 0 || k === cells.length - 1;
      if (ground !== 'river' && ground !== 'road' && !(ground === undefined && isEnd))
        faults.push({ code: 'river', at });
    }
    for (const [key, sides] of sidesOf(cells)) {
      const cell = byKey.get(key);
      if (cell) cell.river |= sides;
    }
  });
}

/** How high a cell lies at the side of a neighbour. */
export const heightTowards = ({ height, slope }: Cell, direction: number): number =>
  height + (slope?.direction === direction ? slope.rise : 0);

function areLevel(byKey: ReadonlyMap<string, Cell>, from: Hex, to: Hex): boolean {
  const [here, there] = [byKey.get(hexKey(from)), byKey.get(hexKey(to))];
  const direction = directionTo(from, to);
  return !!here && !!there && heightTowards(here, direction) === heightTowards(there, opposite(direction));
}

/** How many free cells touch a road. */
function freeBeside(byKey: ReadonlyMap<string, Cell>, road: Road): number {
  const free = new Set<string>();
  for (const cell of road.cells) {
    for (const { q, r } of DIRECTIONS) {
      const key = hexKey({ q: cell.q + q, r: cell.r + r });
      if (byKey.get(key)?.ground === 'grass') free.add(key);
    }
  }
  return free.size;
}
