// Under each thing of the HUD lies a real element of the page, unseen, just where it is drawn: a button takes fingers, a
// mouse, keys and a screen reader as every button does, and what only tells something can be read aloud. Where the HUD
// cannot be drawn they show themselves (style.css, `.plain`).
import { el, write } from '../ui/dom.ts';
import type { Touch } from './paint.ts';
import type { Placed } from './where.ts';

export interface Hands {
  readonly element: HTMLElement;
  /** `measure`: how many points of the page one of the HUD's is. */
  show(placed: readonly Placed[], measure: number): void;
  touchOf(id: string): Touch;
  /** Gives the keys to a button; false if it is not there. */
  focus(id: string): boolean;
}
export interface HandsAsk {
  /** `isByHand`: by a finger or a mouse, not by a key. */
  press(id: string, isByHand: boolean): void;
  /** A mouse came to a button, or left it. */
  point(id: string, isOn: boolean): void;
  /** Another picture is needed: a finger came or went. */
  touched(): void;
  /** The button that had the keys has gone. */
  lost(): void;
}

/** A quick tap is over before the eye sees it, so a button stays down at least so long. */
const LEAST_MS = 80;
/** The six corners of a tile, a little within its box, for it is drawn a hundredth larger than it is. */
const SIX = 'polygon(50% 0, 100% 25%, 100% 75%, 50% 100%, 0 75%, 0 25%)';
const UNTOUCHED: Touch = { isDown: false, isOver: false, isHeld: false };

interface Hand {
  readonly element: HTMLElement;
  touch: Touch;
}

export function createHands({ press, point, touched, lost }: HandsAsk): Hands {
  const element = el('div', 'hands');
  const hands = new Map<string, Hand>();
  // A long touch asks for the browser's menu. Here it is only a long touch.
  element.addEventListener('contextmenu', (event) => event.preventDefault());
  // A key held down presses once, not again and again.
  element.addEventListener('keydown', (event) => {
    if (event.repeat && event.key === 'Enter') event.preventDefault();
  });

  function make({ id, press: isButton }: Placed): Hand {
    const one = el(isButton ? 'button' : 'p');
    one.id = id;
    const hand: Hand = { element: one, touch: UNTOUCHED };
    if (!(one instanceof HTMLButtonElement)) return hand;
    one.type = 'button';
    const turn = (part: Partial<Touch>) => {
      hand.touch = { ...hand.touch, ...part };
      touched();
    };
    let since = 0;
    one.addEventListener('pointerdown', () => {
      since = performance.now();
      turn({ isDown: true });
    });
    const release = () => {
      if (!hand.touch.isDown) return;
      setTimeout(() => turn({ isDown: false }), Math.max(0, LEAST_MS - (performance.now() - since)));
    };
    for (const type of ['pointerup', 'pointercancel', 'pointerleave'] as const) one.addEventListener(type, release);
    // A finger leaves nothing lit behind it.
    one.addEventListener('pointerenter', ({ pointerType }) => {
      if (pointerType !== 'mouse') return;
      turn({ isOver: true });
      point(id, true);
    });
    one.addEventListener('pointerleave', ({ pointerType }) => {
      turn({ isOver: false });
      if (pointerType === 'mouse') point(id, false);
    });
    one.addEventListener('focus', () => turn({ isHeld: one.matches(':focus-visible') }));
    one.addEventListener('blur', () => turn({ isHeld: false }));
    // Without a pointer a click counts no presses: from a key, or from what reads the page aloud.
    one.addEventListener('click', ({ detail }) => {
      if (one.getAttribute('aria-disabled') !== 'true') press(id, detail > 0);
    });
    return hand;
  }

  return {
    element,
    show(placed, measure) {
      const told = placed.filter(({ says }) => says);
      const ids = new Set(told.map(({ id }) => id));
      let isLost = false;
      for (const [id, { element: one }] of hands) {
        if (ids.has(id)) continue;
        isLost ||= one === document.activeElement;
        one.remove();
        hands.delete(id);
      }
      told.forEach((thing, i) => {
        const hand = hands.get(thing.id) ?? make(thing);
        hands.set(thing.id, hand);
        const { element: one } = hand;
        write(one, thing.says ?? '');
        // Not `disabled`: the keys stay on it, and a touch on it does not fall through to the land.
        if (thing.press) one.setAttribute('aria-disabled', String(thing.press === 'off'));
        if (thing.isOn !== undefined) one.setAttribute('aria-pressed', String(thing.isOn));
        const { x, y, w, h } = thing.hit;
        const { style } = one;
        style.translate = `${x * measure}px ${y * measure}px`;
        style.width = `${w * measure}px`;
        style.height = `${h * measure}px`;
        style.clipPath = thing.isHex ? SIX : '';
        // Only what is out of its order moves: WebKit forgets a press on an element that is put anew.
        if (element.children[i] !== one) element.insertBefore(one, element.children[i] ?? null);
      });
      if (isLost) lost();
    },
    touchOf: (id) => hands.get(id)?.touch ?? UNTOUCHED,
    focus(id) {
      const one = hands.get(id)?.element;
      one?.focus();
      return one !== undefined;
    },
  };
}
