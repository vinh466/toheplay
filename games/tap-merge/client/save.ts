// What the game keeps in its one save (Game Contract §8; packets tap-merge, T6, and tap-merge-modes, D3): the player's
// colours, the game under way in each way of playing, and what they have done so far. A format of its own: v1's saves
// are not read. What a move changes in it is progress.ts's.
import { type Day, isDay } from '../content/daily.ts';
import { LEVEL_BY_ID } from '../content/levels.ts';
import { BADGES, CARDS } from '../content/notebook.ts';
import { type Mode, restore, type State } from '../rules/index.ts';
import { DEFAULT_PALETTE, isPalette, type PaletteId } from './palette.ts';

export const MODES: readonly Mode[] = ['classic', 'journey', 'daily'];

export type Save = {
  readonly version: 1;
  readonly palette: PaletteId;
  /** The player has made the first moves: the hints on the board are over. */
  readonly taught: boolean;
  /** The way of playing the player was in last: the game opens there. */
  readonly last: Mode;
  /** The game under way in each, so trying one never costs another. */
  readonly games: Readonly<Record<Mode, State | null>>;
  /** The best score of Vô Tận. */
  readonly best: number;
  /** Stars, 1 to 3, of each finished level, and of each stamped day. */
  readonly levels: Readonly<Record<string, number>>;
  readonly days: Readonly<Record<Day, number>>;
  /** The cards of Sổ Tay Khối, by exponent: the day the block was first on the board, and how often it was made. */
  readonly cards: Readonly<Record<string, [first: Day, made: number]>>;
  readonly badges: string[];
  readonly classicGames: number;
  readonly biggestGather: number;
  readonly noShuffleLevels: number;
};

export const EMPTY_SAVE: Save = {
  version: 1,
  palette: DEFAULT_PALETTE,
  taught: false,
  last: 'classic',
  games: { classic: null, journey: null, daily: null },
  best: 0,
  levels: {},
  days: {},
  cards: {},
  badges: [],
  classicGames: 0,
  biggestGather: 0,
  noShuffleLevels: 0,
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const entries = (value: unknown) => (isRecord(value) ? Object.entries(value) : []);
const count = (value: unknown): number =>
  Number.isSafeInteger(value) && (value as number) >= 0 ? (value as number) : 0;
const isStars = (value: unknown): value is number => value === 1 || value === 2 || value === 3;
const isMode = (value: unknown): value is Mode => MODES.includes(value as Mode);

/** Reads what the hub kept. Each part stands alone: a broken game never costs the player a star or the best score. */
export function readSave(raw: unknown): Save {
  if (!isRecord(raw) || raw.version !== 1) return EMPTY_SAVE;
  const games = isRecord(raw.games) ? raw.games : {};
  const game = (mode: Mode): State | null => {
    const state = restore(games[mode]);
    if (state?.mode !== mode) return null;
    // A level this version does not have could never be finished.
    return mode === 'journey' && !LEVEL_BY_ID.has(state.level ?? '') ? null : state;
  };
  const known = CARDS.map((card) => String(card.exp));
  const cards = entries(raw.cards).flatMap(([exp, card]) =>
    known.includes(exp) && Array.isArray(card) && isDay(card[0])
      ? [[exp, [card[0], count(card[1])] as [Day, number]]]
      : [],
  );
  const badges = Array.isArray(raw.badges) ? raw.badges : [];
  return {
    version: 1,
    palette: isPalette(raw.palette) ? raw.palette : DEFAULT_PALETTE,
    taught: raw.taught === true,
    last: isMode(raw.last) ? raw.last : 'classic',
    games: { classic: game('classic'), journey: game('journey'), daily: game('daily') },
    best: count(raw.best),
    levels: Object.fromEntries(
      entries(raw.levels).filter((entry): entry is [string, number] => LEVEL_BY_ID.has(entry[0]) && isStars(entry[1])),
    ),
    days: Object.fromEntries(
      entries(raw.days).filter((entry): entry is [Day, number] => isDay(entry[0]) && isStars(entry[1])),
    ),
    cards: Object.fromEntries(cards),
    badges: BADGES.map((badge) => badge.id).filter((id) => badges.includes(id)),
    classicGames: count(raw.classicGames),
    biggestGather: count(raw.biggestGather),
    noShuffleLevels: count(raw.noShuffleLevels),
  };
}
