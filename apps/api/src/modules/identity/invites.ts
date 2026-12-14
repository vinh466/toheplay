// Entering with an invite (identity spec §4.1): `checkUsername`, `redeemInvite` and the replay of a lost answer.
import { timingSafeEqual } from 'node:crypto';
import type { Context } from 'hono';
import type { Transaction } from 'kysely';
import { isDeadlock } from '../../platform/http.ts';
import { liveMacs } from './codes.ts';
import {
  type IdentityContext,
  isUniqueViolation,
  type Limited,
  MINUTE_MS,
  type ProfileView,
  Refusal,
  type Unavailable,
} from './context.ts';
import { tokenHash } from './credential.ts';
import type { IdentityTables } from './db.ts';
import { authenticate, renewCredential, setDeviceCookie, takeProfile } from './devices.ts';
import { type Avatar, randomAvatar } from './names.ts';
import { giveBack, limitOrUnavailable, takeRedemptionPoints } from './redemption.ts';

// A consumed code answers a replay with the same profile id and nonce for this long `[A]` (§4.1 step 6).
export const REPLAY_WINDOW_MS = 10 * MINUTE_MS;

export interface RedeemInviteInput {
  // Canonical (normaliseCode).
  readonly code: string;
  // Parsed (parseUsername).
  readonly username: string;
  // A UUIDv4.
  readonly profileId: string;
  // 32 bytes, base64url; only its SHA-256 is stored.
  readonly nonce: string;
  readonly avatar?: Avatar | undefined;
}

type InvalidOrExpired = { readonly kind: 'invalid_or_expired' };

export type RedeemInviteOutcome =
  | { readonly kind: 'created'; readonly profile: ProfileView }
  | { readonly kind: 'replayed'; readonly profile: ProfileView }
  | InvalidOrExpired
  | { readonly kind: 'profile_id_taken' }
  | { readonly kind: 'username_taken' }
  | Limited
  | Unavailable;

type Settled =
  | { readonly kind: 'created' | 'replayed'; readonly profile: ProfileView; readonly credential: string }
  | InvalidOrExpired
  | { readonly kind: 'profile_id_taken' | 'username_taken'; readonly inviteId: string };

// redeemInvite (§4.1 steps 3 to 7).
export async function redeemInvite(
  ctx: IdentityContext,
  c: Context,
  input: RedeemInviteInput,
): Promise<RedeemInviteOutcome> {
  const nonceHash = tokenHash(input.nonce);
  if (nonceHash === undefined) throw new Error('identity: redeemInvite needs a well-formed nonce');
  const device = await authenticate(ctx, c);
  const points = await takeRedemptionPoints(ctx, device);
  if (points.kind !== 'taken') return points;

  const profileId = input.profileId.toLowerCase();
  const avatar = input.avatar ?? randomAvatar();
  const macs = liveMacs(ctx.codeKeys, 'invite', input.code);
  let settled: Settled;
  try {
    settled = await ctx.db.transaction().execute(async (tx): Promise<Settled> => {
      const now = ctx.clock();
      // Step 5.1: of two concurrent redeems, exactly one gets the row.
      const consumed = await tx
        .updateTable('invite_codes')
        .set({ consumed_at: now, consumed_profile_id: profileId, redeem_nonce_hash: nonceHash })
        .where('code_mac', 'in', macs)
        .where('consumed_at', 'is', null)
        .where('revoked_at', 'is', null)
        .where('expires_at', '>', now)
        .returning(['id'])
        .executeTakeFirst();
      if (consumed === undefined) return replay(tx, now, macs, profileId, nonceHash);

      // Steps 5.3 and 5.4: a row is never re-owned, and a username has one owner. Thrown, so the code stays live.
      try {
        await tx
          .insertInto('profiles')
          .values({ id: profileId, username: input.username, avatar, created_at: now, last_used_at: now })
          .execute();
      } catch (error) {
        if (isUniqueViolation(error, 'profiles_pkey')) {
          throw new Refusal<Settled>({ kind: 'profile_id_taken', inviteId: consumed.id });
        }
        if (isUniqueViolation(error, 'profiles_username_key')) {
          throw new Refusal<Settled>({ kind: 'username_taken', inviteId: consumed.id });
        }
        throw error;
      }
      // After the insert, not before: an insert that waited for a concurrent delete of the same id sees its
      // retired_ids row here, in a new snapshot.
      const retired = await tx
        .selectFrom('retired_ids')
        .select(['value'])
        .where('kind', '=', 'profile_id')
        .where('value', '=', profileId)
        .executeTakeFirst();
      if (retired !== undefined) throw new Refusal<Settled>({ kind: 'profile_id_taken', inviteId: consumed.id });

      // Step 5.5: the device switches to the new profile, or a new device row holds it; a new credential either way.
      const issued = await takeProfile(tx, now, device, profileId);
      await tx
        .updateTable('invite_codes')
        .set({ consumed_device_id: issued.deviceId })
        .where('id', '=', consumed.id)
        .execute();
      const profile = { profileId, username: input.username, avatar };
      return { kind: 'created', profile, credential: issued.credential };
    });
  } catch (error) {
    if (isDeadlock(error)) {
      // A deadlock proves nothing about the code: the points go back, and the answer is 503 (context.ts, lock order).
      await giveBack(ctx, points);
      ctx.logger.warn({ err: error }, 'identity: an invite redemption deadlocked, answering 503');
      return { kind: 'unavailable' };
    }
    if (!(error instanceof Refusal)) throw error;
    settled = error.outcome as Settled;
  }

  if (settled.kind === 'invalid_or_expired') return settled;
  // The code was live, or the replay valid: the points go back (§6).
  await giveBack(ctx, points);
  switch (settled.kind) {
    case 'created':
    case 'replayed':
      setDeviceCookie(c, settled.credential);
      ctx.logger.info(
        { profileId: settled.profile.profileId, replay: settled.kind === 'replayed' },
        'identity: invite redeemed',
      );
      return { kind: settled.kind, profile: settled.profile };
    case 'profile_id_taken':
    case 'username_taken': {
      // Each `username_taken` tells an invited person a username exists, and each `profile_id_taken` lets a live code
      // be tried again without spending it: one point of the invite's bucket either way (§6, §7), so neither loops.
      const limit = await limitOrUnavailable(ctx, ctx.limiters.usernameCheck, settled.inviteId, 'a 409 answer');
      return limit ?? { kind: settled.kind };
    }
  }
}

