// Turns screen time into whole steps of the rules, whatever the screen's rate. A long gap (a phone that slept, a slow
// frame) is dropped instead of being caught up, so the game never leaps ahead.
import { STEPS_PER_SECOND } from '../content/units.ts';

export const STEP_MS = 1000 / STEPS_PER_SECOND;
/** The most screen time one frame may bring. */
export const MAX_FRAME_MS = 100;
/** How fast time runs while the player reads. */
export const READING_PACE = 0.2;

export interface Clock {
  /** Steps to take now, and how far the picture is between the last step and the next, 0 to 1. */
  advance(elapsedMs: number, speed: number): { readonly steps: number; readonly between: number };
}

export function createClock(): Clock {
  let rest = 0;
  return {
    advance(elapsedMs, speed) {
      rest += Math.min(Math.max(elapsedMs, 0), MAX_FRAME_MS) * speed;
      const steps = Math.floor(rest / STEP_MS);
      rest -= steps * STEP_MS;
      return { steps, between: rest / STEP_MS };
    },
  };
}
