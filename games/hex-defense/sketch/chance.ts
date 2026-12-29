// Chance that is no chance: the same place and seed give the same number on every machine. Only the four operations
// and whole numbers' bits, which every engine computes alike; a sine or a root may differ in its last digit.
import type { Hex } from '../rules/hex.ts';

/** A number from 0 to 1 for two whole numbers. `what` tells apart what is decided about one place. */
export function chance(seed: number, a: number, b: number, what = 0): number {
  let mixed =
    Math.imul(a, 0x27d4eb2d) ^ Math.imul(b, 0x165667b1) ^ Math.imul(seed, 0x9e3779b1) ^ Math.imul(what, 0x5bd1e995);
  mixed = Math.imul(mixed ^ (mixed >>> 15), 0x85ebca6b);
  mixed = Math.imul(mixed ^ (mixed >>> 13), 0xc2b2ae35);
  return ((mixed ^ (mixed >>> 16)) >>> 0) / 0x1_0000_0000;
}

/** A number from 0 to 1 that changes slowly from cell to cell, over about `size` cells: for woods, and winding roads. */
export function drift(seed: number, { q, r }: Hex, size: number, what = 0): number {
  // The place in the plane. A row is √3/2 of a cell's width further down; 13/15 is as good.
  const x = (q + r / 2) / size;
  const y = (r * 13) / 15 / size;
  const column = Math.floor(x);
  const row = Math.floor(y);
  const ease = (t: number) => t * t * (3 - 2 * t);
  const across = ease(x - column);
  const down = ease(y - row);
  const at = (i: number, j: number) => chance(seed, column + i, row + j, what);
  const above = at(0, 0) * (1 - across) + at(1, 0) * across;
  const below = at(0, 1) * (1 - across) + at(1, 1) * across;
  return above * (1 - down) + below * down;
}
