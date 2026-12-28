// What the board is made of: the empty board, as shapes, and a block with its number, a picture drawn once and kept by
// the kit's texture cache. v1's drawing (its src/view.ts), in CSS pixels.
import { roundedRect } from '@toheplay/game-ui/canvas';
import { COLS, ROWS } from '../rules/index.ts';
import { type Layout, MARGIN } from './layout.ts';
import type { BlockStyle } from './palette.ts';

export const FONT = '"Be Vietnam Pro", system-ui, sans-serif';

export interface Picture {
  readonly width: number;
  readonly height: number;
  /** Where the middle of the block's cell is, inside the picture. */
  readonly originX: number;
  readonly originY: number;
  paint(ctx: CanvasRenderingContext2D): void;
}

type Box = readonly [x: number, y: number, width: number, height: number, radius: number];

function fillBox(ctx: CanvasRenderingContext2D, color: string, box: Box): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  roundedRect(ctx, ...box);
  ctx.fill();
}

/** The board behind the blocks: its panel and its empty cells, as shapes to fill. A picture of it would keep some 6 MB,
 *  and iOS caps what all canvases hold together. */
export function boardShapes({ x, y, cell, gap }: Layout): { readonly panel: Path2D; readonly cells: Path2D } {
  const panel = new Path2D();
  roundedRect(panel, x - MARGIN, y - MARGIN, cell * COLS + MARGIN * 2, cell * ROWS + MARGIN * 2, 18);
  const cells = new Path2D();
  const side = cell - gap;
  for (let col = 0; col < COLS; col++) {
    for (let row = 0; row < ROWS; row++)
      roundedRect(cells, x + col * cell + gap / 2, y + row * cell + gap / 2, side, side, cell * 0.16);
  }
  return { panel, cells };
}

export function blockPicture({ cell, gap }: Layout, label: string, style: BlockStyle): Picture {
  const side = cell - gap;
  const radius = side * 0.2;
  const ring = style.outline;
  const line = ring === undefined ? 0 : Math.max(2, side * 0.07);
  const pad = Math.ceil(line / 2) + 1;
  return {
    width: side + pad * 2,
    height: side * 1.06 + pad * 2,
    originX: pad + side / 2,
    originY: pad + side / 2,
    paint(ctx) {
      fillBox(ctx, style.edge, [pad, pad + side * 0.06, side, side, radius]);
      fillBox(ctx, style.fill, [pad, pad, side, side * 0.94, radius]);
      if (ring !== undefined) {
        ctx.lineWidth = line;
        ctx.strokeStyle = ring;
        ctx.beginPath();
        roundedRect(ctx, pad, pad, side, side, radius);
        ctx.stroke();
      }
      fillBox(ctx, 'rgb(255 255 255 / 0.22)', [
        pad + side * 0.1,
        pad + side * 0.07,
        side * 0.8,
        side * 0.18,
        radius * 0.6,
      ]);
      if (ring !== undefined) sparkle(ctx, pad + side * 0.83, pad + side * 0.17, side * 0.1, ring);
      const size = Math.round(side * (label.length <= 2 ? 0.46 : label.length === 3 ? 0.38 : 0.31));
      ctx.font = `700 ${size}px ${FONT}`;
      ctx.fillStyle = style.text;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      // The digits' own box is centred, not the font's, on the top face, which ends a little above the edge.
      const box = ctx.measureText(label);
      const middle = pad + side * 0.47;
      ctx.fillText(label, pad + side / 2, middle + (box.actualBoundingBoxAscent - box.actualBoundingBoxDescent) / 2);
    },
  };
}

/** A four-pointed star, for the ringed blocks from 64K on. */
function sparkle(ctx: CanvasRenderingContext2D, x: number, y: number, arm: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y - arm);
  ctx.quadraticCurveTo(x, y, x + arm, y);
  ctx.quadraticCurveTo(x, y, x, y + arm);
  ctx.quadraticCurveTo(x, y, x - arm, y);
  ctx.quadraticCurveTo(x, y, x, y - arm);
  ctx.fill();
}
