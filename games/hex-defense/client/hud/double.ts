// Tells the second half of a double click from a quick press elsewhere: it comes soon, and at the same place. Under a
// pointer that did not move a button may have come meanwhile, which nobody meant to press.

/** So long after it was asked, a second touch is an answer, and no longer a finger that slipped. */
export const SURE_MS = 500;
/** So soon after the first; what a system calls a double click is about as quick. */
const SOON_MS = 350;
/** In the page's points: a hand is never quite still. */
const CLOSE = 12;

interface Press {
  readonly x: number;
  readonly y: number;
  /** In milliseconds, on any clock that only goes on. */
  readonly at: number;
}

export interface Presses {
  /** A finger or a button of the mouse went down. */
  down(press: Press): void;
  /** What is pressed `now` is the second half of a double click. A key has no place, so it never is. */
  isDouble(now: number): boolean;
}

export function createPresses(): Presses {
  let first: Press | undefined;
  let last: Press | undefined;
  return {
    down(press) {
      [first, last] = [last, press];
    },
    isDouble(now) {
      if (!first || !last || now - last.at > SOON_MS || last.at - first.at > SOON_MS) return false;
      return Math.hypot(last.x - first.x, last.y - first.y) <= CLOSE;
    },
  };
}