// §4.1 step 6: a code consumed less than 10 minutes ago with this profile id and nonce, whose device still holds the
// profile, answers as a success again: that same device row gets a new credential. Anything else is a failed
// redemption (step 5.2).
async function replay(
  tx: Transaction<IdentityTables>,
  now: Date,
  macs: readonly Buffer[],
  profileId: string,
  nonceHash: Buffer,
): Promise<Settled> {
  const invalid: InvalidOrExpired = { kind: 'invalid_or_expired' };
  const row = await tx
    .selectFrom('invite_codes')
    .select(['consumed_at', 'consumed_profile_id', 'consumed_device_id', 'redeem_nonce_hash'])
    .where('code_mac', 'in', macs)
    .where('consumed_at', 'is not', null)
    .forUpdate()
    .executeTakeFirst();
  if (
    row === undefined ||
    row.consumed_at === null ||
    row.consumed_at.getTime() <= now.getTime() - REPLAY_WINDOW_MS ||
    row.consumed_profile_id !== profileId ||
    row.consumed_device_id === null ||
    row.redeem_nonce_hash === null ||
    !timingSafeEqual(row.redeem_nonce_hash, nonceHash)
  ) {
    return invalid;
  }
  const issued = await renewCredential(tx, now, row.consumed_device_id, profileId);
  if (issued === undefined) return invalid;
  const profile = await tx
    .selectFrom('profiles')
    .select(['username', 'avatar'])
    .where('id', '=', profileId)
    .executeTakeFirst();
  if (profile === undefined) return invalid;
  return {
    kind: 'replayed',
    profile: { profileId, username: profile.username, avatar: profile.avatar },
    credential: issued.credential,
  };
}

export type CheckUsernameOutcome =
  | { readonly kind: 'checked'; readonly available: boolean }
  | InvalidOrExpired
  | Limited
  | Unavailable;

// checkUsername (§4.1 step 2): spends the redemption buckets like a redemption and gives the points back when the code
// is live; then one point of `username_check:<invite id>`. It reserves nothing.
export async function checkUsername(
  ctx: IdentityContext,
  c: Context,
  input: { readonly code: string; readonly username: string },
): Promise<CheckUsernameOutcome> {
  const device = await authenticate(ctx, c);
  const points = await takeRedemptionPoints(ctx, device);
  if (points.kind !== 'taken') return points;
  const now = ctx.clock();
  const invite = await ctx.db
    .selectFrom('invite_codes')
    .select(['id'])
    .where('code_mac', 'in', liveMacs(ctx.codeKeys, 'invite', input.code))
    .where('consumed_at', 'is', null)
    .where('revoked_at', 'is', null)
    .where('expires_at', '>', now)
    .executeTakeFirst();
  if (invite === undefined) return { kind: 'invalid_or_expired' };
  await giveBack(ctx, points);
  const limit = await limitOrUnavailable(ctx, ctx.limiters.usernameCheck, invite.id, 'a username check');
  if (limit !== undefined) return limit;
  const taken = await ctx.db
    .selectFrom('profiles')
    .select(['id'])
    .where('username', '=', input.username)
    .executeTakeFirst();
  return { kind: 'checked', available: taken === undefined };
}
