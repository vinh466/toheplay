// The tool that makes a map from a sketch: a clean coast, rivers, roads with their bridges, heights, woods. It runs on
// the developer's machine and never on a phone; a level's file holds the cells. The same sketch gives the same cells on
// every machine (chance.ts), and a sketch that does not work gives faults, not an exception.
import { type Hex, hexKey, sameHex, toOffset } from '../rules/hex.ts';
import { chance, drift } from './chance.ts';
import { readSketch, type Sketch, type SketchFault } from './sketch.ts';
import { beside, directionTo, findWay, opposite } from './way.ts';

export interface Spot extends Hex {
  ground: 'grass' | 'road' | 'tree' | 'rock' | 'river';
  /** A sloped cell's height is that of its low end. */
  height: number;
  /** The sides a river or a road goes out by: one bit for each direction. */
  river: number;
  road: number;
  /** A road over the sea. */
  bridge: boolean;
  /** The direction in which a road climbs, and how much. */
  slope?: { readonly direction: number; readonly rise: number };
  /** How many cells to the nearest road. */
  near: number;
}

export interface Drawn {
  readonly spots: ReadonlyMap<string, Spot>;
  /** From a gate to the keep, in the order of the sketch's ways. */
  readonly roads: readonly (readonly Hex[])[];
  /** As a level's file has them (packs-and-studio.md §2). */
  readonly land: readonly string[];
  readonly gates: readonly { readonly at: Place; readonly ways: readonly string[] }[];
  readonly heights: readonly string[];
  /** These two only if there are any. */
  readonly slopes?: readonly { readonly at: Place; readonly to: number; readonly rise: number }[];
  readonly rivers?: readonly { readonly at: Place; readonly way: string }[];
}

export type Place = readonly [column: number, row: number];

/** What a level's file has of a drawing. */
export type Cells = Omit<Drawn, 'spots' | 'roads'>;
export const cellsOf = ({ spots: _spots, roads: _roads, ...cells }: Drawn): Cells => cells;

/** The `play` of a level's file without its cells: what a person sets and no tool draws. */
export function withoutCells(play: Readonly<Record<string, unknown>>): Record<string, unknown> {
  const { land: _land, gates: _gates, heights: _heights, slopes: _slopes, rivers: _rivers, ...rest } = play;
  return rest;
}

export type Drawing =
  | { readonly drawn: Drawn; readonly faults?: undefined }
  | { readonly drawn?: undefined; readonly faults: readonly SketchFault[] };

type Spots = Map<string, Spot>;
const SIDES = [0, 1, 2, 3, 4, 5] as const;
const around = (cell: Hex): Hex[] => SIDES.map((direction) => beside(cell, direction));
const spotAt = (spots: Spots, cell: Hex): Spot | undefined => spots.get(hexKey(cell));
const open = (sides: number): number => SIDES.filter((side) => (sides >> side) & 1).length;
/** In by one side and out by the one across. */
export const isStraight = (sides: number): boolean => sides === 0b001001 || sides === 0b010010 || sides === 0b100100;
const fresh = ({ q, r }: Hex, height = 0): Spot => ({
  q,
  r,
  ground: 'grass',
  height,
  river: 0,
  road: 0,
  bridge: false,
  near: Infinity,
});

