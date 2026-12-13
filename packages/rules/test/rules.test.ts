import { Worker } from 'node:worker_threads';
import { describe, expect, it } from 'vitest';
import { isSeed, nextFloat, nextInt, nextUint32, rngFromSeed } from '../src/index.ts';
import { MULBERRY32_VECTORS } from '../src/vectors.ts';
import { type DiceMove, type DiceState, dice, play } from './fixtures/dice.ts';

/** Mulberry32 as published, in its usual closure form, to check our functional version against. */
function referenceMulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  };
}

function playInWorker(seed: number, moves: readonly DiceMove[]): Promise<DiceState> {
  const worker = new Worker(new URL('./fixtures/play-worker.ts', import.meta.url), { workerData: { seed, moves } });
  return new Promise((resolve, reject) => {
    worker.once('message', (state: DiceState) => {
      resolve(state);
      void worker.terminate();
    });
    worker.once('error', reject);
  });
}

const moves: DiceMove[] = Array.from({ length: 200 }, (_, i) => ({ roll: (i % 19) + 2 }));

describe('the seeded PRNG', () => {
  it('is Mulberry32', () => {
    for (const seed of [0, 1, 42, 2654435769, 2 ** 32 - 1]) {
      const reference = referenceMulberry32(seed);
      let state = rngFromSeed(seed);
      for (let i = 0; i < 1000; i++) {
        const draw = nextUint32(state);
        expect(draw.value).toBe(reference());
        state = draw.state;
      }
    }
  });

  it.each(MULBERRY32_VECTORS)('gives the pinned values for seed $seed, so a change of algorithm shows', (vector) => {
    let state = rngFromSeed(vector.seed);
    const values: number[] = [];
    for (let i = 0; i < vector.values.length; i++) {
      const draw = nextUint32(state);
      values.push(draw.value);
      state = draw.state;
    }
    expect(values).toEqual(vector.values);
  });

  it('pins the published algorithm', () => {
    for (const vector of MULBERRY32_VECTORS) {
      const reference = referenceMulberry32(vector.seed);
      expect(vector.values.map(() => reference())).toEqual(vector.values);
    }
  });

  it('draws floats in [0, 1) and integers within their bounds', () => {
    let state = rngFromSeed(7);
    for (let i = 0; i < 10_000; i++) {
      const float = nextFloat(state);
      expect(float.value).toBeGreaterThanOrEqual(0);
      expect(float.value).toBeLessThan(1);
      const int = nextInt(float.state, -3, 3);
      expect(int.value).toBeGreaterThanOrEqual(-3);
      expect(int.value).toBeLessThanOrEqual(3);
      state = int.state;
    }
  });

  it('covers every value of a small range', () => {
    let state = rngFromSeed(1);
    const seen = new Set<number>();
    for (let i = 0; i < 1000; i++) {
      const draw = nextInt(state, 1, 6);
      seen.add(draw.value);
      state = draw.state;
    }
    expect([...seen].sort()).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it.each([-1, 2 ** 32, 1.5, Number.NaN])('refuses the seed %s', (seed) => {
    expect(isSeed(seed)).toBe(false);
    expect(() => rngFromSeed(seed)).toThrow(RangeError);
  });

  it('refuses an empty or fractional range', () => {
    expect(() => nextInt(0, 2, 1)).toThrow(RangeError);
    expect(() => nextInt(0, 0, 1.5)).toThrow(RangeError);
  });
});

describe('Rules', () => {
  it('never mutates the state', () => {
    const start = dice.init(9);
    const frozen = structuredClone(start);
    dice.apply(start, { roll: 6 });
    expect(start).toEqual(frozen);
  });

  it('gives the same state for the same seed and moves, in the main thread and in a Worker', async () => {
    const seed = 2654435769;
    const here = play(seed, moves);
    const there = await playInWorker(seed, moves);
    expect(there).toEqual(here);
    expect(here.rolls).toHaveLength(moves.length);
  });

  it('gives a different state for another seed', async () => {
    const one = await playInWorker(1, moves);
    const two = await playInWorker(2, moves);
    expect(two.rolls).not.toEqual(one.rolls);
    expect(play(2, moves)).toEqual(two);
  });
});
