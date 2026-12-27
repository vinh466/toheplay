// Numbers as the player reads them. A block has room for four characters: 2048, then 4K, 16K, …, 1M.
import type { Exponent } from '../rules/index.ts';
import { blockValue } from '../rules/index.ts';

const UNITS = ['', 'K', 'M', 'B', 'T'];

/** The number on a block, from its exponent. K is 1 024 here, so every block keeps a whole number. */
export function blockLabel(exp: Exponent): string {
  if (exp < 12) return String(blockValue(exp));
  return `${blockValue(exp % 10)}${UNITS[Math.floor(exp / 10)]}`;
}