/** Draws a sketch, given as the data of a file. */
export function drawSketch(raw: unknown): Drawing {
  const read = readSketch(raw);
  if ('faults' in read) return read;
  const { sketch } = read;
  const faults: SketchFault[] = [];
  const spots: Spots = new Map(sketch.land.map((cell) => [hexKey(cell), fresh(cell, cell.height)]));
  cleanCoast(spots, new Set([sketch.keep, ...sketch.ways.flat()].flatMap((at) => [at, ...around(at)]).map(hexKey)));
  const rivers = drawRivers(sketch, spots, faults);
  flatten(spots);
  const roads = drawRoads(sketch, spots, faults);
  if (faults.length > 0) return { faults };
  slope(spots, roads, faults);
  if (faults.length > 0) return { faults };
  measure(spots);
  grow(sketch, spots);
  const slopes = [...spots.values()].flatMap((spot) =>
    spot.slope ? [{ at: toOffset(spot), to: spot.slope.direction, rise: spot.slope.rise }] : [],
  );
  const drawn = {
    spots,
    roads,
    land: rowsOf(sketch, spots, (spot) => (spot.bridge ? '=' : MARK[spot.ground])),
    gates: gatesOf(roads),
    heights: rowsOf(sketch, spots, ({ height }) => String(height)),
    ...(slopes.length > 0 ? { slopes } : {}),
    ...(rivers.length > 0
      ? { rivers: rivers.map((path) => ({ at: toOffset(path[0] as Hex), way: wayOf(path) })) }
      : {}),
  };
  return { drawn };
}

/** The sides of a cell of land with water on them. A bridge is over water. */
export const waterBeside = (spots: ReadonlyMap<string, Spot>, cell: Hex): number =>
  SIDES.reduce((sides: number, side) => {
    const spot = spots.get(hexKey(beside(cell, side)));
    return spot && !spot.bridge ? sides : sides | (1 << side);
  }, 0);

/** Whether the coast's pieces can draw a cell: one stretch of water beside it, of four sides at most. */
export function isCleanCoast(water: number): boolean {
  const stretches = SIDES.filter((side) => (water >> side) & 1 && !((water >> ((side + 5) % 6)) & 1)).length;
  return stretches <= 1 && open(water) <= 4;
}

/** Takes away specks and fills holes of one cell, until the coast can be drawn. What is `kept` stays. */
function cleanCoast(spots: Spots, kept: ReadonlySet<string>): void {
  for (let changed = true; changed; ) {
    changed = false;
    // First every hole, then what sticks out: a filled cell has water on one side at most, so it is never taken again
    // unless its neighbours go, and land only shrinks from there. So this ends.
    for (const spot of [...spots.values()]) {
      for (const cell of around(spot)) {
        if (spotAt(spots, cell) || around(cell).filter((other) => spotAt(spots, other)).length < 6) continue;
        spots.set(hexKey(cell), fresh(cell, spot.height));
        changed = true;
      }
    }
    for (const [key, spot] of [...spots]) {
      if (kept.has(key) || isCleanCoast(waterBeside(spots, spot))) continue;
      spots.delete(key);
      changed = true;
    }
  }
}

/** Gives each river from its first cell to its last, with one of the sea at either end if it comes or goes there. */
function drawRivers(sketch: Sketch, spots: Spots, faults: SketchFault[]): Hex[][] {
  const { rivers, seed, cover } = sketch;
  const drawn: Hex[][] = [];
  for (const points of rivers) {
    let path: Hex[] = [points[0] as Hex];
    for (const [i, to] of points.slice(1).entries()) {
      // Only its first and its last stretch may lie in the sea.
      const atSea = i === 0 || i === points.length - 2;
      const own = new Set(path.map(hexKey));
      const part = findWay({
        from: path.at(-1) as Hex,
        to,
        facing: facingOf(path),
        onward: points[i + 2],
        cost(cell, direction, before) {
          // The sea has no end, the drawing has.
          if (own.has(hexKey(cell)) || !(atSea ? inFrame(sketch, cell) : spotAt(spots, cell))) return Infinity;
          if (cover.has(hexKey(cell)) && !sameHex(cell, to)) return Infinity;
          return 1 + drift(seed, cell, 3, 1) * 1.6 + (direction === before ? 0 : 0.4);
        },
      });
      if (!part) {
        faults.push({ code: 'river-blocked', at: to, from: path.at(-1) as Hex });
        break;
      }
      path = [...path, ...part.slice(1)];
    }
    // It ends in a river it meets.
    const met = path.findIndex((cell, i) => i > 0 && spotAt(spots, cell)?.river);
    if (met > 0) path = path.slice(0, met + 1);
    link(spots, path, 'river');
    for (const cell of path) {
      const spot = spotAt(spots, cell);
      if (spot) spot.ground = 'river';
    }
    const first = path.findIndex((cell) => spotAt(spots, cell));
    const last = path.findLastIndex((cell) => spotAt(spots, cell));
    if (first >= 0) drawn.push(path.slice(Math.max(0, first - 1), last + 2));
  }
  return drawn;
}

