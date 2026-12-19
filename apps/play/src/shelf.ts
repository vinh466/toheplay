// What a card on the shelf shows (look §5; ADR-0013): the game's cover from its own origin, or a colour band.
import type { HubGame } from './hub-game.ts';

/** The four band tints, in the look's order: `--tohe-band-<name>` in packages/ui/tokens.css. */
export const BANDS = ['clay', 'turmeric', 'leaf', 'indigo'] as const;
export type Band = (typeof BANDS)[number];

/** The band of a game: the sum of the UTF-16 code units of its id, modulo 4. */
export function bandFor(id: string): Band {
  let sum = 0;
  for (let i = 0; i < id.length; i++) sum += id.charCodeAt(i);
  return BANDS[sum % BANDS.length] as Band;
}

/** The letter on the band: the title's first character, upper case. */
export function bandLetter(title: string): string {
  const first = [...title.trim()][0] ?? '';
  return first.toLocaleUpperCase('vi');
}

/** The cover's URL, in the game's folder on its own origin, or `undefined` when the game has none. */
export function coverUrl(game: Pick<HubGame, 'version' | 'cover'>, gameOrigin: string): string | undefined {
  return game.cover === undefined ? undefined : `${gameOrigin}/${game.version}/${game.cover}`;
}
