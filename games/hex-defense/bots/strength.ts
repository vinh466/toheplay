// How strong a level's enemies must be for a player to win as often as wished: found, not guessed. The more health they
// have the fewer games are won, so halving the range finds it.
import { HEALTH } from '../content/grades.ts';
import type { Level } from '../rules/level.ts';
import type { Outcome } from './player.ts';

/** The same level with its enemies made stronger or weaker; those of the first `spared` waves stay as they are. */
export const withStrength = (level: Level, strength: number, spared = 0): Level => ({
  ...level,
  strength,
  waves: level.waves.map((wave, i) =>
    i < spared ? { ...wave, health: Math.max(1, Math.round((wave.health * level.strength) / strength)) } : wave,
  ),
});

/** The part of the games that are won at a strength, from 0 to 1. */
export type Rate = (strength: number) => Promise<number>;

/** The part of these games that was won. */
export const wonOf = (played: readonly Outcome[]): number => played.filter(({ won }) => won).length / played.length;

const LEAST = 5;
const MOST = 1000;

/**
 * The largest strength at which at least `wish` of the games are won, to a part of itself. `rate` must play the same
 * games each time it is asked, or luck decides which half is kept. `least` and `most`: where to look for it.
 */
export async function findStrength(
  rate: Rate,
  wish: number,
  within = 0.01,
  least = LEAST,
  most = MOST,
): Promise<number> {
  let low = least;
  let high = most;
  while (high - low > Math.max(1, Math.floor(low * within))) {
    // By halves of the ratio, not of the difference: from 10 to 20 is as far as from 100 to 200.
    const middle = Math.min(high - 1, Math.max(low + 1, between(low, high)));
    if ((await rate(middle)) >= wish) low = middle;
    else high = middle;
  }
  return low;
}

/** How many games tell the search which half to keep, and how near it comes to the strength. */
const GAMES = 50;
const WITHIN = 0.02;

/**
 * The strength at which the ordinary player wins `wish` of 100 games. The lab and the Studio both ask here, so they find
 * the same number for a level.
 */
export const strengthFor = (
  play: (strength: number, games: number) => Promise<readonly Outcome[]>,
  wish: number,
): Promise<number> => findStrength(async (strength) => wonOf(await play(strength, GAMES)), wish / 100, WITHIN);

/**
 * About the same, for a look: with fewer games, and between half of `near` and twice that, where it is when the waves
 * changed a little. At an end of this it is not found: then look again from there.
 */
export const roughStrengthFor = (
  play: (strength: number, games: number) => Promise<readonly Outcome[]>,
  wish: number,
  near: number,
): Promise<number> =>
  findStrength(async (strength) => wonOf(await play(strength, 20)), wish / 100, 0.08, near / 2, near * 2);

/** How often the weak player must win at "Dễ", and the ordinary one at "Khó" at least and at most; parts of a whole. */
export const EASY_WINS = 0.85;
export const HARD_WINS = { least: 0.1, most: 0.25 } as const;
/** Where the search stops looking: below a quarter a level is no game any more, above three times it is another one. */
export const EASIEST = 25;
const HARDEST = 300;

/**
 * How strong "Dễ" and "Khó" are on a level, in percent of its strength: as everywhere (content/grades.ts) where that does
 * what it shall, and otherwise what does. `weak` and `ordinary` play at a percent, the same games each time.
 */
export async function gradesFor(weak: Rate, ordinary: Rate): Promise<Readonly<Record<keyof typeof HEALTH, number>>> {
  const findEasy = async () =>
    (await weak(HEALTH.easy)) >= EASY_WINS ? HEALTH.easy : findStrength(weak, EASY_WINS, 0, EASIEST, HEALTH.easy);
  const [easy, hard] = await Promise.all([findEasy(), hardFor(ordinary)]);
  return { easy, hard };
}

/** "Khó" alone; for a look, `within` a part of itself. */
export async function hardFor(ordinary: Rate, within = 0): Promise<number> {
  const { least, most } = HARD_WINS;
  const wins = await ordinary(HEALTH.hard);
  // Otherwise as strong as the middle of the two still allows: nearer to an end, luck alone would leave them.
  return wins >= least && wins <= most ? HEALTH.hard : findStrength(ordinary, (least + most) / 2, within, 100, HARDEST);
}

/** A whole number about as many times larger than one as it is smaller than the other. */
function between(low: number, high: number): number {
  let guess = (low + high) / 2;
  for (let i = 0; i < 12; i++) guess = (guess + (low * high) / guess) / 2;
  return Math.round(guess);
}