function inFrame({ columns, rows }: Sketch, cell: Hex): boolean {
  const [column, row] = toOffset(cell);
  return column >= 0 && column < columns && row >= 0 && row < rows;
}

/** The direction in which a path arrives at its end. */
const facingOf = (path: readonly Hex[]): number | undefined =>
  path.length > 1 ? directionTo(path.at(-2) as Hex, path.at(-1) as Hex) : undefined;

/** Opens the sides by which a path goes from cell to cell. */
function link(spots: Spots, path: readonly Hex[], what: 'river' | 'road'): void {
  for (const [i, to] of path.slice(1).entries()) {
    const from = path[i] as Hex;
    const direction = directionTo(from, to);
    const [here, there] = [spotAt(spots, from), spotAt(spots, to)];
    if (here) here[what] |= 1 << direction;
    if (there) there[what] |= 1 << opposite(direction);
  }
}

/** Whether the land is flat here: at the sea, at a river and beside one. */
const isLow = (spots: Spots, spot: Spot): boolean =>
  !!(spot.river || waterBeside(spots, spot)) || around(spot).some((cell) => spotAt(spots, cell)?.river);

function flatten(spots: Spots): void {
  for (const spot of spots.values()) if (isLow(spots, spot)) spot.height = 0;
}

function drawRoads(sketch: Sketch, spots: Spots, faults: SketchFault[]): readonly (readonly Hex[])[] {
  const all = sketch.ways.map((way) => [...way, sketch.keep]);
  // Looked at before the first road is drawn: later, a bridge is there.
  const ends = new Set([sketch.keep, ...sketch.ways.map((way) => way[0] as Hex)].map(hexKey));
  for (const [key, at] of new Map(all.flat().map((at) => [hexKey(at), at]))) {
    const spot = spots.get(key);
    if (!spot) faults.push({ code: 'point-at-sea', at });
    // On its way a road may have its point on a bridge over a river.
    else if (spot.river && ends.has(key)) faults.push({ code: 'point-in-river', at });
  }
  if (faults.length > 0) return [];

  const roads: Hex[][] = [];
  const drawn: Older[] = [];
  for (const points of all) {
    const road = drawRoad(sketch, spots, drawn, points);
    const fault = 'code' in road ? road : flawOf(road, points, drawn);
    if (fault || 'code' in road) {
      if (fault) faults.push(fault);
      continue;
    }
    for (const cell of road) {
      if (!spotAt(spots, cell)) spots.set(hexKey(cell), { ...fresh(cell), bridge: true });
      (spotAt(spots, cell) as Spot).ground = 'road';
    }
    link(spots, road, 'road');
    roads.push(road);
    drawn.push({ road, points });
  }
  // Side by side, two roads look like one: nobody could tell where an enemy goes.
  if (faults.length === 0) {
    for (const spot of spots.values()) if (touches(spots, spot)) faults.push({ code: 'roads-touch', at: hexOf(spot) });
  }
  return roads;
}

const hexOf = ({ q, r }: Hex): Hex => ({ q, r });
const linked = (spot: Spot): Hex[] => SIDES.filter((side) => (spot.road >> side) & 1).map((side) => beside(spot, side));

