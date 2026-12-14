// Invite and link codes (identity spec §3, §4): Crockford base32, lenient input, length-prefixed MACs.
import { createHmac, randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  codeKeys,
  codeMac,
  formatCode,
  lengthPrefixed,
  liveMacs,
  newCode,
  normaliseCode,
} from '../src/modules/identity/codes.ts';

describe('codes', () => {
  it('draws 20 characters for an invite and 10 for a link code, from Crockford base32', () => {
    for (let i = 0; i < 50; i += 1) {
      expect(newCode('invite')).toMatch(/^[0-9A-HJKMNP-TV-Z]{20}$/);
      expect(newCode('link')).toMatch(/^[0-9A-HJKMNP-TV-Z]{10}$/);
    }
    expect(formatCode('ABCDEFGHJKMNPQRSTVWX')).toBe('ABCDE-FGHJK-MNPQR-STVWX');
    expect(formatCode('ABCDEFGHJK')).toBe('ABCDE-FGHJK');
  });

  it('reads input upper-cased, I and L as 1, O as 0, without dashes and spaces, then checks the length', () => {
    expect(normaliseCode('abcde-fghjk', 'link')).toBe('ABCDEFGHJK');
    expect(normaliseCode(' iLoo1 - 23456 ', 'link')).toBe('11001' + '23456');
    expect(normaliseCode('ABCDE FGHJK MNPQR STVWX', 'invite')).toBe('ABCDEFGHJKMNPQRSTVWX');
    expect(normaliseCode('ABCDEFGHJK', 'invite')).toBeUndefined();
    expect(normaliseCode('ABCDEFGHJKM', 'link')).toBeUndefined();
    // U is not in Crockford's alphabet; neither is punctuation.
    expect(normaliseCode('ABCDEFGHJU', 'link')).toBeUndefined();
    expect(normaliseCode('ABCDEFGHJ!', 'link')).toBeUndefined();
  });

  it('MACs the length-prefixed (kind, code) under the key, so kinds and keys never collide', () => {
    expect(lengthPrefixed(['ab', 'c'])).toEqual(Buffer.from([0, 0, 0, 2, 0x61, 0x62, 0, 0, 0, 1, 0x63]));
    expect(lengthPrefixed(['a', 'bc'])).not.toEqual(lengthPrefixed(['ab', 'c']));
    const key = randomBytes(32);
    const keys = codeKeys(key);
    const mac = codeMac(keys.current, 'link', 'ABCDEFGHJK');
    expect(mac).toEqual(
      createHmac('sha256', key)
        .update(lengthPrefixed(['link', 'ABCDEFGHJK']))
        .digest(),
    );
    expect(mac).toHaveLength(32);
    expect(codeMac(keys.current, 'invite', 'ABCDEFGHJK')).not.toEqual(mac);
    expect(codeMac(codeKeys(randomBytes(32)).current, 'link', 'ABCDEFGHJK')).not.toEqual(mac);
    expect(keys.current.id).toBe(1);
    expect(liveMacs(keys, 'link', 'ABCDEFGHJK')).toEqual([mac]);
  });
});
