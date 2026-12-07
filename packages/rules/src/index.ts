// The pure rules interface and the seeded PRNG every game's rules/ uses (ADR-0002, rule 4). No I/O, DOM, time or
// randomness here: the same code runs in the browser, in a Node worker and in the kit.
// Spec: docs/architecture/contracts/game-contract.md §9.

/**
 * A game's rules: a pure state machine. Both functions must be pure: the same inputs give the same output, with no
 * I/O, DOM, time or `Math.random`. Randomness comes from the seed, through the PRNG below, kept in `State`.
 */
export interface Rules<State, Move> {
  /** The first state of a game played with `seed`, a 32-bit unsigned integer. */
  init(seed: number): State;
  /** The state after `move`. Never mutates `state`. */
  apply(state: State, move: Move): State;
}

/** The PRNG's state: a 32-bit unsigned integer. Keep it in the game's state and thread it through every draw. */
export type RngState = number;

/** A draw: the value, and the PRNG state to use for the next draw. */
export interface Draw {
  readonly value: number;
  readonly state: RngState;
}

const UINT32_RANGE = 2 ** 32;

/** True when `value` is a valid seed: an integer from 0 to 2³²−1. */
export function isSeed(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 0 && (value as number) < UINT32_RANGE;
}

/** The PRNG state for a seed. Throws on anything but a 32-bit unsigned integer. */
export function rngFromSeed(seed: number): RngState {
  if (!isSeed(seed)) throw new RangeError(`seed must be an integer from 0 to 2^32-1, got ${seed}`);
  return seed;
}

/** The next 32-bit unsigned integer. Mulberry32 (Tommy Ettinger, public domain). */
export function nextUint32(state: RngState): Draw {
  const next = (state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(next ^ (next >>> 15), next | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return { value: (t ^ (t >>> 14)) >>> 0, state: next };
}

/** The next float in [0, 1). */
export function nextFloat(state: RngState): Draw {
  const draw = nextUint32(state);
  return { value: draw.value / UINT32_RANGE, state: draw.state };
}

/** The next integer from `min` to `max`, both included, without modulo bias. */
export function nextInt(state: RngState, min: number, max: number): Draw {
  if (!Number.isInteger(min) || !Number.isInteger(max) || max < min || max - min >= UINT32_RANGE) {
    throw new RangeError(`nextInt needs integers min <= max within 2^32, got ${min} and ${max}`);
  }
  const span = max - min + 1;
  // Reject draws from the incomplete last block, so every value is equally likely.
  const limit = UINT32_RANGE - (UINT32_RANGE % span);
  let draw = nextUint32(state);
  while (draw.value >= limit) draw = nextUint32(draw.state);
  return { value: min + (draw.value % span), state: draw.state };
}