/** Whether a road has another beside it that it neither leads to nor meets in the next cell. */
function touches(spots: Spots, spot: Spot): boolean {
  if (!spot.road) return false;
  const next = linked(spot);
  return around(spot).some((cell) => {
    const other = spotAt(spots, cell);
    if (!other?.road || next.some((one) => sameHex(one, cell))) return false;
    return !linked(other).some((one) => next.some((two) => sameHex(one, two)));
  });
}

interface Older {
  readonly road: readonly Hex[];
  /** What it was drawn from, with the keep. */
  readonly points: readonly Hex[];
}

const placeIn = (cells: readonly Hex[], cell: Hex): number => cells.findIndex((other) => sameHex(other, cell));

/**
 * One road over its points. As long as its points are those of an older road, one after the other, it is that road; then
 * it goes alone; and from the first of its points that lies on an older road it is that one, to the keep.
 */
function drawRoad(sketch: Sketch, spots: Spots, drawn: readonly Older[], points: readonly Hex[]): Hex[] | SketchFault {
  const keep = points.at(-1) as Hex;
  const inCommon = ({ points: others }: Older) => {
    const parted = points.findIndex((at, i) => !others[i] || !sameHex(at, others[i]));
    return parted < 0 ? points.length : parted;
  };
  const nearest = drawn.reduce<Older | undefined>(
    (best, one) => (inCommon(one) > (best ? inCommon(best) : 0) ? one : best),
    undefined,
  );
  let next = nearest ? inCommon(nearest) : 1;
  const start = points[next - 1] as Hex;
  let path: Hex[] = nearest ? nearest.road.slice(0, placeIn(nearest.road, start) + 1) : [start];
  // A gate of its own that lies on an older road joins it at once.
  const joined = nearest ? undefined : joinAt(drawn, points, 0);
  if (joined) return 'code' in joined ? joined : [...joined.tail];
  if (nearest && spotAt(spots, start)?.river) return { code: 'point-in-river', at: start };
  for (; next < points.length; next++) {
    const to = points[next] as Hex;
    const join = sameHex(to, keep) ? undefined : joinAt(drawn, points, next);
    if (join && 'code' in join) return join;
    if (join && spotAt(spots, to)?.river) return { code: 'point-in-river', at: to };
    const leaving = join && directionTo(join.tail[0] as Hex, join.tail[1] as Hex);
    const part = findRoad(sketch, spots, path, to, points.slice(next + 1), leaving);
    if (!part) return { code: 'road-blocked', at: to, from: path.at(-1) as Hex };
    path = [...path, ...part.slice(1)];
    if (join) return [...path, ...join.tail.slice(1)];
  }
  return path;
}

/** The rest of the older road that passes a point and, in their order, all after it. */
function joinAt(
  drawn: readonly Older[],
  points: readonly Hex[],
  index: number,
): { readonly tail: readonly Hex[] } | SketchFault | undefined {
  const at = points[index] as Hex;
  const tails = drawn.flatMap(({ road }) => (placeIn(road, at) < 0 ? [] : [road.slice(placeIn(road, at))]));
  const missedIn = (tail: readonly Hex[]) =>
    points.slice(index).find((point, i, rest) => {
      const before = rest[i - 1];
      return placeIn(tail, point) < 0 || (before && placeIn(tail, before) >= placeIn(tail, point));
    });
  const tail = tails.find((one) => !missedIn(one));
  if (tail) return { tail };
  const [first] = tails;
  return first && { code: 'point-missed', at: missedIn(first) ?? at };
}

/** What a road that is put together from its own part and older ones may still have wrong. */
function flawOf(road: readonly Hex[], points: readonly Hex[], drawn: readonly Older[]): SketchFault | undefined {
  const again = road.find((cell, i) => placeIn(road, cell) < i);
  if (again) return { code: 'road-loops', at: again };
  const same = drawn.some(
    ({ road: other }) => other.length === road.length && other.every((cell, i) => sameHex(cell, road[i] as Hex)),
  );
  return same ? { code: 'way-twice', at: points[0] as Hex } : undefined;
}

