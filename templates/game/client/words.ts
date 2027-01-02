// Every word of the game, in both languages. English is the one players see first; a missing one is a type error.
import type { Shell } from '@toheplay/game-ui/shell';

type Locale = Shell['locale'];

/** How it is played, in the menu: one to three short lines. */
export const HOW: Readonly<Record<Locale, readonly string[]>> = {
  vi: ['Chạm một đèn: nó và các đèn sát bên đổi sáng, tối.', 'Mọi đèn đều sáng là xong bàn.'],
  en: ['Touch a lamp: it and those beside it change.', 'Light every lamp to finish the board.'],
};

interface Words {
  place(round: number): string;
  lamp(row: number, column: number): string;
  left(dark: number): string;
  readonly won: string;
  wonIn(touches: number): string;
  readonly next: string;
}

export const WORDS: Readonly<Record<Locale, Words>> = {
  vi: {
    place: (round) => `Bàn ${round}`,
    lamp: (row, column) => `Đèn hàng ${row}, cột ${column}`,
    left: (dark) => `Còn ${dark} đèn tối.`,
    won: 'Sáng hết rồi!',
    wonIn: (touches) => `Xong sau ${touches} lần chạm.`,
    next: 'Bàn tiếp theo',
  },
  en: {
    place: (round) => `Board ${round}`,
    lamp: (row, column) => `Lamp, row ${row}, column ${column}`,
    left: (dark) => `${dark} still dark.`,
    won: 'All lit!',
    wonIn: (touches) => `Done in ${touches} touches.`,
    next: 'Next board',
  },
};
