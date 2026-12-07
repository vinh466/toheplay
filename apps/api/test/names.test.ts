// Profile names (identity spec §3.3) and the suggested name and avatars (K8 I5, I6).
import { describe, expect, it } from 'vitest';
import { AVATARS, normaliseName, randomAvatar, suggestedName } from '../src/modules/identity/names.ts';

describe('normaliseName', () => {
  it('applies NFC, strips Cc and bidi controls but keeps U+200D, trims, and counts code points', () => {
    expect(normaliseName('  Bé \u0007Na‮⁦‎  ')).toEqual({ ok: true, name: 'Bé Na' });
    const family = '\u{1F468}‍\u{1F469}‍\u{1F467}';
    expect(normaliseName(family)).toEqual({ ok: true, name: family });
    expect(normaliseName('\u{1F600}'.repeat(64))).toEqual({ ok: true, name: '\u{1F600}'.repeat(64) });
    expect(normaliseName('\u{1F600}'.repeat(65))).toEqual({ ok: false });
    expect(normaliseName('a'.repeat(64))).toMatchObject({ ok: true });
    expect(normaliseName(`${'a'.repeat(64)}\u0000`)).toMatchObject({ ok: true });
    expect(normaliseName(' ‏\u0000 ')).toEqual({ ok: true, name: '' });
    expect(normaliseName('a\ud800')).toEqual({ ok: false });
  });

  it('suggests "Người chơi NNNN" and an avatar from the closed set of 8', () => {
    for (let i = 0; i < 50; i += 1) {
      expect(suggestedName()).toMatch(/^Người chơi \d{4}$/);
      expect(AVATARS).toContain(randomAvatar());
    }
    expect(AVATARS).toHaveLength(8);
  });
});
