// The words of the title, which is in the first file: the first thing a player who comes back sees.
import type { Locale } from '@toheplay/game-sdk';
import type { GradeId } from '../../content/grades.ts';

const vi = {
  /** The name of the game, a row of tiles for each word. It is the same in every language (owner, 2027-01-01). */
  rows: ['HEX', 'DEFENSE'],
  name: 'Hex Defense',
  on: 'Chơi tiếp',
  play: 'Chơi',
  again: 'Chơi lại',
  at: (land: string, wave: number, waves: number) => `${land} · đợt ${wave}/${waves}`,
  islands: 'Các đảo',
  grades: { easy: 'Dễ', middle: 'Vừa', hard: 'Khó' } satisfies Record<GradeId, string>,
  missing: 'Chưa tải được các đảo. Có mạng thì thử lại nhé.',
};
export type TitleWords = typeof vi;

const en: TitleWords = {
  rows: ['HEX', 'DEFENSE'],
  name: 'Hex Defense',
  on: 'Go on',
  play: 'Play',
  again: 'Play again',
  at: (land, wave, waves) => `${land} · wave ${wave}/${waves}`,
  islands: 'Islands',
  grades: { easy: 'Easy', middle: 'Medium', hard: 'Hard' },
  missing: 'The islands did not load. Try again when you are online.',
};

export const TITLE_WORDS: Readonly<Record<Locale, TitleWords>> = { vi, en };
