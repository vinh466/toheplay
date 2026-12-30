// The land as the scene of the Studio gets it: with the corners of the drawing among its cells. The scene takes from
// `cells` how far a view may go, and builds the land from `byKey`; so corners that are only in the first widen the view to
// the whole drawing and are not drawn. Then the view stays where it is while the land under it gets another edge, and one
// can look at the sea where there is no land yet. test/studio-view.test.ts holds the scene to this.
import { fromOffset } from '../../rules/hex.ts';
import type { Cell, GameMap } from '../../rules/map.ts';
import type { Place } from '../../sketch/draw.ts';

export interface Frame {
  readonly columns: number;
  readonly rows: number;
}

/** So much sea is seen around the drawing, in cells: beyond its right and lower edge one can paint, and it grows. */
const MARGIN = 3;

/** The land in its frame. Without a land that can be drawn there is the sea, and the keep where it is set. */
export function framed(map: GameMap | undefined, { columns, rows }: Frame, keep: Place): GameMap {
  const land: GameMap = map ?? { cells: [], byKey: new Map(), gates: [], roads: [], keep: fromOffset(...keep) };
  const corners = [-MARGIN, rows - 1 + MARGIN].flatMap((row) =>
    [-MARGIN, columns - 1 + MARGIN].map((column) => fromOffset(column, row)),
  );
  const beyond = corners.map((hex): Cell => ({ ...hex, ground: 'rock', height: 0, river: 0, bridge: false }));
  return { ...land, cells: [...land.cells, ...beyond] };
}
