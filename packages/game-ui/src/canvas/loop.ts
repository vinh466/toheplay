// The frame loop: calls `tick(dt, time)` once per animation frame while it runs, with `dt` in seconds, capped so a
// tab that slept does not jump the game forward, and `time` the play time in ms: it stands still while the loop is
// stopped. A game stops it on `pause` and starts it on `resume`, and drives its tweens with `loop.time`, so a tween
// under way when the game paused goes on where it was.

export interface FrameClock {
  request(callback: (now: number) => void): number;
  cancel(handle: number): void;
}

const browserClock: FrameClock = {
  request: (callback) => requestAnimationFrame(callback),
  cancel: (handle) => cancelAnimationFrame(handle),
};

/** The longest step one frame may take, in seconds: a frame after a long gap counts as this. */
export const MAX_STEP_S = 0.1;

export interface Loop {
  start(): void;
  stop(): void;
  readonly running: boolean;
  /** The play time in ms: the sum of every tick's `dt`. */
  readonly time: number;
}

export function createLoop(tick: (dt: number, time: number) => void, clock: FrameClock = browserClock): Loop {
  let handle: number | undefined;
  let last: number | undefined;
  let time = 0;
  const frame = (now: number) => {
    const dt = last === undefined ? 0 : Math.min(MAX_STEP_S, Math.max(0, (now - last) / 1000));
    last = now;
    time += dt * 1000;
    handle = clock.request(frame);
    tick(dt, time);
  };
  return {
    start() {
      if (handle !== undefined) return;
      last = undefined;
      handle = clock.request(frame);
    },
    stop() {
      if (handle !== undefined) clock.cancel(handle);
      handle = undefined;
    },
    get running() {
      return handle !== undefined;
    },
    get time() {
      return time;
    },
  };
}
