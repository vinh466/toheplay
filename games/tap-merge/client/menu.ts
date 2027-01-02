// The first screen: the game's picture and name while it loads, then the main menu over them (ADR-0018: a game that holds
// the whole screen brings its own way in and out). The board waits behind it.
import { type ButtonOptions, button, el } from './dom.ts';

/** The pictures the hub shows too (game.json), by their address beside index.html: the build keeps one copy. */
const [POSTER, COVER, LOGO] = ['poster.webp', 'cover.webp', 'logo.webp'] as const;

export interface Menu {
  readonly isOpen: boolean;
  /** Shows the buttons, the first one in focus. */
  open(actions: readonly ButtonOptions[]): void;
  close(): void;
}

/** Draws the picture at once, with no buttons yet: what a player sees while the game connects. */
export function createMenu(parent: HTMLElement, title: string): Menu {
  const poster = el('img', 'menu-poster');
  poster.src = POSTER;
  poster.alt = '';
  const wide = el('source');
  wide.media = '(min-aspect-ratio: 1/1)';
  wide.srcset = COVER;
  const logo = el('img', 'menu-logo');
  logo.src = LOGO;
  logo.alt = title;
  const list = el('div', 'menu-actions');
  const menu = el('section', 'menu', el('picture', '', wide, poster), el('div', 'menu-body', el('h1', '', logo), list));
  menu.id = 'menu';
  parent.append(menu);
  return {
    get isOpen() {
      return !menu.hidden;
    },
    open(actions) {
      menu.hidden = false;
      list.replaceChildren(...actions.map(button));
      list.querySelector('button')?.focus({ preventScroll: true });
    },
    close() {
      menu.hidden = true;
      list.replaceChildren();
    },
  };
}
