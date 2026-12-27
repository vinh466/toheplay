// Where the board stands on the canvas, in CSS pixels. Blocks are placed in board units (a column, a row, fractions
// while they move), so a resize is only a new layout.
import type { Grid, Point } from '@toheplay/game-ui/canvas';
import { type Cell, COLS, ROWS } from '../rules/index.ts';

export interface Layout {
  readonly width: number;
  readonly height: number;
  /** One cell's side, the gap between two blocks included. */
  readonly cell: number;
  readonly gap: number;
  /** The top-left corner of the cells. */
  readonly x: number;
  readonly y: number;
}

/** The board's own edge around the cells. */
export const MARGIN = 8;
/** The least space kept around the cells on each side. */
const SPACE = 12;

export function layoutBoard(width: number, height: number): Layout {
  const cell = Math.max(8, Math.floor(Math.min((width - SPACE * 2) / COLS, (height - SPACE * 2) / ROWS)));
  return {
    width,
    height,
    cell,
    gap: Math.max(4, Math.round(cell * 0.08)),
    x: Math.round((width - cell * COLS) / 2),
    // A little under the middle: thumbs are at the bottom, and new blocks come from above.
    y: Math.round(SPACE + Math.max(0, height - SPACE * 2 - cell * ROWS) * 0.6),
  };
}

/** The kit's grid for finding the cell under a finger: whole cells, so a gap still counts as the nearest block. */
export const gridOf = ({ x, y, cell }: Layout): Grid => ({ x, y, cell, columns: COLS, rows: ROWS });

/** The middle of a place on the board. Row 0 is the bottom row; a row above the board is where new blocks wait. */
export const centerOf = ({ x, y, cell }: Layout, { col, row }: Cell): Point => ({
  x: x + (col + 0.5) * cell,
  y: y + (ROWS - 1 - row + 0.5) * cell,
});
