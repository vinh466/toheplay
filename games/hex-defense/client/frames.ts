// Asks the browser for one picture after another, while it runs.

export interface Frames {
  run(): void;
  halt(): void;
}

/** `draw` is told the time and how long ago the last picture was: 0 for the first after a halt. */
export function createFrames(draw: (now: number, elapsed: number) => void): Frames {
  let request = 0;
  let last: number | undefined;
  const tick = (now: number): void => {
    request = requestAnimationFrame(tick);
    const elapsed = last === undefined ? 0 : now - last;
    last = now;
    draw(now, elapsed);
  };
  return {
    run() {
      if (request !== 0) return;
      last = undefined;
      request = requestAnimationFrame(tick);
    },
    halt() {
      cancelAnimationFrame(request);
      request = 0;
    },
  };
}
