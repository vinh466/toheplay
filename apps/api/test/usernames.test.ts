// Usernames (identity spec §2.2).
import { describe, expect, it } from 'vitest';
import { parseUsername } from '../src/modules/identity/usernames.ts';

describe('parseUsername', () => {
  it('trims, checks the ASCII pattern on the raw input, then lower-cases', () => {
    expect(parseUsername('  Mai.Anh_01 ')).toBe('mai.anh_01');
    expect(parseUsername('abc')).toBe('abc');
    expect(parseUsername('a'.repeat(20))).toBe('a'.repeat(20));
    for (const bad of ['ab', 'a'.repeat(21), 'mai anh', 'mai-anh', 'mai@anh', '', '   ', 'tên', 'ｍａｉ']) {
      expect(parseUsername(bad), bad).toBeUndefined();
    }
  });

  it('refuses a non-ASCII letter that lower-cases to ASCII instead of folding it', () => {
    // U+212A KELVIN SIGN lower-cases to "k"; U+0130 (İ) lower-cases to "i" plus a combining dot.
    expect('K'.toLowerCase()).toBe('k');
    expect(parseUsername('playKer')).toBeUndefined();
    expect(parseUsername('İvan')).toBeUndefined();
  });
});
