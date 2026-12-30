// What the bench (bench/) gets from the browser: the storage for its drafts, and a lock for each level, so that it is
// open in one page at a time. The browser gives a lock back by itself when its page is gone.
import type { BenchOf } from './bench/bench.ts';
import { draftsIn } from './bench/drafts.ts';

/** Which level was open last: of this page first, or a reload would ask for what another page opened since. */
const LAST = 'thu-thanh-studio';

export const inBrowser: Pick<BenchOf, 'drafts' | 'hold' | 'last'> = {
  drafts: draftsIn(localStorage),
  hold: (key) =>
    new Promise((resolve, reject) => {
      const request = navigator.locks.request(`${LAST}/${key}`, { ifAvailable: true }, (lock) => {
        if (!lock) {
          resolve(undefined);
          return undefined;
        }
        // It is held until this is over.
        return new Promise<void>((release) => resolve(() => release()));
      });
      request.catch(reject);
    }),
  last: {
    get: () => sessionStorage.getItem(LAST) ?? localStorage.getItem(LAST) ?? undefined,
    set(key) {
      try {
        sessionStorage.setItem(LAST, key);
        localStorage.setItem(LAST, key);
      } catch {
        // Then the page begins with a new level the next time.
      }
    },
  },
};
