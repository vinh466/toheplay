// A screen shake in three strengths (v1's tiers: small for an action, large only for a rare moment). `offset()` is
// where to translate the world this frame; still for players who prefer reduced motion. The offset comes from the time,
// not from a draw per frame, so it is the same at any frame rate.
import { prefersReducedMotion } from '../motion.ts';

export type ShakeTier = 'small' | 'medium' | 'large';

/** Duration in ms and the largest offset as a share of the shorter side, from v1's camera shakes. */
export const SHAKES: Readonly<Record<ShakeTier, readonly [number, number]>> = {
  small: [90, 0.0025],
  medium: [140, 0.005],
  large: [220, 0.009],
};

export interface Shake {
  start(tier?: ShakeTier): void;
  /** The offset at `now` (ms) for a view whose shorter side is `side` CSS pixels. */
  offset(now: number, side: number): { x: number; y: number };
  readonly active: boolean;
}

export function createShake(options: { now: () => number; random: () => number; reducedMotion?: boolean }): Shake {
  const still = options.reducedMotion ?? prefersReducedMotion();
  let began = 0;
  let until = 0;
  let amount = 0;
  // Two random phases per shake, so each shake differs and none needs a draw per frame.
  let phaseX = 0;
  let phaseY = 0;
  return {
    start(tier = 'small') {
      if (still) return;
      const [duration, intensity] = SHAKES[tier];
      const now = options.now();
      const ongoing = now < until;
      if (!ongoing) {
        began = now;
        phaseX = options.random() * Math.PI * 2;
        phaseY = options.random() * Math.PI * 2;
      }
      amount = ongoing ? Math.max(amount, intensity) : intensity;
      until = Math.max(ongoing ? until : 0, now + duration);
    },
    offset(now, side) {
      if (now >= until || now < began) return { x: 0, y: 0 };
      // Fades out over the shake; about 30 swings a second.
      const fade = (until - now) / (until - began);
      const reach = amount * side * fade;
      const t = (now - began) / 1000;
      return { x: Math.sin(t * 190 + phaseX) * reach, y: Math.cos(t * 170 + phaseY) * reach };
    },
    get active() {
      return options.now() < until;
    },
  };
}