/** The next stretch of a road. It keeps off the shore, off steep ground and off other roads, and winds a little. */
function findRoad(
  sketch: Sketch,
  spots: Spots,
  path: readonly Hex[],
  to: Hex,
  later: readonly Hex[],
  leaving: number | undefined,
): Hex[] | undefined {
  const { bridges, bends, seed, cover } = sketch;
  const own = new Set(path.map(hexKey));
  // A point still to come is not walked over before its turn.
  const shut = new Set([...own, ...later.map(hexKey)]);
  const isLand = (cell: Hex) => spotAt(spots, cell)?.bridge === false;
  return findWay({
    from: path.at(-1) as Hex,
    to,
    facing: facingOf(path),
    leaving,
    onward: leaving === undefined ? later[0] : undefined,
    cost(cell, direction, before) {
      const spot = spotAt(spots, cell);
      const goal = sameHex(cell, to);
      if (shut.has(hexKey(cell)) || ((spot?.road || cover.has(hexKey(cell))) && !goal)) return Infinity;
      const from = beside(cell, opposite(direction));
      const straight = before === undefined || direction === before;
      const behind = spotAt(spots, from);
      // On a bridge, over the sea or a river, nobody turns.
      if ((!isLand(from) || behind?.river) && !straight) return Infinity;
      if (!spot) return bridges && inFrame(sketch, cell) ? 3 : Infinity;
      if (spot.river) {
        const across = isStraight(spot.river) && !((spot.river >> direction) & 1);
        const next = spotAt(spots, beside(cell, direction));
        return across && next && !next.river ? 4 : Infinity;
      }
      const neighbours = around(cell).filter((other) => !sameHex(other, from));
      const crowded = neighbours.filter((other) => spotAt(spots, other)?.road || own.has(hexKey(other))).length;
      const climb = behind ? Math.abs(spot.height - behind.height) : 0;
      const shore = waterBeside(spots, spot) ? 3 : 0;
      return 1 + (drift(seed, cell, 3, 2) * bends) / 25 + shore + climb * 1.5 + crowded * 6;
    },
  });
}

/** From the keep outward a road keeps its height until a straight cell can carry a slope. */
function slope(spots: Spots, roads: readonly (readonly Hex[])[], faults: SketchFault[]): void {
  /** The height at which a cell's far end leaves off. */
  const settled = new Map<string, number>();
  for (const road of roads) {
    const outward = [...road].reverse().map((cell) => spotAt(spots, cell) as Spot);
    for (let from = 0; from < outward.length; ) {
      if (settled.has(hexKey(outward[from] as Spot))) {
        from += 1;
        continue;
      }
      // A stretch of its own: to the gate, or to where it meets a road that has its height already, at a split.
      let to = from;
      while (to < outward.length && !settled.has(hexKey(outward[to] as Spot))) to += 1;
      const start =
        from === 0 ? (outward[0] as Spot).height : (settled.get(hexKey(outward[from - 1] as Spot)) as number);
      const met = outward[to];
      const end = met && settled.get(hexKey(met));
      const wanted = outward.slice(from, to).map((spot) => spot.height);
      let height = climb(outward, from, to, start, (i) => wanted[i - from] as number);
      // Following the land it arrived too high or too low: then it makes for that height from the start.
      if (end !== undefined && height !== end) height = climb(outward, from, to, start, () => end);
      if (met && height !== end) faults.push({ code: 'road-too-steep', at: hexOf(met) });
      for (const [i, spot] of outward.slice(from, to).entries()) {
        const outer = outward[from + i + 1];
        const climbs = spot.slope && outer && spot.slope.direction === directionTo(spot, outer);
        settled.set(hexKey(spot), spot.height + (climbs ? (spot.slope?.rise ?? 0) : 0));
      }
      from = to;
    }
  }
  // Beside a road a cliff is two high at most, so nothing hides it.
  for (const spot of spots.values()) {
    if (!spot.road) continue;
    for (const cell of around(spot)) {
      const other = spotAt(spots, cell);
      if (!other || other.road || isLow(spots, other)) continue;
      other.height = Math.min(Math.max(other.height, spot.height - 2), spot.height + 2);
    }
  }
}

