// The cheapest way from one cell to another. It knows which way it faces, so it takes no sharp turn, likes to go
// straight, and can be made to cross a river or the sea in one line.
import { DIRECTIONS, type Hex, hexDistance, hexKey, sameHex } from '../rules/hex.ts';

/** The neighbour in a direction. */
export function beside({ q, r }: Hex, direction: number): Hex {
  const step = DIRECTIONS[direction] as Hex;
  return { q: q + step.q, r: r + step.r };
}
export const opposite = (direction: number): number => (direction + 3) % 6;
/** The direction from a cell to its neighbour. */
export const directionTo = (from: Hex, to: Hex): number =>
  DIRECTIONS.findIndex(({ q, r }) => from.q + q === to.q && from.r + r === to.r);
/** How far one turns from one direction to another, in sixths of a circle. */
export const turnBetween = (a: number, b: number): number => Math.min((a - b + 6) % 6, (b - a + 6) % 6);

export interface Trip {
  readonly from: Hex;
  readonly to: Hex;
  /** The direction one arrives in at `from`, and goes on in at `to`, if there is one. */
  readonly facing?: number | undefined;
  readonly leaving?: number | undefined;
  /** Where the way goes from `to`, if that is still open: it arrives so that it need not turn about. */
  readonly onward?: Hex | undefined;
  /** What a step into `cell` costs: 1 at least, or Infinity. `before` is the direction of the step before it. */
  cost(cell: Hex, direction: number, before: number | undefined): number;
}

interface Stop {
  readonly cell: Hex;
  readonly facing: number | undefined;
  readonly spent: number;
  /** What the whole way costs at least. */
  readonly hope: number;
  /** Settles a tie the same way each time. */
  readonly number: number;
  readonly before?: Stop;
}

const TURN = 0.25;
/** For each sixth of a circle that the next stretch has to turn back. */
const ABOUT = 1.5;

/** The direction that leads nearest to a cell. */
const towards = (from: Hex, to: Hex): number =>
  DIRECTIONS.reduce(
    (best, _, direction) =>
      hexDistance(beside(from, direction), to) < hexDistance(beside(from, best), to) ? direction : best,
    0,
  );

/** The cells from `from` to `to`, both in it, or `undefined` if there is no way that crosses nowhere itself. */
export function findWay({ from, to, facing, leaving, onward, cost }: Trip): Hex[] | undefined {
  const open = heap();
  const best = new Map<string, number>();
  const ahead = onward && towards(to, onward);
  let number = 0;
  open.push({ cell: from, facing, spent: 0, hope: hexDistance(from, to), number });
  for (let at = open.pop(); at; at = open.pop()) {
    if (sameHex(at.cell, to) && at.before) return cellsOf(at);
    if (at.spent > (best.get(`${hexKey(at.cell)},${at.facing}`) ?? Infinity)) continue;
    for (let direction = 0; direction < 6; direction++) {
      const turn = at.facing === undefined ? 0 : turnBetween(direction, at.facing);
      if (turn > 1) continue;
      const cell = beside(at.cell, direction);
      if (leaving !== undefined && sameHex(cell, to) && turnBetween(direction, leaving) > 1) continue;
      const about = ahead !== undefined && sameHex(cell, to) ? turnBetween(direction, ahead) * ABOUT : 0;
      const spent = at.spent + turn * TURN + about + cost(cell, direction, at.facing);
      const key = `${hexKey(cell)},${direction}`;
      if (spent >= (best.get(key) ?? Infinity)) continue;
      best.set(key, spent);
      number += 1;
      open.push({ cell, facing: direction, spent, hope: spent + hexDistance(cell, to), number, before: at });
    }
  }
  return undefined;
}

function cellsOf(end: Stop): Hex[] | undefined {
  const cells: Hex[] = [];
  for (let stop: Stop | undefined = end; stop; stop = stop.before) cells.push(stop.cell);
  // A loop could turn it about; no road or river does that.
  return new Set(cells.map(hexKey)).size === cells.length ? cells.reverse() : undefined;
}

/** Stops, the most hopeful first. */
function heap() {
  const stops: Stop[] = [];
  const before = (a: Stop, b: Stop) => a.hope < b.hope || (a.hope === b.hope && a.number < b.number);
  const swap = (i: number, j: number) => {
    const held = stops[i] as Stop;
    stops[i] = stops[j] as Stop;
    stops[j] = held;
  };
  return {
    push(stop: Stop): void {
      let at = stops.push(stop) - 1;
      while (at > 0) {
        const above = (at - 1) >> 1;
        if (!before(stop, stops[above] as Stop)) break;
        swap(at, above);
        at = above;
      }
    },
    pop(): Stop | undefined {
      const first = stops[0];
      const last = stops.pop();
      if (!first || !last || first === last) return first;
      stops[0] = last;
      for (let at = 0; ; ) {
        const [left, right] = [at * 2 + 1, at * 2 + 2];
        let least = at;
        if (left < stops.length && before(stops[left] as Stop, stops[least] as Stop)) least = left;
        if (right < stops.length && before(stops[right] as Stop, stops[least] as Stop)) least = right;
        if (least === at) return first;
        swap(at, least);
        at = least;
      }
    },
  };
}
