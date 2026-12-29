// How strong a level's enemies must be for a player to win as often as wished: found, not guessed. The more health they
// have the fewer games are won, so halving the range finds it.
import type { Level } from '../rules/level.ts';

/** The same level with its enemies made stronger or weaker. */
export const withStrength = (level: Level, strength: number): Level => ({ ...level, strength });

/** The part of the games that are won at a strength, from 0 to 1. */
export type Rate = (strength: number) => Promise<number>;

const LEAST = 5;
const MOST = 1000;

/**
 * The largest strength at which at least `wish` of the games are won, to a part of itself. `rate` must play the same
 * games each time it is asked, or luck decides which half is kept.
 */
export async function findStrength(rate: Rate, wish: number, within = 0.01): Promise<number> {
  let low = LEAST;
  let high = MOST;
  while (high - low > Math.max(1, Math.floor(low * within))) {
    // By halves of the ratio, not of the difference: from 10 to 20 is as far as from 100 to 200.
    const middle = Math.min(high - 1, Math.max(low + 1, between(low, high)));
    if ((await rate(middle)) >= wish) low = middle;
    else high = middle;
  }
  return low;
}

/** A whole number about as many times larger than one as it is smaller than the other. */
function between(low: number, high: number): number {
  let guess = (low + high) / 2;
  for (let i = 0; i < 12; i++) guess = (guess + (low * high) / guess) / 2;
  return Math.round(guess);
}