/** Gives the cells of a stretch their heights, from `height` on; returns the height it ends at. */
function climb(
  outward: readonly Spot[],
  from: number,
  to: number,
  height: number,
  wantedAt: (index: number) => number,
): number {
  let now = height;
  for (let i = from; i < to; i++) {
    const spot = outward[i] as Spot;
    const [inner, outer] = [outward[i - 1], outward[i + 1]];
    const wanted = wantedAt(i);
    spot.height = now;
    delete spot.slope;
    if (wanted === now || !inner || !outer || !isStraight(spot.road) || spot.river || spot.bridge) continue;
    const rise = Math.min(2, Math.abs(wanted - now));
    if (wanted > now) {
      spot.slope = { direction: directionTo(spot, outer), rise };
      now += rise;
    } else {
      spot.slope = { direction: directionTo(spot, inner), rise };
      now -= rise;
      spot.height = now;
    }
  }
  return now;
}

/** Counts how far each cell is from a road. */
function measure(spots: Spots): void {
  let edge = [...spots.values()].filter((spot) => spot.road);
  for (const spot of edge) spot.near = 0;
  for (let near = 1; edge.length > 0; near++) {
    const next: Spot[] = [];
    for (const cell of edge.flatMap(around)) {
      const spot = spotAt(spots, cell);
      if (!spot || spot.near <= near) continue;
      spot.near = near;
      next.push(spot);
    }
    edge = next;
  }
}

/** Woods where no tower would stand, and here and there a tree or a stone. What a person painted stays. */
function grow({ cover, clear, woods, seed }: Sketch, spots: Spots): void {
  for (const [key, spot] of spots) {
    if (spot.road || spot.river) continue;
    const painted = cover.get(key);
    const roll = chance(seed, spot.q, spot.r, 3);
    if (painted) spot.ground = painted;
    else if (spot.near >= clear && drift(seed, spot, 5, 4) * 100 < woods) spot.ground = 'tree';
    else if (woods > 0 && roll < 0.045) spot.ground = roll < 0.02 ? 'tree' : 'rock';
  }
}

const MARK: Readonly<Record<Spot['ground'], string>> = {
  grass: '.',
  road: '#',
  tree: 't',
  rock: 'o',
  river: '~',
};

/** A row of text for each row of cells, a space where there is no land. */
function rowsOf({ columns, rows }: Sketch, spots: Spots, markOf: (spot: Spot) => string): string[] {
  const land = Array.from({ length: rows }, () => Array.from({ length: columns }, () => ' '));
  for (const spot of spots.values()) {
    const [column, row] = toOffset(spot);
    const line = land[row];
    if (line) line[column] = markOf(spot);
  }
  return land.map((line) => line.join(''));
}

/** The direction of each step, as digits. */
const wayOf = (path: readonly Hex[]): string =>
  path
    .slice(1)
    .map((cell, i) => directionTo(path[i] as Hex, cell))
    .join('');

/** Roads that start in one cell are the ways of one gate. */
function gatesOf(roads: readonly (readonly Hex[])[]): Drawn['gates'] {
  const gates: { at: readonly [number, number]; start: Hex; ways: string[] }[] = [];
  for (const road of roads) {
    const start = road[0] as Hex;
    let gate = gates.find((other) => sameHex(other.start, start));
    if (!gate) {
      gate = { at: toOffset(start), start, ways: [] };
      gates.push(gate);
    }
    gate.ways.push(wayOf(road));
  }
  return gates.map(({ at, ways }) => ({ at, ways }));
}
