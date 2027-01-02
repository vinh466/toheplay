// What the shell says by itself, in the players' two languages.
import type { Locale } from '@toheplay/game-sdk';

interface ShellWords {
  readonly menu: string;
  readonly goOn: string;
  readonly again: string;
  readonly mute: string;
  readonly unmute: string;
  /** The other language, in its own words. */
  readonly language: string;
  readonly invite: string;
  readonly leave: string;
  readonly notSaved: string;
  readonly noHub: string;
  readonly timeout: string;
  readonly broken: string;
}

export const SHELL_WORDS: Readonly<Record<Locale, ShellWords>> = {
  vi: {
    menu: 'Tạm dừng',
    goOn: 'Chơi tiếp',
    again: 'Chơi lại từ đầu',
    mute: 'Tắt tiếng',
    unmute: 'Bật tiếng',
    language: 'English',
    invite: 'Mời bạn',
    leave: 'Rời trò chơi',
    notSaved: 'Chưa lưu được. Lượt sau sẽ lưu lại.',
    noHub: 'Hãy mở trò chơi này từ Tò He.',
    timeout: 'Không kết nối được với Tò He.',
    broken: 'Trò chơi này bị lỗi, không chạy được.',
  },
  en: {
    menu: 'Pause',
    goOn: 'Play on',
    again: 'Start over',
    mute: 'Sound off',
    unmute: 'Sound on',
    language: 'Tiếng Việt',
    invite: 'Invite a friend',
    leave: 'Leave the game',
    notSaved: 'Not saved yet. The next move tries again.',
    noHub: 'Open this game from Tò He.',
    timeout: 'Could not connect to Tò He.',
    broken: 'This game is broken and cannot start.',
  },
};
