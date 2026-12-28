import { cellAt } from '@toheplay/game-ui/canvas';
import { describe, expect, it } from 'vitest';
import { blockLabel } from '../client/format.ts';
import { centerOf, gridOf, layoutBoard } from '../client/layout.ts';
import { COLS, ROWS } from '../rules/index.ts';

const SIZES = [
  [360, 480],
  [412, 639],
  [320, 400],
  [640, 700],
  [844, 260],
] as const;

describe('layoutBoard', () => {
  it.each(SIZES)('keeps the whole board on a canvas of %d x %d, in the middle', (width, height) => {
    const layout = layoutBoard(width, height);
    expect(layout.x).toBeGreaterThanOrEqual(12);
    expect(layout.y).toBeGreaterThanOrEqual(12);
    expect(layout.x + layout.cell * COLS).toBeLessThanOrEqual(width - 12);
    expect(layout.y + layout.cell * ROWS).toBeLessThanOrEqual(height - 12);
    expect(Math.abs(layout.x * 2 + layout.cell * COLS - width)).toBeLessThanOrEqual(1);
  });

  it('gives a finger at least 44 px a block on the narrowest phone (look §7)', () => {
    expect(layoutBoard(360, 480).cell).toBeGreaterThanOrEqual(44);
  });

  it.each(SIZES)('finds every block under its own middle (%d x %d)', (width, height) => {
    const layout = layoutBoard(width, height);
    for (let col = 0; col < COLS; col++) {
      for (let row = 0; row < ROWS; row++) {
        const at = cellAt(gridOf(layout), centerOf(layout, { col, row }));
        expect(at && { col: at.column, row: ROWS - 1 - at.row }).toEqual({ col, row });
      }
    }
  });

  it('does not break on a canvas with no size yet', () => {
    expect(layoutBoard(0, 0).cell).toBeGreaterThan(0);
  });
});

describe('blockLabel', () => {
  it.each([
    [1, '2'],
    [10, '1024'],
    [11, '2048'],
    [12, '4K'],
    [19, '512K'],
    [20, '1M'],
    [30, '1B'],
    [39, '512B'],
  ])('writes 2^%d as %s', (exp, label) => {
    expect(blockLabel(exp)).toBe(label);
  });

  it('never needs more than four characters', () => {
    for (let exp = 1; exp < 50; exp++) expect(blockLabel(exp).length).toBeLessThanOrEqual(4);
  });
});
