// Devices and the device credential (identity spec §3.1, §4.2, §4.4, §5): who a request is, the resolver other modules
// call, `getMe`, and putting a profile on a device inside a redemption's transaction.
import { randomUUID } from 'node:crypto';
import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { Transaction } from 'kysely';
import { readHostCookie, setHostCookie } from '../../platform/http.ts';
import type { IdentityContext, ProfileView } from './context.ts';
import { DAY_MS } from './context.ts';
import { DEVICE_COOKIE, DEVICE_COOKIE_MAX_AGE_SECONDS, newCredential, tokenHash } from './credential.ts';
import type { IdentityTables } from './db.ts';
import { isUuidV4 } from './ids.ts';

// last_seen_at and last_used_at are written at most once per this interval (§3.1, §3.2).
const TOUCH_INTERVAL_MS = DAY_MS;

// The device of a request: its row and the profile it holds.
export interface Device {
  readonly id: string;
  readonly profileId: string;
  // The hash of the credential the request carried; a switch replaces it only if it is still this one.
  readonly credentialHash: Buffer;
}

// What the resolver hands another module: the profile a request may act on, and the device it came through.
export interface ResolvedProfile {
  readonly profileId: string;
  readonly deviceId: string;
}

function notFound(): HTTPException {
  return new HTTPException(404, { message: 'not_found' });
}

// The device of the request's `__Host-tohe_dev` cookie, or undefined without a valid one. Marks the device as seen at
// most once per 24 h and, when it does, sets the cookie again with a fresh Max-Age (§4.2, §5.2). This bookkeeping may
// happen on any request, a GET included (§5.3). A device deleted between the read and the touch counts as none.
export async function authenticate(ctx: IdentityContext, c: Context): Promise<Device | undefined> {
  const credential = readHostCookie(c, DEVICE_COOKIE);
  const hash = tokenHash(credential);
  if (credential === undefined || hash === undefined) return undefined;
  const { db, clock } = ctx;
  const device = await db
    .selectFrom('devices')
    .select(['id', 'profile_id', 'last_seen_at'])
    .where('credential_hash', '=', hash)
    .executeTakeFirst();
  if (device === undefined) return undefined;
  const found: Device = { id: device.id, profileId: device.profile_id, credentialHash: hash };
  const now = clock();
  const due = new Date(now.getTime() - TOUCH_INTERVAL_MS);
  if (device.last_seen_at >= due) return found;
  const touched = await db
    .updateTable('devices')
    .set({ last_seen_at: now })
    .where('id', '=', device.id)
    .where('credential_hash', '=', hash)
    .where('last_seen_at', '<', due)
    .returning(['profile_id'])
    .executeTakeFirst();
  if (touched === undefined) {
    // Touched by a concurrent request (the row is still there), or deleted or given a new credential meanwhile.
    const still = await db
      .selectFrom('devices')
      .select(['profile_id'])
      .where('id', '=', device.id)
      .where('credential_hash', '=', hash)
      .executeTakeFirst();
    return still === undefined ? undefined : { ...found, profileId: still.profile_id };
  }
  setHostCookie(c, DEVICE_COOKIE, credential, DEVICE_COOKIE_MAX_AGE_SECONDS);
  return { ...found, profileId: touched.profile_id };
}

// Marks a profile as used, at most once per 24 h (§3.2, §4.2).
async function touchProfile(ctx: IdentityContext, profileId: string): Promise<void> {
  const now = ctx.clock();
  await ctx.db
    .updateTable('profiles')
    .set({ last_used_at: now })
    .where('id', '=', profileId)
    .where('last_used_at', '<', new Date(now.getTime() - TOUCH_INTERVAL_MS))
    .execute();
}

// The resolver (§4.2 step 1): the profile `profileId` when this request's device holds it, otherwise 404 not_found,
// the same for a malformed id, a missing profile, another profile, and no or a forged cookie. It is also the request's
// proof of use (step 2).
export async function resolveProfile(ctx: IdentityContext, c: Context, profileId: string): Promise<ResolvedProfile> {
  if (!isUuidV4(profileId)) throw notFound();
  const device = await authenticate(ctx, c);
  if (device === undefined || device.profileId !== profileId.toLowerCase()) throw notFound();
  await touchProfile(ctx, device.profileId);
  return { profileId: device.profileId, deviceId: device.id };
}

// getMe (§4.2 step 3): the device's profile, with the same bookkeeping; undefined without a valid device.
export async function getMe(ctx: IdentityContext, c: Context): Promise<ProfileView | undefined> {
  const device = await authenticate(ctx, c);
  if (device === undefined) return undefined;
  const profile = await ctx.db
    .selectFrom('profiles')
    .select(['id', 'username', 'avatar'])
    .where('id', '=', device.profileId)
    .executeTakeFirst();
  if (profile === undefined) return undefined;
  await touchProfile(ctx, profile.id);
  return { profileId: profile.id, username: profile.username, avatar: profile.avatar };
}

// A device credential issued inside a transaction; the cookie is set only after it commits (setDeviceCookie).
export interface IssuedDevice {
  readonly deviceId: string;
  readonly credential: string;
}

// Inside a redemption's transaction: puts `profileId` on the request's device with a new credential (the switch of
// §4.4, one UPDATE under the row's lock, B8), or on a new device row when the request had no valid device or its
// credential changed meanwhile. The old credential stops working at once; the server never adopts a credential the
// client brings (§5.1).
export async function takeProfile(
  tx: Transaction<IdentityTables>,
  now: Date,
  device: Device | undefined,
  profileId: string,
): Promise<IssuedDevice> {
  const credential = newCredential();
  const hash = tokenHash(credential);
  if (hash === undefined) throw new Error('identity: a new credential failed its own format check');
  if (device !== undefined) {
    const switched = await tx
      .updateTable('devices')
      .set({ profile_id: profileId, credential_hash: hash, last_seen_at: now })
      .where('id', '=', device.id)
      .where('credential_hash', '=', device.credentialHash)
      .returning(['id'])
      .executeTakeFirst();
    if (switched !== undefined) return { deviceId: switched.id, credential };
  }
  const id = randomUUID();
  await tx
    .insertInto('devices')
    .values({ id, credential_hash: hash, profile_id: profileId, created_at: now, last_seen_at: now })
    .execute();
  return { deviceId: id, credential };
}

// Gives an existing device row a new credential, if it still holds `profileId` (the replay of §4.1 step 6).
export async function renewCredential(
  tx: Transaction<IdentityTables>,
  now: Date,
  deviceId: string,
  profileId: string,
): Promise<IssuedDevice | undefined> {
  const credential = newCredential();
  const hash = tokenHash(credential);
  if (hash === undefined) throw new Error('identity: a new credential failed its own format check');
  const renewed = await tx
    .updateTable('devices')
    .set({ credential_hash: hash, last_seen_at: now })
    .where('id', '=', deviceId)
    .where('profile_id', '=', profileId)
    .returning(['id'])
    .executeTakeFirst();
  return renewed === undefined ? undefined : { deviceId, credential };
}

export function setDeviceCookie(c: Context, credential: string): void {
  setHostCookie(c, DEVICE_COOKIE, credential, DEVICE_COOKIE_MAX_AGE_SECONDS);
}
