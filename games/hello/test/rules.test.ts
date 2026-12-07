import { describe, expect, it } from 'vitest';
import { hello, isHelloState, reachedTarget, TARGET_MAX, TARGET_MIN } from '../rules/index.ts';

describe('hello rules', () => {
  it('draws the same target from the same seed, within its range', () => {
    for (const seed of [0, 1, 42, 2 ** 32 - 1]) {
      const state = hello.init(seed);
      expect(state).toEqual(hello.init(seed));
      expect(state.taps).toBe(0);
      expect(state.target).toBeGreaterThanOrEqual(TARGET_MIN);
      expect(state.target).toBeLessThanOrEqual(TARGET_MAX);
    }
  });

  it('draws different targets across seeds', () => {
    const targets = new Set(Array.from({ length: 50 }, (_, seed) => hello.init(seed).target));
    expect(targets.size).toBeGreaterThan(5);
  });

  it('counts taps without mutating the state, and reaches the target', () => {
    const start = hello.init(42);
    const once = hello.apply(start, { type: 'tap' });
    expect(start.taps).toBe(0);
    expect(once).toEqual({ target: start.target, taps: 1 });
    let state = start;
    for (let i = 0; i < start.target; i++) state = hello.apply(state, { type: 'tap' });
    expect(reachedTarget(state)).toBe(true);
    expect(reachedTarget(once)).toBe(start.target <= 1);
  });

  it('accepts only its own saves', () => {
    expect(isHelloState({ target: 12, taps: 4 })).toBe(true);
    expect(isHelloState(null)).toBe(false);
    expect(isHelloState([12, 4])).toBe(false);
    expect(isHelloState({ target: 12 })).toBe(false);
    expect(isHelloState({ target: 12, taps: -1 })).toBe(false);
    expect(isHelloState({ target: 99, taps: 0 })).toBe(false);
    expect(isHelloState({ target: 12, taps: 1.5 })).toBe(false);
    expect(isHelloState({ target: 12, taps: 4, extra: true })).toBe(false);
  });
});
