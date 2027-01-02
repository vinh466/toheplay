// The few pieces of DOM the game is made of: elements, blocks in small, and sheets. One interface to the rest of the
// game, kept thin: M8 decides what menus around a game look like (packet tap-merge, T5).
import type { Theme } from '@toheplay/game-sdk';
import type { Exponent } from '../rules/index.ts';
import { blockLabel } from './format.ts';
import { type IconName, icon } from './icons.ts';
import { blockStyle, type PaletteId } from './palette.ts';

type Child = Node | string;

/** An element with a class and its children. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.append(...children);
  return element;
}

export interface ButtonOptions {
  readonly label: string;
  readonly id?: string;
  readonly icon?: IconName;
  /** A second line, such as the value the button changes. */
  readonly value?: string;
  /** The one action to take (look §2, `brand`). */
  readonly primary?: boolean;
  onClick(): void;
}

export function button({ label, id, icon: name, value, primary, onClick }: ButtonOptions): HTMLButtonElement {
  const element = el('button', primary ? 'tohe-primary' : '');
  element.type = 'button';
  if (id) element.id = id;
  if (name) element.append(icon(name));
  element.append(el('span', '', label));
  if (value) element.append(el('span', 'button-value', value));
  element.addEventListener('click', onClick);
  return element;
}

/** One block in small, coloured like the board's. */
export function miniBlock(exp: Exponent, theme: Theme, palette: PaletteId): HTMLElement {
  const style = blockStyle(exp, theme, palette);
  const block = el('span', 'mini', blockLabel(exp));
  block.style.backgroundColor = style.fill;
  block.style.color = style.text;
  const ring = style.outline === undefined ? '' : `inset 0 0 0 2px ${style.outline}, `;
  block.style.boxShadow = `${ring}inset 0 -0.15em 0 ${style.edge}`;
  return block;
}

export interface SheetOptions {
  readonly title: string;
  readonly content?: readonly Child[];
  readonly actions: readonly ButtonOptions[];
  /** Esc and a tap beside the sheet close it. Default `true`; an end card waits for its button. */
  readonly dismissable?: boolean;
  /** After Esc or a tap beside it: where the player goes back to. */
  onDismiss?(): void;
}

/** Opens a sheet over the board, one at a time. Every action closes it first. The browser keeps the focus inside. */
export function openSheet(parent: HTMLElement, options: SheetOptions): void {
  closeSheet(parent);
  const title = el('h2', 'sheet-title', options.title);
  title.id = 'sheet-title';
  const sheet = el('dialog', 'sheet');
  sheet.setAttribute('aria-labelledby', title.id);
  let acted = false;
  const actions = options.actions.map((action) =>
    button({
      ...action,
      onClick: () => {
        acted = true;
        sheet.close();
        action.onClick();
      },
    }),
  );
  // The padding is the inner box's, so a click on the dialog itself is a click beside the sheet.
  sheet.append(el('div', 'sheet-body', title, ...(options.content ?? []), el('div', 'sheet-actions', ...actions)));
  const dismissable = options.dismissable ?? true;
  const dismiss = () => {
    if (dismissable) sheet.close();
  };
  sheet.addEventListener('cancel', (event) => {
    event.preventDefault();
    dismiss();
  });
  sheet.addEventListener('click', (event) => {
    if (event.target === sheet) dismiss();
  });
  sheet.addEventListener('close', () => {
    // A browser may close it whatever `cancel` says (a second Esc, Android's Back): a sheet that must be answered opens
    // again, since the player would be left with a finished board and nothing to press.
    if (!dismissable && !acted) {
      sheet.showModal();
      return;
    }
    sheet.remove();
    if (!acted) options.onDismiss?.();
  });
  parent.append(sheet);
  sheet.showModal();
}

export const sheetOpen = (parent: HTMLElement): boolean => parent.querySelector('dialog[open]') !== null;

export function closeSheet(parent: HTMLElement): void {
  for (const sheet of parent.querySelectorAll('dialog')) sheet.remove();
}
