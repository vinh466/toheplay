// The rules of hello: a pure counter with a target drawn from the seed. No I/O, DOM, time or randomness except
// through @toheplay/rules (ADR-0002, rule 4). Spec: docs/product/games/hello.md.
import { nextInt, type Rules, rngFromSeed } from '@toheplay/rules';

/** The range the target is drawn from, both included. */
export const TARGET_MIN = 10;
export const TARGET_MAX = 30;

/** The state, which is also what the game saves. */
export type HelloState = { readonly target: number; readonly taps: number };

export type HelloMove = { readonly type: 'tap' };

export const hello: Rules<HelloState, HelloMove> = {
  init: (seed) => ({ target: nextInt(rngFromSeed(seed), TARGET_MIN, TARGET_MAX).value, taps: 0 }),
  apply: (state, move) => (move.type === 'tap' ? { target: state.target, taps: state.taps + 1 } : state),
};

/** True once the taps have reached the target. */
export function reachedTarget(state: HelloState): boolean {
  return state.taps >= state.target;
}

/** True when `value` is a state this game saved: the check a restored save goes through. */
export function isHelloState(value: unknown): value is HelloState {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const { target, taps, ...rest } = value as Record<string, unknown>;
  return (
    Object.keys(rest).length === 0 &&
    Number.isInteger(target) &&
    (target as number) >= TARGET_MIN &&
    (target as number) <= TARGET_MAX &&
    Number.isInteger(taps) &&
    (taps as number) >= 0
  );
}
