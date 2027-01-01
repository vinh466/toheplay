// The words for the rules of a game that its map leaves to the player. They come with their sheet (hud/rules.ts), after the
// first picture.
import type { Locale } from '@toheplay/game-sdk';
import type { OptionId } from '../../rules/options.ts';

export interface RulesWords {
  readonly title: string;
  readonly mapsOwn: string;
  readonly free: string;
  readonly list: {
    readonly [Id in OptionId]: { readonly name: string; readonly about: string; readonly values: readonly string[] };
  };
  readonly locked: string;
  readonly back: string;
  readonly reset: string;
  /** For which game that holds, and what that one is then: the one that is open, or the next. */
  readonly holds: {
    readonly [When in 'now' | 'next']: { readonly about: string; readonly own: string; readonly free: string };
  };
  /** Of the game that is open. */
  readonly now: string;
}

/** The values stand in the order of `OPTIONS` (rules/options.ts). */
export const RULES_WORDS: Readonly<Record<Locale, RulesWords>> = {
  vi: {
    title: 'Luật của ván',
    mapsOwn: 'Của map',
    free: 'Tự do',
    list: {
      forms: {
        name: 'Dạng cuối',
        about: 'Mỗi loại tháp được chọn trong mấy dạng.',
        values: ['Ba dạng', 'Hai dạng', 'Không có'],
      },
      each: { name: 'Mỗi dạng mấy tháp', about: 'Trong một ván.', values: ['Một', 'Tùy ý'] },
      aims: { name: 'Chọn tháp ngắm con nào', about: 'Không thì tháp tự chọn.', values: ['Có', 'Không'] },
    },
    locked: 'Map này giữ nguyên.',
    back: 'Như luật của map',
    reset: 'Đặt lại',
    holds: {
      now: {
        about: 'Từ ván này, trên map này.',
        own: 'Ván này có đèn như thường.',
        free: 'Ván này là chơi tự do: không có đèn.',
      },
      next: {
        about: 'Từ ván sau, trên map này.',
        own: 'Ván sau có đèn như thường.',
        free: 'Ván sau là chơi tự do: không có đèn.',
      },
    },
    now: 'Chơi tự do: ván này không có đèn.',
  },
  en: {
    title: 'Game rules',
    mapsOwn: "The map's",
    free: 'Free play',
    list: {
      forms: { name: 'Last forms', about: 'How many each tower may choose from.', values: ['Three', 'Two', 'None'] },
      each: { name: 'Of each form', about: 'In one game.', values: ['One', 'Any'] },
      aims: { name: 'Choose the aim', about: 'Else each tower chooses by itself.', values: ['Yes', 'No'] },
    },
    locked: 'This map keeps it as it is.',
    back: 'As the map has it',
    reset: 'Reset',
    holds: {
      now: {
        about: 'From this game on, on this map.',
        own: 'This game gives lamps as always.',
        free: 'This game is free play: no lamps.',
      },
      next: {
        about: 'From the next game on, on this map.',
        own: 'The next game gives lamps as always.',
        free: 'The next game is free play: no lamps.',
      },
    },
    now: 'Free play: this game gives no lamps.',
  },
};
