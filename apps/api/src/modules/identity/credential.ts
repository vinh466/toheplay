// The device credential (identity spec §5.1, §5.2): 32 bytes from the CSPRNG, sent as base64url in the cookie
// __Host-tohe_dev, stored only as its SHA-256.
import { createHash, randomBytes } from 'node:crypto';

export const DEVICE_COOKIE = 'tohe_dev'; // set as __Host-tohe_dev by setHostCookie
export const DEVICE_COOKIE_MAX_AGE_SECONDS = 90 * 86_400;

const CREDENTIAL_FORMAT = /^[A-Za-z0-9_-]{43}$/;

export function newCredential(): string {
  return randomBytes(32).toString('base64url');
}

// The SHA-256 of a well-formed credential, or undefined for anything else (checked before any database read).
export function credentialHash(credential: string | undefined): Buffer | undefined {
  if (credential === undefined || !CREDENTIAL_FORMAT.test(credential)) return undefined;
  return createHash('sha256').update(credential, 'utf8').digest();
}
