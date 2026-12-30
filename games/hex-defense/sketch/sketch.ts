// A sketch: what a person paints and sets for a map, as data. draw.ts makes the cells from it. It is the `draft` of a
// level's file, and no phone loads it. The form is explained in docs/architecture/packs-and-studio.md §2.
import { fromOffset, type Hex, hexKey, sameHex } from '../rules/hex.ts';
import { type Reader, reader } from '../rules/read.ts';

/** What a person says of a cell; the tool leaves it so, and no road or river crosses it but at a point set there. */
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
 * What is wrong with a sketch. `field`: a value, by its path. The rest is about a cell, most often a point:
 * - `point-at-sea`, `point-in-river`: no road can have its point there; in a river none may start, end, join or split;
 * - `river-blocked`, `road-blocked`: there is no way to it from the point before, `from`;
 * - `point-missed`: the road has joined another before it, and that one does not pass it, or not in this order;
 * - `road-loops`: with the road it joins, it would pass this cell twice;
 * - `road-too-steep`: two roads split or meet there at heights that no slope joins;
 * - `way-twice`: two ways of this gate are the same;
 * - `roads-touch`: two roads side by side where they neither join nor split.
 */
export type SketchFault =
  | { readonly code: 'field'; readonly path: string }
  | { readonly code: 'river-blocked' | 'road-blocked'; readonly at: Hex; readonly from: Hex }
  | {
      readonly code:
        | 'point-at-sea'
        | 'point-in-river'
        | 'point-missed'
        | 'road-loops'
        | 'road-too-steep'
        | 'way-twice'
        | 'roads-touch';
      readonly at: Hex;
    };

const COVER: Readonly<Record<string, Cover | undefined>> = { '.': 'grass', t: 'tree', o: 'rock' };
/** So a drawing never takes long. The land is that of the largest map there will be, for three players. */
export const MOST = { rows: 120, columns: 120, land: 1150, ways: 12, waysOfGate: 4, rivers: 6, points: 40 } as const;

export function readSketch(raw: unknown): { sketch: Sketch } | { faults: readonly SketchFault[] } {
  const faults: SketchFault[] = [];
  const read = reader((path) => faults.push({ code: 'field', path }));
  const names = ['seed', 'land', 'keep', 'ways', 'woods', 'clear', 'bends', 'bridges'];
  const file = read.record(raw, '', names, ['cover', 'rivers', 'wish', 'tried']);

  const lines = readRows(read, file.land, 'land', /^[0-9 ]*$/);
  const columns = Math.max(1, ...lines.map((line) => line.length));
  const land = lines.flatMap((line, row) =>
    [...line].flatMap((mark, column) => (mark === ' ' ? [] : [{ ...fromOffset(column, row), height: Number(mark) }])),
  );
  if (land.length > MOST.land || (land.length === 0 && faults.length === 0)) read.wrong('land');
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
  /** The same point twice, one after the other or not, is a slip: no road and no river comes back. */
  const once = (points: readonly Hex[], path: string) =>
    points.forEach((at, i) => {
      if (points.findIndex((other) => sameHex(other, at)) < i) read.wrong(`${path}.${i}`);
    });
  const keep = point(file.keep, 'keep');
  const ways = lists(file.ways, 'ways', MOST.ways);
  const rivers = file.rivers === undefined ? [] : lists(file.rivers, 'rivers', MOST.rivers);
  rivers.forEach((points, i) => {
    if (points.length === 1) read.wrong(`rivers.${i}`);
  });
  // Only where the points themselves could be read.
  if (faults.length === 0) {
    rivers.forEach((points, i) => {
      once(points, `rivers.${i}`);
    });
    const ofGate = new Map<string, number>();
    ways.forEach((points, i) => {
      once(points, `ways.${i}`);
      const last = points.findIndex((at) => sameHex(at, keep));
      if (last >= 0) read.wrong(`ways.${i}.${last}`);
      const gate = hexKey(points[0] as Hex);
      ofGate.set(gate, (ofGate.get(gate) ?? 0) + 1);
      if ((ofGate.get(gate) as number) > MOST.waysOfGate) read.wrong(`ways.${i}`);
    });
  }
  if (typeof file.bridges !== 'boolean') read.wrong('bridges');
  // For who balances the level (test/bench.ts); nothing is drawn from it. Nor from `tried`, which is the Studio's own
  // and read by it alone (studio/draft/finished.ts).
  if (file.wish !== undefined) read.whole(file.wish, 'wish', 1, 100);
  const sketch: Sketch = {
    seed: read.whole(file.seed, 'seed', 0, 1_000_000),
    land,
    cover,
    columns,
    rows: lines.length,
    keep,
    ways,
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
