import { describe, expect, it } from 'vitest';
import { createPresses } from '../client/hud/double.ts';

describe('the second half of a double click', () => {
  const after = (...downs: [x: number, y: number, at: number][]) => {
    const presses = createPresses();
    for (const [x, y, at] of downs) presses.down({ x, y, at });
    return presses;
  };

  it('comes soon and at the same place', () => {
    expect(after([100, 100, 1000], [102, 99, 1150]).isDouble(1200)).toBe(true);
  });

  it('is not a quick press elsewhere: who is fast is not held up', () => {
    expect(after([100, 100, 1000], [100, 40, 1080]).isDouble(1100)).toBe(false);
  });

  it('is not a second press that took its time', () => {
    expect(after([100, 100, 1000], [100, 100, 1400]).isDouble(1410)).toBe(false);
  });

  it('is neither the first press of all nor a key after a double click', () => {
    expect(after().isDouble(0)).toBe(false);
    expect(after([100, 100, 1000]).isDouble(1010)).toBe(false);
    expect(after([100, 100, 1000], [100, 100, 1100]).isDouble(2000)).toBe(false);
  });
});
