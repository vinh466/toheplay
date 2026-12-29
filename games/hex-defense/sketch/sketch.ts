// A sketch: what a person paints and sets for a map, as data. draw.ts makes the cells from it. It is the `draft` of a
// level's file, and no phone loads it. The form is explained in docs/architecture/packs-and-studio.md §2.
import { fromOffset, type Hex } from '../rules/hex.ts';
import { type Reader, reader } from '../rules/read.ts';

/** What a person says of a cell; the tool leaves it so. */
export type Cover = 'grass' | 'tree' | 'rock';

export interface Sketch {
  /** Another number, other woods and other bends. */
  readonly seed: number;
  /** The painted land: each cell with its height. What is not here is sea. */
  readonly land: readonly (Hex & { readonly height: number })[];
  readonly cover: ReadonlyMap<string, Cover>;
  /** The size of the drawing. Bridges stay inside it. */
  readonly columns: number;
  readonly rows: number;
  readonly keep: Hex;
  /** From a gate, over these points, to the keep. */
  readonly ways: readonly (readonly Hex[])[];
  /** The first and the last point may lie in the sea. */
  readonly rivers: readonly (readonly Hex[])[];
  /** How much of the open land is wood, in percent. */
  readonly woods: number;
  /** How far beside a road no wood grows, in cells. */
  readonly clear: number;
  /** How much a road winds between its points, in percent. */
  readonly bends: number;
  /** Roads may cross the sea. */
  readonly bridges: boolean;
}

/**
 * What is wrong with a sketch. `field`: a value, by its path. The rest is about a cell: a road's point that is no land or
 * lies in a river; a point a river or a road cannot reach; a point that a road misses, because it has joined another;
 * two roads side by side where they neither join nor split.
 */
export type SketchFault =
  | { readonly code: 'field'; readonly path: string }
  | {
      readonly code:
        | 'point-at-sea'
        | 'point-in-river'
        | 'river-blocked'
        | 'road-blocked'
        | 'point-missed'
        | 'roads-touch';
      readonly at: Hex;
    };

const COVER: Readonly<Record<string, Cover | undefined>> = { '.': 'grass', t: 'tree', o: 'rock' };
const MOST = { rows: 120, columns: 120, ways: 24, rivers: 12, points: 60 } as const;

export function readSketch(raw: unknown): { sketch: Sketch } | { faults: readonly SketchFault[] } {
  const faults: SketchFault[] = [];
  const read = reader((path) => faults.push({ code: 'field', path }));
  const names = ['seed', 'land', 'keep', 'ways', 'woods', 'clear', 'bends', 'bridges'];
  const file = read.record(raw, '', names, ['cover', 'rivers']);

  const lines = readRows(read, file.land, 'land', /^[0-9 ]*$/);
  const columns = Math.max(1, ...lines.map((line) => line.length));
  const land = lines.flatMap((line, row) =>
    [...line].flatMap((mark, column) => (mark === ' ' ? [] : [{ ...fromOffset(column, row), height: Number(mark) }])),
  );
  if (land.length === 0 && faults.length === 0) read.wrong('land');
  const cover = new Map<string, Cover>();
  if (file.cover !== undefined) {
    readRows(read, file.cover, 'cover', /^[.to ]*$/).forEach((line, row) => {
      [...line].forEach((mark, column) => {
        const { q, r } = fromOffset(column, row);
        const said = COVER[mark];
        if (said) cover.set(`${q},${r}`, said);
      });
    });
  }
  const point = (value: unknown, path: string): Hex => {
    const [column, row] = Array.isArray(value) && value.length === 2 ? value : [undefined, undefined];
    return fromOffset(
      read.whole(column, path, 0, columns - 1),
      read.whole(row, path, 0, Math.max(0, lines.length - 1)),
    );
  };
  const lists = (value: unknown, path: string, most: number) =>
    read
      .list(value, path, most)
      .map((points, i) =>
        read.list(points, `${path}.${i}`, MOST.points).map((at, k) => point(at, `${path}.${i}.${k}`)),
      );
  const rivers = file.rivers === undefined ? [] : lists(file.rivers, 'rivers', MOST.rivers);
  rivers.forEach((points, i) => {
    if (points.length === 1) read.wrong(`rivers.${i}`);
  });
  if (typeof file.bridges !== 'boolean') read.wrong('bridges');
  const sketch: Sketch = {
    seed: read.whole(file.seed, 'seed', 0, 1_000_000),
    land,
    cover,
    columns,
    rows: lines.length,
    keep: point(file.keep, 'keep'),
    ways: lists(file.ways, 'ways', MOST.ways),
    rivers,
    woods: read.whole(file.woods, 'woods', 0, 100),
    clear: read.whole(file.clear, 'clear', 1, 9),
    bends: read.whole(file.bends, 'bends', 0, 100),
    bridges: file.bridges === true,
  };
  return faults.length > 0 ? { faults } : { sketch };
}

function readRows(read: Reader, value: unknown, path: string, form: RegExp): readonly string[] {
  return read.list(value, path, MOST.rows).map((line, row) => {
    const text = typeof line === 'string' && line.length <= MOST.columns && form.test(line) ? line : undefined;
    if (text === undefined) read.wrong(`${path}.${row}`);
    return text ?? '';
  });
}
