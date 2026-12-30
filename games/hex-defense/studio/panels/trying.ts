// "Chơi thử": the real game on the level as it is, in a frame of its own over the Studio (try.html). The frame is made
// for each try and thrown away after it, so nothing of a game is left in the page.
import { button, el } from '../../client/ui/dom.ts';
import { WORDS } from './words.ts';

/** What the two pages tell each other. */
export type FromTry = { readonly type: 'ready' } | { readonly type: 'won' } | { readonly type: 'leave' };
export interface ToTry {
  readonly type: 'level';
  readonly file: unknown;
}

/** Opens it; `won` is told once if the maker wins. */
export function openTry(file: unknown, won: () => void): void {
  const dialog = el('dialog', 'trying');
  const frame = el('iframe');
  frame.title = WORDS.tryTitle;
  frame.src = './try.html';
  const close = () => dialog.close();
  const head = el('header');
  const line = el('p', '', WORDS.tryTitle);
  head.append(line, button('soft', close, WORDS.close));
  dialog.append(head, frame);

  let hasWon = false;
  const hear = ({ origin, source, data }: MessageEvent<FromTry>) => {
    if (origin !== location.origin || source !== frame.contentWindow) return;
    if (data.type === 'ready') {
      const level: ToTry = { type: 'level', file };
      frame.contentWindow?.postMessage(level, location.origin);
      frame.focus();
    } else if (data.type === 'leave') close();
    else if (!hasWon) {
      hasWon = true;
      line.textContent = WORDS.wonNow;
      won();
    }
  };
  addEventListener('message', hear);
  dialog.addEventListener('close', () => {
    removeEventListener('message', hear);
    dialog.remove();
  });
  document.body.append(dialog);
  dialog.showModal();
}
