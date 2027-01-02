// What the shelf shows of each game (look §5; ADR-0013): its pictures, from its own origin, and when it was last played.
import type { HubGame } from './hub-game.ts';
import type { SaveRecord } from './store/types.ts';

/** The letter on a tile without a picture: the title's first character, upper case. */
export function tileLetter(title: string): string {
  const first = [...title.trim()][0] ?? '';
  return first.toLocaleUpperCase('en');
}

/** A picture's URL, in the game's folder on its own origin, or `undefined` when the game has none. */
export function pictureUrl(game: Pick<HubGame, 'version'>, path: string | undefined, gameOrigin: string) {
  return path === undefined ? undefined : `${gameOrigin}/${game.version}/${path}`;
}

export interface Shelved {
  readonly game: HubGame;
  /** When its save last changed, in ms since the epoch; `undefined` when it was never played here. */
  readonly playedAt: number | undefined;
}

/** The last game played first; of those never played, one with a poster first, then the build's order. */
export function shelve(games: readonly HubGame[], records: readonly Pick<SaveRecord, 'gameId' | 'updatedAt'>[]) {
  const played = new Map(records.map((record) => [record.gameId, record.updatedAt]));
  return games
    .map((game): Shelved => ({ game, playedAt: played.get(game.id) }))
    .sort((a, b) => (b.playedAt ?? 0) - (a.playedAt ?? 0) || Number(!!b.game.poster) - Number(!!a.game.poster));
}

const DAY_MS = 86_400_000;

/** "Played today", "Played yesterday", then the number of days, by the device's calendar. */
export function playedLine(playedAt: number, now: number): string {
  const midnight = (time: number) => new Date(time).setHours(0, 0, 0, 0);
  // Rounded: a day with a clock change is not 24 hours long.
  const days = Math.max(0, Math.round((midnight(now) - midnight(playedAt)) / DAY_MS));
  if (days === 0) return 'Played today';
  if (days === 1) return 'Played yesterday';
  return `Played ${days} days ago`;
}
