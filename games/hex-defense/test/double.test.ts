import { describe, expect, it } from 'vitest';
import { createPresses, type Press } from '../client/hud/double.ts';

type Down = [x: number, y: number, at: number, more?: Partial<Press>];
const after = (...downs: Down[]) => {
  const presses = createPresses();
  for (const [x, y, at, more] of downs) presses.down({ x, y, at, seen: at, on: 'coming', ...more });
  return presses;
};

describe('the second half of a double click', () => {
  it('comes soon and at the same place', () => {
    expect(after([100, 100, 1000], [102, 99, 1150]).isDouble()).toBe(true);
  });

  it('is not a quick press elsewhere: who is fast is not held up', () => {
    expect(after([100, 100, 1000], [100, 40, 1080]).isDouble()).toBe(false);
  });

  it('is not a second press that took its time', () => {
    expect(after([100, 100, 1000], [100, 100, 1400]).isDouble()).toBe(false);
  });

  it('is not the first press of all', () => {
    expect(after().isDouble()).toBe(false);
    expect(after([100, 100, 1000]).isDouble()).toBe(false);
  });

  it('is known on a page that is busy: it comes late to the first, or only to the second', () => {
    // The first opened the sea, which took 600 ms, and the second was waiting meanwhile.
    expect(after([100, 100, 1000], [100, 100, 1150, { seen: 1600 }]).isDouble()).toBe(true);
    // Both were waiting, so the second was pressed before anything had come of the first.
    expect(after([100, 100, 1000, { seen: 1500 }], [100, 100, 1400, { seen: 1501 }]).isDouble()).toBe(true);
  });
});

describe('what came under the finger meanwhile', () => {
  const horn = { on: 'wave' };

  it('is not meant by the second half', () => {
    expect(after([100, 100, 1000], [102, 99, 1150, horn]).isStray('wave')).toBe(true);
    // Both fingers were down before the first had done anything, and only then the horn came.
    expect(after([100, 100, 1000], [102, 99, 1150]).isStray('wave')).toBe(true);
  });

  it('is meant once the finger has moved or taken its time, and by a third press', () => {
    expect(after([100, 100, 1000], [100, 40, 1080, horn]).isStray('wave')).toBe(false);
    expect(after([100, 100, 1000], [100, 100, 1400, horn]).isStray('wave')).toBe(false);
    expect(after([100, 100, 1000], [100, 100, 1150, horn], [100, 100, 1300, horn]).isStray('wave')).toBe(false);
  });

  it('is not what was there all the time: the speed is pressed as fast as one likes', () => {
    expect(after([100, 100, 1000], [100, 100, 1100], [100, 100, 1200]).isStray('coming')).toBe(false);
  });
});
