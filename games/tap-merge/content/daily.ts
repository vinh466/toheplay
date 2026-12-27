// Mỗi Ngày: one board for each day, the same for everyone, and the day itself, in the player's own time (packet
// tap-merge-modes, D2). Days are counted, never in a row: a missed day takes nothing away (REQ-GAMES-010).
import { type Exponent, newDailyGame, type State } from '../rules/index.ts';

/** A day as `YYYYMMDD`. */
export type Day = string;

/** The local day of a moment. The caller gives the moment, so nothing here reads the clock. */
export const dayOf = (moment: Date): Day =>
  [
    String(moment.getFullYear()).padStart(4, '0'),
    String(moment.getMonth() + 1).padStart(2, '0'),
    String(moment.getDate()).padStart(2, '0'),
  ].join('');

export const isDay = (value: unknown): value is Day => typeof value === 'string' && /^\d{8}$/.test(value);

/** `8/11`. */
export const dayLabel = (day: Day): string => `${Number(day.slice(6, 8))}/${Number(day.slice(4, 6))}`;

/** The last `count` days up to `moment`'s, oldest first. */
export function recentDays(count: number, moment: Date): Day[] {
  return Array.from({ length: count }, (_, i) =>
    // The date's own arithmetic, so a day with a clock change still counts once.
    dayOf(new Date(moment.getFullYear(), moment.getMonth(), moment.getDate() - (count - 1 - i))),
  );
}

/** The most days stamped in one calendar month. */
export function bestMonth(days: readonly Day[]): number {
  const months = new Map<string, number>();
  for (const day of days) months.set(day.slice(0, 6), (months.get(day.slice(0, 6)) ?? 0) + 1);
  return Math.max(0, ...months.values());
}

/** The day's seed: FNV-1a of `YYYYMMDD`, as v1. */
export function dailySeed(day: Day): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < day.length; i++) hash = Math.imul(hash ^ day.charCodeAt(i), 0x01000193);
  return hash >>> 0;
}

export const dailyGame = (day: Day): State => newDailyGame(day, dailySeed(day));

/** The blocks that earn one, two and three stars: 1K, 2K, 4K. The first is easy on purpose. */
export const DAILY_STARS: readonly Exponent[] = [10, 11, 12];

export const dailyStars = (top: Exponent): number => DAILY_STARS.filter((exp) => top >= exp).length;
