// What the Studio says once. The answer to what a person did takes the place of what was said before, and goes by itself
// if nothing is wrong. What the person did not ask about is said beside it, and stays until it is closed or another
// answer comes.
import { button, el } from '../../client/ui/dom.ts';
import { WORDS } from './words.ts';

export interface Talk {
  readonly element: HTMLElement;
  say(text: string, isTrouble?: boolean): void;
  add(text: string, isTrouble?: boolean): void;
  /** What was said is of a level that is no longer open. */
  clear(): void;
}

const STAYS_MS = 6000;

export function createTalk(): Talk {
  const element = el('div', 'talk');
  element.setAttribute('role', 'status');
  let timer = 0;
  const said = new Map<string, HTMLElement>();
  function add(text: string, isTrouble = false): HTMLElement {
    said.get(text)?.remove();
    const line = el('p', isTrouble ? 'line trouble' : 'line');
    line.append(
      el('span', '', text),
      button('small', () => line.remove(), WORDS.close),
    );
    said.set(text, line);
    element.append(line);
    return line;
  }
  function clear(): void {
    clearTimeout(timer);
    said.clear();
    element.replaceChildren();
  }
  return {
    element,
    clear,
    add,
    say(text, isTrouble) {
      clear();
      const line = add(text, isTrouble);
      if (!isTrouble) timer = window.setTimeout(() => line.remove(), STAYS_MS);
    },
  };
}
