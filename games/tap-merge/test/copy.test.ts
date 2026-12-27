import { describe, expect, it } from 'vitest';
import { copyFor } from '../client/copy.ts';

describe('the words', () => {
  it('say everything in both languages', () => {
    const [vi, en] = [copyFor('vi'), copyFor('en')];
    expect(Object.keys(en).sort()).toEqual(Object.keys(vi).sort());
    expect(en.howToSteps).toHaveLength(vi.howToSteps.length);
    for (const words of [vi, en]) {
      for (const text of [...Object.values(words), ...Object.values(words.palettes), ...words.howToSteps])
        if (typeof text === 'string') expect(text.trim()).not.toBe('');
    }
  });
});
