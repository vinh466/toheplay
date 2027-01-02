// The one panel of a small game: how it is played, and everything that is not playing.
import type { Session } from '@toheplay/game-sdk';
import { button, el } from './dom.ts';
import { SHELL_WORDS } from './words.ts';

export interface MenuOptions {
  readonly title: string;
  readonly how: readonly string[];
  onOpen(): void;
  onClose(): void;
  onAgain(): void;
}

export interface Menu {
  readonly open: boolean;
  show(): void;
}

export function createMenu(parent: HTMLElement, session: Session, options: MenuOptions): Menu {
  const words = SHELL_WORDS[session.locale];
  const sheet = el('dialog', 'tohe-sheet');
  const title = el('h2', '', options.title);
  title.id = 'tohe-menu-title';
  sheet.setAttribute('aria-labelledby', title.id);
  const close = () => sheet.close();
  const sound = button('', () => session.setMuted(!session.muted));
  sound.id = 'sound';
  const say = () => {
    sound.textContent = session.muted ? words.unmute : words.mute;
  };
  const again = button(words.again, () => {
    close();
    options.onAgain();
  });
  again.id = 'again';
  const language = button(words.language, () => session.setLocale(session.locale === 'en' ? 'vi' : 'en'));
  language.id = 'language';
  language.lang = session.locale === 'en' ? 'vi' : 'en';
  const invite = button(words.invite, () => session.invite());
  const leave = button(words.leave, () => session.leave());
  leave.id = 'leave';
  // The padding is the inner box's, so a click on the dialog itself is a click beside the sheet.
  const how = el('ul', 'tohe-how', ...options.how.map((line) => el('li', '', line)));
  sheet.append(
    el('div', 'tohe-sheet-body', title, how, button(words.goOn, close, 'main'), again, sound, language, invite, leave),
  );
  sheet.addEventListener('click', (event) => {
    if (event.target === sheet) close();
  });
  sheet.addEventListener('close', options.onClose);
  session.onSettings(say);
  say();
  parent.append(sheet);
  return {
    get open() {
      return sheet.open;
    },
    show: () => {
      if (sheet.open) return;
      sheet.showModal();
      options.onOpen();
    },
  };
}
