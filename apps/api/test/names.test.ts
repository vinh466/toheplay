// Avatars (identity spec §3.2; K8 I5).
import { describe, expect, it } from 'vitest';
import { AVATARS, randomAvatar } from '../src/modules/identity/names.ts';

describe('avatars', () => {
  it('picks a random avatar from the closed set of 8', () => {
    for (let i = 0; i < 50; i += 1) expect(AVATARS).toContain(randomAvatar());
    expect(AVATARS).toHaveLength(8);
  });
});
