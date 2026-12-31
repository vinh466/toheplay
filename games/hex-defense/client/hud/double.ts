// Tells the second half of a double click from a quick press elsewhere: it comes soon, and at the same place. Under a
// pointer that did not move a button may have come meanwhile, which nobody meant to press.

/** So long after it was asked, a second touch is an answer, and no longer a finger that slipped. */
export const SURE_MS = 500;
/** So soon after the first; what a system calls a double click is about as quick. */
const SOON_MS = 350;
/** In the page's points: a hand is never quite still. */
const CLOSE = 12;

export interface Press {
  readonly x: number;
  readonly y: number;
  /** In milliseconds: when the finger went down, and when the page came to it. */
  readonly at: number;
  readonly seen: number;
  /** The id of what it went down on. */
  readonly on: string;
}

export interface Presses {
  /** A finger or a button of the mouse went down. */
  down(press: Press): void;
  /** It was the second half of a double click. */
  isDouble(): boolean;
  /** It was that, and the first half was for something else, which has given way to what is pressed now. */
  isStray(id: string): boolean;
}

export function createPresses(): Presses {
  let first: Press | undefined;
  let last: Press | undefined;
  const isDouble = () => {
    if (!first || !last) return false;
    // A page that is busy comes late to one of the two, so either clock will do: nobody has seen yet what the first did.
    const apart = Math.min(last.at - first.at, last.seen - first.seen);
    return apart <= SOON_MS && Math.hypot(last.x - first.x, last.y - first.y) <= CLOSE;
  };
  return {
    down(press) {
      [first, last] = [last, press];
    },
    isDouble,
    // Not what the second went down on: on a page that is busy that may still be the first thing, and the press comes
    // to what has taken its place.
    isStray: (id) => isDouble() && first?.on !== id,
  };
}
