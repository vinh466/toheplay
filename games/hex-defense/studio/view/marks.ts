// Things of the page that stand at cells of the land: the points one drags, and what is wrong there. They are real
// elements, so keys and a screen reader reach them too.
import { button, el, write } from '../../client/ui/dom.ts';
import { fromOffset, type Hex } from '../../rules/hex.ts';
import { areSaidThere, type Said } from '../draft/faults.ts';
import { isSamePin, type Pin } from '../draft/points.ts';
import type { Point } from './aim.ts';

export interface Marks {
  readonly element: HTMLElement;
  /** `isQuiet`: a brush is in the hand, so the points are not to be taken hold of. */
  show(pins: readonly Pin[], chosen: Pin | undefined, faults: readonly Said[], isQuiet: boolean): void;
  /** Puts each where its cell is now. */
  place(pointOf: (hex: Hex) => Point): void;
}

export interface MarksOf {
  /** A point is taken hold of. */
  take(pin: Pin, event: PointerEvent): void;
  /** A key asks to move one by a cell, or to take it away. */
  nudge(pin: Pin, right: number, down: number): void;
  remove(pin: Pin): void;
  choose(pin: Pin): void;
}

const ARROWS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

const nameOf = (pin: Pin): string => {
  if (pin.kind === 'keep') return 'Thành';
  if (pin.gate !== undefined) return `Cửa ${pin.gate + 1}`;
  const what = pin.kind === 'ways' ? 'đường' : 'sông';
  return `Điểm của ${what} ${pin.lines.map((line) => line + 1).join(', ')}`;
};
const hexOf = ({ at: [column, row] }: Pin): Hex => fromOffset(column, row);
const move = (element: HTMLElement, { x, y }: Point) => {
  element.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
};

export function createMarks({ take, nudge, remove, choose }: MarksOf): Marks {
  const element = el('div', 'marks');
  /** By their place in the list, so one that is moved stays the same element and keeps the keyboard. */
  const pins: { readonly button: HTMLButtonElement; pin: Pin }[] = [];
  const wrongs: { readonly element: HTMLElement; readonly at: Hex }[] = [];

  function pinAt(index: number, pin: Pin) {
    const known = pins[index];
    if (known) return known;
    const made = { button: button('pin', () => choose(made.pin)), pin };
    made.button.append(el('span'));
    made.button.addEventListener('pointerdown', (event) => {
      if (event.button === 0) take(made.pin, event);
    });
    made.button.addEventListener('keydown', (event) => {
      const by = ARROWS[event.key];
      if (by) nudge(made.pin, ...by);
      else if (event.key === 'Delete' || event.key === 'Backspace') remove(made.pin);
      else return;
      event.preventDefault();
      event.stopPropagation();
    });
    pins[index] = made;
    element.append(made.button);
    return made;
  }

  return {
    element,
    show(list, chosen, faults, isQuiet) {
      element.classList.toggle('quiet', isQuiet);
      for (const [i, pin] of list.entries()) {
        const one = pinAt(i, pin);
        one.pin = pin;
        const isEnd = pin.kind === 'keep' || pin.gate !== undefined;
        const isChosen = chosen !== undefined && isSamePin(pin, chosen);
        one.button.className = `pin ${pin.kind}${isEnd ? ' end' : ''}${isChosen ? ' chosen' : ''}`;
        one.button.setAttribute('aria-label', nameOf(pin));
        write(one.button.firstElementChild as HTMLElement, isEnd ? nameOf(pin) : '');
      }
      for (const { button: gone } of pins.splice(list.length)) gone.remove();

      for (const { element: old } of wrongs.splice(0)) old.remove();
      // Where they are too many, a pointer on one shows its words.
      const name = areSaidThere(faults) ? 'wrong open' : 'wrong';
      for (const { at, text, code } of faults) {
        if (!at) continue;
        const mark = el('div', name);
        mark.dataset.code = code;
        mark.append(el('b', '', '!'), el('p', '', text));
        element.append(mark);
        wrongs.push({ element: mark, at });
      }
    },
    place(pointOf) {
      for (const one of pins) move(one.button, pointOf(hexOf(one.pin)));
      for (const { element: mark, at } of wrongs) move(mark, pointOf(at));
    },
  };
}
