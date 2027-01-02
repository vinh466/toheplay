// Saves of Tap Merge one tap before something ends (packet tap-merge-modes): what the tests of its end cards and the
// pictures of them start from. Written out, since this suite reads no game's source.

/** A board on which only the bottom row merges: five equal blocks. Exponents, row by row from the bottom. */
function lastRow(exp: number, largest: number): number[] {
  const rows = [0, 1, 2, 3, 4, 5].flatMap((row) => (row % 2 === 0 ? [1, 3, 1, 3, 1] : [2, 4, 2, 4, 2]));
  return [exp, exp, exp, exp, exp, ...rows.slice(1), largest];
}

const state = (more: object) => ({
  version: 1,
  score: 9_216,
  best: 0,
  rng: 7,
  shuffles: 1,
  shufflesUsed: 0,
  over: false,
  ...more,
});
const save = (last: string, games: object) => ({ version: 1, taught: true, last, games, levels: { 'c1-2': 2 } });

/** Level 1 of chapter 1, whose block is 256: five 128s wait, at tap 18 of 20. */
export const levelNearlyDone = () =>
  save('journey', {
    journey: state({ grid: lastRow(7, 5), top: 7, moves: 18, mode: 'journey', level: 'c1-1', moveLimit: null }),
  });

/** A day's board with 2K on it, one tap before its 120 are spent. `day` is `YYYYMMDD`. */
export const dailyNearlyDone = (day: string) =>
  save('daily', {
    daily: state({ grid: lastRow(6, 11), top: 11, moves: 119, mode: 'daily', level: `daily-${day}`, moveLimit: 120 }),
  });

/** The date of the machine, as the game writes a day. */
export function today(moment = new Date()): string {
  const two = (value: number) => String(value).padStart(2, '0');
  return `${moment.getFullYear()}${two(moment.getMonth() + 1)}${two(moment.getDate())}`;
}
