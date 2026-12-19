// Invite codes and account MACs (identity spec §3, §4): Crockford base32, lenient input, length-prefixed MACs.
import { createHmac, randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  accountMac,
  codeKeys,
  codeMac,
  formatCode,
  lengthPrefixed,
  liveAccountMacs,
  liveMacs,
  newCode,
  normaliseCode,
} from '../src/modules/identity/codes.ts';

describe('codes', () => {
  it('draws 20 characters for an invite, from Crockford base32', () => {
    for (let i = 0; i < 50; i += 1) expect(newCode('invite')).toMatch(/^[0-9A-HJKMNP-TV-Z]{20}$/);
    expect(formatCode('ABCDEFGHJKMNPQRSTVWX')).toBe('ABCDE-FGHJK-MNPQR-STVWX');
  });

  it('reads input upper-cased, I and L as 1, O as 0, without dashes and spaces, then checks the length', () => {
    expect(normaliseCode('abcde-fghjk-mnpqr-stvwx', 'invite')).toBe('ABCDEFGHJKMNPQRSTVWX');
    expect(normaliseCode(' iLoo1 - 23456-ABCDE FGHJK ', 'invite')).toBe('11001' + '23456' + 'ABCDEFGHJK');
    expect(normaliseCode('ABCDEFGHJK', 'invite')).toBeUndefined();
    expect(normaliseCode('ABCDEFGHJKMNPQRSTVWXY', 'invite')).toBeUndefined();
    // U is not in Crockford's alphabet; neither is punctuation.
    expect(normaliseCode('ABCDEFGHJKMNPQRSTVWU', 'invite')).toBeUndefined();
    expect(normaliseCode('ABCDEFGHJKMNPQRSTVW!', 'invite')).toBeUndefined();
  });

  it('MACs the length-prefixed (kind, code) under the key, so keys never collide', () => {
    expect(lengthPrefixed(['ab', 'c'])).toEqual(Buffer.from([0, 0, 0, 2, 0x61, 0x62, 0, 0, 0, 1, 0x63]));
    expect(lengthPrefixed(['a', 'bc'])).not.toEqual(lengthPrefixed(['ab', 'c']));
    const key = randomBytes(32);
    const keys = codeKeys(key);
    const code = 'ABCDEFGHJKMNPQRSTVWX';
    const mac = codeMac(keys.current, 'invite', code);
    expect(mac).toEqual(
      createHmac('sha256', key)
        .update(lengthPrefixed(['invite', code]))
        .digest(),
    );
    expect(mac).toHaveLength(32);
    expect(codeMac(codeKeys(randomBytes(32)).current, 'invite', code)).not.toEqual(mac);
    expect(keys.current.id).toBe(1);
    expect(liveMacs(keys, 'invite', code)).toEqual([mac]);
  });

  it('MACs an account over ("account", issuer, subject), apart from codes and from other issuers', () => {
    const key = randomBytes(32);
    const keys = codeKeys(key);
    const mac = accountMac(keys.current, 'https://accounts.google.com', '1234');
    expect(mac).toEqual(
      createHmac('sha256', key)
        .update(lengthPrefixed(['account', 'https://accounts.google.com', '1234']))
        .digest(),
    );
    expect(accountMac(keys.current, 'https://other.example', '1234')).not.toEqual(mac);
    expect(accountMac(keys.current, 'https://accounts.google.com', '12345')).not.toEqual(mac);
    expect(liveAccountMacs(keys, 'https://accounts.google.com', '1234')).toEqual([mac]);
  });
});
