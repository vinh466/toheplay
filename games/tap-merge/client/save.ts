// What the game keeps in its one save (Game Contract §8; packet tap-merge, T6): the player's colours, the best score,
// and the game under way. A format of its own: v1's saves are not read. `games` has a place per way of playing, so
// tap-merge-modes adds the others without a new version.
import { restore, type State } from '../rules/index.ts';
import { DEFAULT_PALETTE, isPalette, type PaletteId } from './palette.ts';

export type Save = {
  readonly version: 1;
  readonly palette: PaletteId;
  /** The player has made the first moves: the hints on the board are over. */
  readonly taught: boolean;
  /** The best score of Vô Tận. */
  readonly best: number;
  readonly games: { readonly classic: State | null };
};

export const EMPTY_SAVE: Save = {
  version: 1,
  palette: DEFAULT_PALETTE,
  taught: false,
  best: 0,
  games: { classic: null },
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Reads what the hub kept. Each part stands alone: a broken game never costs the player the best score. */
export function readSave(raw: unknown): Save {
  if (!isRecord(raw) || raw.version !== 1) return EMPTY_SAVE;
  const games = isRecord(raw.games) ? raw.games : {};
  const classic = restore(games.classic);
  return {
    version: 1,
    palette: isPalette(raw.palette) ? raw.palette : DEFAULT_PALETTE,
    taught: raw.taught === true,
    best: Number.isSafeInteger(raw.best) && (raw.best as number) >= 0 ? (raw.best as number) : 0,
    games: { classic: classic?.mode === 'classic' ? classic : null },
  };
}
