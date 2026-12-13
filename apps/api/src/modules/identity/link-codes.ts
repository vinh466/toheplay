// Link codes (identity spec §4.3, §4.4): a device holding a profile issues one, another device redeems it and takes the
// profile. The owner's recovery code (§4.6 `recover`) is the same row with issuer `owner`.
import { randomUUID } from 'node:crypto';
import type { Context } from 'hono';
import type { Transaction } from 'kysely';
import { type CodeKeys, codeMac, formatCode, liveMacs, newCode } from './codes.ts';
import {
  DAY_MS,
  type IdentityContext,
  type Limited,
  MINUTE_MS,
  type ProfileView,
  type Unavailable,
} from './context.ts';
import type { IdentityTables, LinkCodeIssuer } from './db.ts';
import { authenticate, setDeviceCookie, takeProfile } from './devices.ts';
import { giveBack, limitOrUnavailable, takeRedemptionPoints } from './redemption.ts';

// How long a code lives: 10 minutes from a device [v1 L390], 7 days from the owner `[A]` (§3.4).
export const LINK_CODE_LIFETIME_MS: Readonly<Record<LinkCodeIssuer, number>> = {
  device: 10 * MINUTE_MS,
  owner: 7 * DAY_MS,
};

export interface IssuedLinkCode {
  readonly id: string;
  // As a person reads it, two groups of 5 (codes.ts formatCode). Shown once; only its MAC is stored.
  readonly code: string;
  readonly expiresAt: Date;
}

// Inside `tx`: makes a code of `issuer` for `profileId` and deletes the live one of the same issuer, so there is at
// most one (§3.4).
export async function issueLinkCode(
  tx: Transaction<IdentityTables>,
  keys: CodeKeys,
  now: Date,
  profileId: string,
  issuer: LinkCodeIssuer,
): Promise<IssuedLinkCode> {
  await tx
    .deleteFrom('link_codes')
    .where('profile_id', '=', profileId)
    .where('issuer', '=', issuer)
    .where('consumed_at', 'is', null)
    .where('expires_at', '>', now)
    .execute();
  const code = newCode('link');
  const id = randomUUID();
  const expiresAt = new Date(now.getTime() + LINK_CODE_LIFETIME_MS[issuer]);
  await tx
    .insertInto('link_codes')
    .values({
      id,
      profile_id: profileId,
      issuer,
      code_mac: codeMac(keys.current, 'link', code),
      key_id: keys.current.id,
      created_at: now,
      expires_at: expiresAt,
    })
    .execute();
  return { id, code: formatCode(code), expiresAt };
}

export type CreateLinkCodeOutcome =
  | { readonly kind: 'created'; readonly code: string; readonly expiresAt: Date }
  | { readonly kind: 'not_found' }
  | Limited
  | Unavailable;

// createLinkCode (§4.3 step 1): a code for the device's own profile, limited per profile.
export async function createLinkCode(ctx: IdentityContext, c: Context): Promise<CreateLinkCodeOutcome> {
  const device = await authenticate(ctx, c);
  if (device === undefined) return { kind: 'not_found' };
  const limit = await limitOrUnavailable(ctx, ctx.limiters.linkIssue, device.profileId, 'a link code');
  if (limit !== undefined) return limit;
  const issued = await ctx.db.transaction().execute(async (tx) => {
    // The profile cannot be deleted while its code is written.
    const profile = await tx
      .selectFrom('profiles')
      .select(['id'])
      .where('id', '=', device.profileId)
      .forKeyShare()
      .executeTakeFirst();
    if (profile === undefined) return undefined;
    return issueLinkCode(tx, ctx.codeKeys, ctx.clock(), profile.id, 'device');
  });
  if (issued === undefined) return { kind: 'not_found' };
  ctx.logger.info({ profileId: device.profileId, linkCodeId: issued.id }, 'identity: link code issued by a device');
  return { kind: 'created', code: issued.code, expiresAt: issued.expiresAt };
}

export type RedeemLinkCodeOutcome =
  | { readonly kind: 'linked'; readonly profile: ProfileView }
  | { readonly kind: 'invalid_or_expired' }
  | Limited
  | Unavailable;

// redeemLinkCode (§4.3 step 3): the redemption buckets first, then an atomic consume; the device takes the profile
// (§4.4), also when it already holds it, with a new credential. A lost answer is not replayed (step 5).
export async function redeemLinkCode(ctx: IdentityContext, c: Context, code: string): Promise<RedeemLinkCodeOutcome> {
  const device = await authenticate(ctx, c);
  const points = await takeRedemptionPoints(ctx, device);
  if (points.kind !== 'taken') return points;
  const macs = liveMacs(ctx.codeKeys, 'link', code);
  const linked = await ctx.db.transaction().execute(async (tx) => {
    const now = ctx.clock();
    const consumed = await tx
      .updateTable('link_codes')
      .set({ consumed_at: now })
      .where('code_mac', 'in', macs)
      .where('consumed_at', 'is', null)
      .where('expires_at', '>', now)
      .returning(['profile_id'])
      .executeTakeFirst();
    if (consumed === undefined) return undefined;
    // Locked until commit, so a concurrent delete of the profile waits for the new device row, and then removes it too.
    const profile = await tx
      .selectFrom('profiles')
      .select(['id', 'username', 'avatar'])
      .where('id', '=', consumed.profile_id)
      .forKeyShare()
      .executeTakeFirst();
    if (profile === undefined) return undefined;
    const issued = await takeProfile(tx, now, device, profile.id);
    return {
      profile: { profileId: profile.id, username: profile.username, avatar: profile.avatar },
      credential: issued.credential,
    };
  });
  if (linked === undefined) return { kind: 'invalid_or_expired' };
  await giveBack(ctx, points);
  setDeviceCookie(c, linked.credential);
  ctx.logger.info({ profileId: linked.profile.profileId }, 'identity: link code redeemed');
  return { kind: 'linked', profile: linked.profile };
}
