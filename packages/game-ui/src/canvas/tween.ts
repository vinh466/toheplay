// Tweens: a value from `from` to `to` over `duration` ms with an easing. They run on the clock given to
// `createTweens`, which should be the loop's play time (`() => loop.time`), so a pause does not end them; `update`
// is called from the loop. Each `add` returns a promise of whether the tween finished: `false` when `cancelAll` ended
// it, so a sequence can stop (`if (!(await tweens.add(slide))) return;`).

export type Easing = (t: number) => number;

export const ease = {
  linear: (t) => t,
  quadIn: (t) => t * t,
  quadOut: (t) => 1 - (1 - t) * (1 - t),
  cubicOut: (t) => 1 - (1 - t) ** 3,
  sineInOut: (t) => -(Math.cos(Math.PI * t) - 1) / 2,
  /** A little overshoot, then back: things that pop in. */
  backOut: (t) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
  },
  /** A little back first, then in: things pulled away. */
  backIn: (t) => {
    const c1 = 1.70158;
    return (c1 + 1) * t ** 3 - c1 * t ** 2;
  },
  /** Lands and bounces, less each time: things that fall. */
  bounceOut: (t) => {
    const n = 7.5625;
    if (t < 1 / 2.75) return n * t * t;
    if (t < 2 / 2.75) return n * (t - 1.5 / 2.75) ** 2 + 0.75;
    if (t < 2.5 / 2.75) return n * (t - 2.25 / 2.75) ** 2 + 0.9375;
    return n * (t - 2.625 / 2.75) ** 2 + 0.984375;
  },
} satisfies Record<string, Easing>;

export interface TweenSpec {
  readonly from: number;
  readonly to: number;
  /** In ms. Zero applies `to` at the next update. */
  readonly duration: number;
  readonly delay?: number;
  readonly easing?: Easing;
  /** Goes there and back, in twice the time. */
  readonly yoyo?: boolean;
  onUpdate(value: number): void;
}

interface Running {
  readonly spec: TweenSpec;
  readonly start: number;
  readonly settle: (finished: boolean) => void;
}

export interface Tweens {
  /** Resolves `true` when the tween ends, `false` when `cancelAll` ends it first. */
  add(spec: TweenSpec): Promise<boolean>;
  /** A pause in a sequence, on the same clock: `await tweens.wait(200)`. */
  wait(ms: number): Promise<boolean>;
  /** Moves every tween to `now` (ms on the tweens' clock); call it from the frame loop. */
  update(now: number): void;
  /** Ends every tween where it is; their promises resolve `false`. */
  cancelAll(): void;
  readonly size: number;
}

export function createTweens(now: () => number): Tweens {
  let running: Running[] = [];
  const tweens: Tweens = {
    add(spec) {
      return new Promise((resolve) => {
        running.push({ spec, start: now() + (spec.delay ?? 0), settle: resolve });
      });
    },
    wait(ms) {
      return tweens.add({ from: 0, to: 0, duration: ms, onUpdate: () => {} });
    },
    update(time) {
      // A snapshot: a tween added by a callback during this update goes into the new list, and starts next update.
      const current = running;
      running = [];
      let failure: { error: unknown } | undefined;
      for (const item of current) {
        const { spec } = item;
        if (time < item.start) {
          running.push(item);
          continue;
        }
        const total = spec.duration * (spec.yoyo ? 2 : 1);
        const elapsed = time - item.start;
        const finished = total <= 0 || elapsed >= total;
        let t: number;
        if (finished) t = spec.yoyo ? 0 : 1;
        else if (spec.yoyo && elapsed > spec.duration) t = 2 - elapsed / spec.duration;
        else t = elapsed / spec.duration;
        try {
          spec.onUpdate(spec.from + (spec.to - spec.from) * (spec.easing ?? ease.linear)(t));
        } catch (error) {
          // One broken callback does not stop the others: it is thrown once every tween has moved.
          failure ??= { error };
        }
        if (finished) item.settle(true);
        else running.push(item);
      }
      if (failure) throw failure.error;
    },
    cancelAll() {
      const all = running;
      running = [];
      for (const item of all) item.settle(false);
    },
    get size() {
      return running.length;
    },
  };
  return tweens;
}
