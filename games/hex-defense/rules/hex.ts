// Hexagons in axial coordinates (q, r), pointy side up. The rules measure in fixed point: 1024 is the way from one
// cell's centre to the next. In these axes the squared distance is q² + qr + r², a whole number, so no square root and
// no rounding ever enters the rules: every engine computes the same game (Game Contract §9).
// Prior art: https://www.redblobgames.com/grids/hexagons/

/** One cell's width in the rules' fixed point. */
export const UNIT = 1024;

export interface Hex {
  readonly q: number;
  readonly r: number;
}

/** The six neighbours, clockwise from the east. */
export const DIRECTIONS: readonly Hex[] = [
  { q: 1, r: 0 },
  { q: 0, r: 1 },
  { q: -1, r: 1 },
  { q: -1, r: 0 },
  { q: 0, r: -1 },
  { q: 1, r: -1 },
];

/** The direction from a cell to its neighbour; -1 if it is none. */
export const directionTo = (from: Hex, to: Hex): number =>
  DIRECTIONS.findIndex(({ q, r }) => from.q + q === to.q && from.r + r === to.r);

export const hexKey = (hex: Hex): string => `${hex.q},${hex.r}`;
export const sameHex = (a: Hex, b: Hex): boolean => a.q === b.q && a.r === b.r;

/** The squared length of a step in fixed point, exact while each side stays under 2²⁵. */
export const lengthSquared = (q: number, r: number): number => q * q + q * r + r * r;

/** Whether two places are no farther from each other than `reach`. */
export const isNear = (a: Hex, b: Hex, reach: number): boolean => lengthSquared(a.q - b.q, a.r - b.r) <= reach * reach;

/**
 * Whether a place lies in the way of what runs from one place through another and on, `long` in all and `wide` to each
 * side. Exact while all of it is within a few cells: twice the product of two ways, and an area that is √3/2 of `aside`.
 */
export function isInTheWay(place: Hex, from: Hex, through: Hex, long: number, wide: number): boolean {
  const [aq, ar, bq, br] = [through.q - from.q, through.r - from.r, place.q - from.q, place.r - from.r];
  const ahead = 2 * (aq * bq + ar * br) + aq * br + ar * bq;
  const aside = aq * br - ar * bq;
  return (
    ahead > 0 && lengthSquared(bq, br) <= long * long && 3 * aside * aside <= 4 * wide * wide * lengthSquared(aq, ar)
  );
}

/** How many cells lie between two cells. */
export function hexDistance(a: Hex, b: Hex): number {
  const q = a.q - b.q;
  const r = a.r - b.r;
  return (Math.abs(q) + Math.abs(r) + Math.abs(q + r)) / 2;
}

/** The cell at a column and a row of a map whose odd rows sit half a cell to the right. */
export const fromOffset = (column: number, row: number): Hex => ({ q: column - (row - (row & 1)) / 2, r: row });

/** The column and the row of a cell on such a map. */
export const toOffset = (hex: Hex): readonly [column: number, row: number] => [
  hex.q + (hex.r - (hex.r & 1)) / 2,
  hex.r,
];

/** The cell under a point given in cells; for the view, never for the rules. */
export function roundHex(q: number, r: number): Hex {
  const s = -q - r;
  let rq = Math.round(q);
  let rr = Math.round(r);
  const rs = Math.round(s);
  const dq = Math.abs(rq - q);
  const dr = Math.abs(rr - r);
  const ds = Math.abs(rs - s);
  if (dq > dr && dq > ds) rq = -rr - rs;
  else if (dr > ds) rr = -rq - rs;
  // `+ 0` turns −0 into 0, so a cell compares equal to itself.
  return { q: rq + 0, r: rr + 0 };
}
