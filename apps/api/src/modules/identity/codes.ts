// Invite codes and account MACs (identity spec §3, §4): codes in Crockford base32 from the CSPRNG, read leniently; codes
// and accounts stored only as an HMAC-SHA-256 under the code key (TOHE_IDENTITY_CODE_KEY), so a database dump alone
// yields no usable code and joins no profile to an account at the provider.
import { createHmac, randomInt } from 'node:crypto';

// Crockford's base32: no I, L, O or U.
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const CANONICAL = /^[0-9A-HJKMNP-TV-Z]+$/;

export type CodeKind = 'invite';

// 100 bits for an invite (§3).
export const CODE_LENGTH: Readonly<Record<CodeKind, number>> = { invite: 20 };
// What a route accepts before reading the code: room for dashes and spaces around 20 characters.
export const CODE_INPUT_MAX_LENGTH = 64;
const GROUP = 5;

// A key that MACs codes and accounts. There is one, id 1 `[A]`; `key_id` on every row lets a rotation add a second live key.
export interface CodeKey {
  readonly id: number;
  readonly key: Buffer;
}

export interface CodeKeys {
  // The key new codes are made under.
  readonly current: CodeKey;
  // Every key a lookup tries (`code_mac = ANY($macs)`), the current one included.
  readonly live: readonly CodeKey[];
}

export function codeKeys(key: Buffer): CodeKeys {
  const current = { id: 1, key };
  return { current, live: [current] };
}

export function newCode(kind: CodeKind): string {
  let code = '';
  for (let i = 0; i < CODE_LENGTH[kind]; i += 1) code += ALPHABET[randomInt(ALPHABET.length)];
  return code;
}

// A code as a person reads it: groups of 5 joined by dashes.
export function formatCode(code: string): string {
  const groups: string[] = [];
  for (let i = 0; i < code.length; i += GROUP) groups.push(code.slice(i, i + GROUP));
  return groups.join('-');
}

// §4, codes on input: upper-cased, I and L read as 1 and O as 0, dashes and spaces stripped, then the length and the
// alphabet checked. Undefined for anything else, before any database read.
export function normaliseCode(input: string, kind: CodeKind): string | undefined {
  const code = input.toUpperCase().replace(/[IL]/g, '1').replace(/O/g, '0').replace(/[-\s]/g, '');
  if (code.length !== CODE_LENGTH[kind] || !CANONICAL.test(code)) return undefined;
  return code;
}

// Each field as a 4-byte big-endian length, then its UTF-8 bytes, so no two field lists give the same input (§3).
export function lengthPrefixed(fields: readonly string[]): Buffer {
  const parts: Buffer[] = [];
  for (const field of fields) {
    const bytes = Buffer.from(field, 'utf8');
    const length = Buffer.alloc(4);
    length.writeUInt32BE(bytes.length);
    parts.push(length, bytes);
  }
  return Buffer.concat(parts);
}

export function codeMac(key: CodeKey, kind: CodeKind, code: string): Buffer {
  return createHmac('sha256', key.key)
    .update(lengthPrefixed([kind, code]))
    .digest();
}

// The MACs of a canonical code under every live key, for `code_mac = ANY($macs)`.
export function liveMacs(keys: CodeKeys, kind: CodeKind, code: string): Buffer[] {
  return keys.live.map((key) => codeMac(key, kind, code));
}

// The account of a sign-in (§3): HMAC over ("account", issuer, subject), so the plain subject is never stored.
export function accountMac(key: CodeKey, issuer: string, subject: string): Buffer {
  return createHmac('sha256', key.key)
    .update(lengthPrefixed(['account', issuer, subject]))
    .digest();
}

// The MACs of an account under every live key, for `account_mac = ANY($macs)`.
export function liveAccountMacs(keys: CodeKeys, issuer: string, subject: string): Buffer[] {
  return keys.live.map((key) => accountMac(key, issuer, subject));
}
