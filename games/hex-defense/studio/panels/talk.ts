// What the Studio says once: written, exported, refused. It goes by itself; what must be acted on stays until it is
// closed.
import { button, el } from '../../client/ui/dom.ts';
import { WORDS } from './words.ts';

export interface Talk {
  readonly element: HTMLElement;
  say(text: string, isTrouble?: boolean): void;
  /** What was said is of a level that is no longer open. */
  clear(): void;
}

const STAYS_MS = 6000;

export function createTalk(): Talk {
  const element = el('div', 'talk');
  element.setAttribute('role', 'status');
  let timer = 0;
  const clear = () => element.replaceChildren();
  return {
    element,
    clear,
    say(text, isTrouble = false) {
      clearTimeout(timer);
      const line = el('p', isTrouble ? 'line trouble' : 'line', text);
      line.append(button('small', clear, WORDS.close));
      element.replaceChildren(line);
      if (!isTrouble) timer = window.setTimeout(clear, STAYS_MS);
    },
  };
}
