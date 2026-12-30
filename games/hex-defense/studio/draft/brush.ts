// Painting: what a brush makes of the rows of a sketch. The rows stay text, as the file has them.
import { DIRECTIONS, type Hex, hexDistance, hexKey, toOffset } from '../../rules/hex.ts';
import { MOST } from '../../sketch/sketch.ts';
import type { SketchData } from './document.ts';

/** Land at a height, or none; or what is said of the land's cover, where a space leaves it to the tool. */
export type Brush =
  | { readonly on: 'land'; readonly mark: string }
  | { readonly on: 'cover'; readonly mark: '.' | 't' | 'o' | ' ' };

/** The cells under a brush: `size` 0 is one cell, each more is a ring around it. */
export function under(middle: Hex, size: number): Hex[] {
  const cells: Hex[] = [];
  for (let q = -size; q <= size; q++) {
    for (let r = Math.max(-size, -q - size); r <= Math.min(size, size - q); r++) {
      cells.push({ q: middle.q + q, r: middle.r + r });
    }
  }
  return cells;
}

/** The cells from one to another in a line, both in it: a quick hand leaves no gap. */
export function line(from: Hex, to: Hex): Hex[] {
  const cells = [from];
  for (let at = from; hexDistance(at, to) > 0; ) {
    const [near] = DIRECTIONS.map(({ q, r }) => ({ q: at.q + q, r: at.r + r })).sort(
      (a, b) => hexDistance(a, to) - hexDistance(b, to) || offLine(from, to, a) - offLine(from, to, b),
    );
    at = near as Hex;
    cells.push(at);
  }
  return cells;
}

/** How far a cell is beside the straight line between two others. */
const offLine = (from: Hex, to: Hex, at: Hex): number =>
  Math.abs((to.q - from.q) * (at.r - from.r) - (to.r - from.r) * (at.q - from.q));

const heightAt = ({ land }: SketchData, column: number, row: number): string => land[row]?.[column] ?? ' ';

/** Whether a cell is painted land. */
export const isPainted = (sketch: SketchData, hex: Hex): boolean => {
  const [column, row] = toOffset(hex);
  return heightAt(sketch, column, row) !== ' ';
};

/** Whether the drawing has a place for a cell, or can get one: it grows to the right and down. */
export function fits(hex: Hex): boolean {
  const [column, row] = toOffset(hex);
  return column >= 0 && row >= 0 && column < MOST.columns && row < MOST.rows;
}

/** The sketch as the brush leaves it; the same one if nothing changes. */
export function paint(sketch: SketchData, cells: readonly Hex[], brush: Brush): SketchData {
  const isNew = (mark: string, hex: Hex) => {
    const [column, row] = toOffset(hex);
    const now = (brush.on === 'land' ? sketch.land : (sketch.cover ?? []))[row]?.[column] ?? ' ';
    return now !== mark;
  };
  const places = [...new Map(cells.filter(fits).map((hex) => [hexKey(hex), hex])).values()]
    // The sea has no wood.
    .filter((hex) => (brush.on === 'land' || isPainted(sketch, hex)) && isNew(brush.mark, hex))
    .map(toOffset);
  if (places.length === 0) return sketch;
  if (brush.on === 'cover') {
    const cover = sketch.cover ?? sketch.land.map((row) => ' '.repeat(row.length));
    return { ...sketch, cover: marked(cover, places, brush.mark) };
  }
  const isSea = brush.mark === ' ';
  // Beyond its edge the drawing grows, but not for more sea.
  const size = isSea ? { rows: 0, columns: 0 } : sizeFor(places);
  const land = marked(grown(sketch.land, size), places, brush.mark);
  if (!sketch.cover) return { ...sketch, land };
  const cover = grown(sketch.cover, size);
  // What was said of a cell goes with its land: at sea it would only be in the way of a bridge.
  return { ...sketch, land, cover: isSea ? marked(cover, places, ' ') : cover };
}

type Places = readonly (readonly [column: number, row: number])[];

const sizeFor = (places: Places) => ({
  columns: Math.max(...places.map(([column]) => column)) + 1,
  rows: Math.max(...places.map(([, row]) => row)) + 1,
});

/** Rows of at least this size, with sea where there was nothing. The same rows if they are large enough. */
function grown(rows: readonly string[], size: { readonly rows: number; readonly columns: number }): readonly string[] {
  const width = Math.max(size.columns, rows[0]?.length ?? 0);
  if (rows.length >= size.rows && rows[0]?.length === width) return rows;
  return Array.from({ length: Math.max(rows.length, size.rows) }, (_, row) => (rows[row] ?? '').padEnd(width));
}

function marked(rows: readonly string[], places: Places, mark: string): readonly string[] {
  const next = [...rows];
  for (const [column, row] of places) {
    const old = next[row];
    if (old !== undefined && column < old.length) next[row] = old.slice(0, column) + mark + old.slice(column + 1);
  }
  return next;
}
