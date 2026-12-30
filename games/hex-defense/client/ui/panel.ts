// How the game ended, and the way to a new one. Where it stands is the HUD's (client/hud/where.ts). The screen with the
// result takes its place (docs/plans/p3-mvp/packets/td-screens.md).
import type { State } from '../../rules/game.ts';
import type { Copy } from './copy.ts';
import { button, el } from './dom.ts';

export interface Panel {
  readonly element: HTMLElement;
  show(state: Pick<State, 'phase' | 'lives' | 'wave'>): void;
  /** The game goes on. */
  readonly isEmpty: boolean;
}

export function createPanel(copy: Copy, again: () => void): Panel {
  const element = el('div', 'panel');
  let shown = '';
  return {
    element,
    show({ phase, lives, wave }) {
      const isOver = phase === 'won' || phase === 'lost';
      const next = isOver ? phase : '';
      if (next === shown) return;
      shown = next;
      if (!isOver) {
        element.replaceChildren();
        return;
      }
      const [title, line] = phase === 'won' ? [copy.won, copy.wonLine(lives)] : [copy.lost, copy.lostLine(wave)];
      const words = el('p');
      words.append(el('b', '', title), ' ', line);
      const head = el('div', 'head');
      head.append(words);
      element.replaceChildren(head, button('go wide', again, copy.again));
    },
    get isEmpty() {
      return element.childElementCount === 0;
    },
  };
}
