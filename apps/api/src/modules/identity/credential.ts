// The device credential (identity spec §5.1, §5.2): 32 bytes from the CSPRNG, sent as base64url in the cookie
// __Host-tohe_dev, stored only as its SHA-256. The redemption nonce of §4.1 has the same form and is stored the same
// way.
import { createHash, randomBytes } from 'node:crypto';

export const DEVICE_COOKIE = 'tohe_dev'; // set as __Host-tohe_dev by setHostCookie
export const DEVICE_COOKIE_MAX_AGE_SECONDS = 90 * 86_400;

// 32 bytes in base64url, no padding.
export const TOKEN_PATTERN = '^[A-Za-z0-9_-]{43}$';
const TOKEN_FORMAT = new RegExp(TOKEN_PATTERN);

export function newCredential(): string {
  return randomBytes(32).toString('base64url');
}

// The SHA-256 of a well-formed credential or nonce, or undefined for anything else (checked before any database read).
export function tokenHash(token: string | undefined): Buffer | undefined {
  if (token === undefined || !TOKEN_FORMAT.test(token)) return undefined;
  return createHash('sha256').update(token, 'utf8').digest();
}
