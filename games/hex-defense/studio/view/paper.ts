// What the sketch says, drawn over the land: the painted cells, the edge of the drawing, the way from point to point, and
// what lies under the brush. The land below is what the tool made of it, or, while something is wrong, the last good one;
// so one always sees both what one painted and what comes of it.
import { SEA } from '../../client/scene/place.ts';
import { fromOffset, type Hex, toOffset } from '../../rules/hex.ts';
import type { Place } from '../../sketch/draw.ts';
import type { SketchData } from '../draft/document.ts';
import type { Aim, HeightOf, Point } from './aim.ts';
import type { Frame } from './framed.ts';

export interface PaperOf {
  readonly sketch: SketchData;
  readonly frame: Frame;
  /** What of the paint is shown: the land's cells, what is said of their cover, or neither. */
  readonly paint: 'land' | 'cover' | undefined;
  /** The land below is not what this sketch gives: the paint is what counts. */
  readonly isStale: boolean;
  /** The line that is being worked on, and whether lines are shown at all. */
  readonly lines: boolean;
  readonly chosen: { readonly kind: 'ways' | 'rivers'; readonly index: number } | undefined;
  /** The cells the brush would paint. */
  readonly under: readonly Hex[];
}

const CORNERS: readonly Point[] = Array.from({ length: 6 }, (_, i) => {
  const angle = (Math.PI / 3) * i;
  return { x: Math.sin(angle) * 0.94, y: Math.cos(angle) * 0.94 };
});
/** Higher land is paler. */
const LAND = ['#7fc46a', '#a6d67f', '#c9e39a', '#e4edb9', '#f3f3d6'];
const COVER: Readonly<Record<string, string>> = { '.': '#ffffff', t: '#1f7a43', o: '#6d6a85' };
const EDGE = 'rgb(255 255 255 / 70%)';
const ROAD = '#ffb340';
const RIVER = '#4aa8ff';
const BRUSH = '#ffd166';
/** Cells narrower than this have no room for a digit. */
const READABLE = 26;

export function drawPaper(
  pen: CanvasRenderingContext2D,
  aim: Aim,
  cell: number,
  of: PaperOf,
  heightOf: HeightOf,
): void {
  const { sketch, frame, paint, isStale, lines, chosen, under } = of;
  const groundOf = (hex: Hex) => Math.max(0, heightOf(hex));
  const outline = (hex: Hex) => {
    pen.beginPath();
    for (const [i, corner] of CORNERS.entries()) {
      const { x, y } = aim.pointOf(hex, groundOf(hex), corner);
      if (i === 0) pen.moveTo(x, y);
      else pen.lineTo(x, y);
    }
    pen.closePath();
  };

  // Its left and upper edge are where the drawing ends; to the right and down it grows.
  const corner = (column: number, row: number) => aim.pointOf(fromOffset(column, row), SEA, { x: 0, y: 0 });
  pen.lineWidth = 1.5;
  pen.strokeStyle = 'rgb(255 255 255 / 45%)';
  pen.setLineDash([6, 6]);
  pen.beginPath();
  for (const [i, { x, y }] of [
    corner(-1, -1),
    corner(frame.columns, -1),
    corner(frame.columns, frame.rows),
    corner(-1, frame.rows),
  ].entries()) {
    if (i === 0) pen.moveTo(x, y);
    else pen.lineTo(x, y);
  }
  pen.closePath();
  pen.stroke();
  pen.setLineDash([]);

  if (paint === 'land' || isStale) {
    pen.lineWidth = 1;
    pen.font = '600 11px Nunito, system-ui, sans-serif';
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    for (const [row, marks] of sketch.land.entries()) {
      for (let column = 0; column < marks.length; column++) {
        const mark = marks[column] as string;
        if (mark === ' ') continue;
        const hex = fromOffset(column, row);
        outline(hex);
        // While the land below is another, the paint is what counts; else it only shows where it lies.
        if (isStale) {
          pen.globalAlpha = 0.62;
          pen.fillStyle = LAND[Math.min(LAND.length - 1, Number(mark))] as string;
          pen.fill();
          pen.globalAlpha = 1;
        }
        pen.strokeStyle = EDGE;
        pen.stroke();
        if (mark === '0' || cell < READABLE) continue;
        const { x, y } = aim.pointOf(hex, groundOf(hex));
        pen.fillStyle = '#2f2654';
        pen.fillText(mark, x, y);
      }
    }
  }
  if (paint === 'cover') {
    for (const [row, marks] of (sketch.cover ?? []).entries()) {
      for (let column = 0; column < marks.length; column++) {
        const colour = COVER[marks[column] as string];
        if (!colour) continue;
        const hex = fromOffset(column, row);
        const { x, y } = aim.pointOf(hex, groundOf(hex));
        pen.beginPath();
        pen.arc(x, y, Math.max(2.5, cell / 7), 0, Math.PI * 2);
        pen.fillStyle = colour;
        pen.fill();
        pen.lineWidth = 1.5;
        pen.strokeStyle = 'rgb(47 38 84 / 55%)';
        pen.stroke();
      }
    }
  }

  // The straight way from point to point: what the maker said, beside what the tool found.
  const along = (points: readonly Place[], colour: string, isChosen: boolean) => {
    pen.beginPath();
    for (const [i, [column, row]] of points.entries()) {
      const hex = fromOffset(column, row);
      const { x, y } = aim.pointOf(hex, groundOf(hex));
      if (i === 0) pen.moveTo(x, y);
      else pen.lineTo(x, y);
    }
    pen.lineWidth = isChosen ? 3.5 : 2;
    pen.globalAlpha = isChosen ? 0.95 : 0.55;
    pen.strokeStyle = colour;
    pen.setLineDash(isChosen ? [] : [5, 5]);
    pen.stroke();
    pen.setLineDash([]);
    pen.globalAlpha = 1;
  };
  if (lines || isStale) {
    const isChosen = (kind: 'ways' | 'rivers', i: number) => chosen?.kind === kind && chosen.index === i;
    for (const [i, points] of (sketch.rivers ?? []).entries()) along(points, RIVER, isChosen('rivers', i));
    for (const [i, points] of sketch.ways.entries()) along([...points, sketch.keep], ROAD, isChosen('ways', i));
  }

  pen.lineWidth = 2;
  pen.strokeStyle = BRUSH;
  for (const hex of under) {
    const [column, row] = toOffset(hex);
    if (column < 0 || row < 0) continue;
    outline(hex);
    pen.stroke();
  }
}
