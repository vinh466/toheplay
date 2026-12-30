// How many pictures a second a device makes, one whole wave at a time: for the player to read, and to find out whether the
// simple picture suits the device better.

/** Below this the simple picture is better. Many phones are held at 30 to save their battery, and it saves some too. */
export const SLOW = 40;
/** The page was away. */
const GAP_MS = 1000;
/** Less than this says nothing. */
const LEAST_MS = 5000;

export interface Pace {
  /** A picture was made while a wave ran, so long after the one before it. */
  saw(elapsed: number): void;
  /** The wave is over. */
  end(): void;
  /** The wave was left, and says nothing. */
  drop(): void;
  /** Pictures a second in the last whole wave. */
  readonly last: number | undefined;
}

export function createPace(): Pace {
  let [count, lasted] = [0, 0];
  let last: number | undefined;
  const drop = () => {
    [count, lasted] = [0, 0];
  };
  return {
    saw(elapsed) {
      if (elapsed <= 0 || elapsed > GAP_MS) return;
      count += 1;
      lasted += elapsed;
    },
    end() {
      if (lasted >= LEAST_MS) last = Math.round((count * 1000) / lasted);
      drop();
    },
    drop,
    get last() {
      return last;
    },
  };
}
