// Sign-in and sign-out (identity spec §4.1, §4.3; ADR-0012): `startSignIn` sends the browser to the provider with its
// checks in the `__Host-tohe_signin` cookie; `finishSignIn` takes the redirect's query back from the hub, proves the
// account, and puts its profile on the device, creating the profile when the account has none and an invite came
// with it; `signOut` deletes the request's device.
import { randomUUID } from 'node:crypto';
import type { Context } from 'hono';
import { sql, type Transaction } from 'kysely';
import { z } from 'zod';
import { clearHostCookie, isDeadlock, readHostCookie, setHostCookie } from '../../platform/http.ts';
import { accountMac, liveAccountMacs, liveMacs } from './codes.ts';
import {
  type IdentityContext,
  isUniqueViolation,
  type Limited,
  type ProfileView,
  Refusal,
  type Unavailable,
} from './context.ts';
import { DEVICE_COOKIE } from './credential.ts';
import type { IdentityTables } from './db.ts';
import { authenticate, type Device, setDeviceCookie, takeProfile } from './devices.ts';
import { type Avatar, randomAvatar } from './names.ts';
import { newSignInChecks, type ProvenAccount, type SignInChecks, SignInError } from './oidc.ts';
import { giveBack, limitOrUnavailable, takeRedemptionPoints } from './redemption.ts';

export const SIGNIN_COOKIE = 'tohe_signin'; // set as __Host-tohe_signin by setHostCookie
// One sign-in may take this long at the provider `[A]` (§3.4, §5.2).
export const SIGNIN_COOKIE_MAX_AGE_SECONDS = 600;
// The redirect's query string as the hub sends it back (§4.1, finish).
export const SIGNIN_QUERY_MAX_LENGTH = 2048;

const Checks = z.object({
  s: z.string().min(1).max(128),
  n: z.string().min(1).max(128),
  v: z.string().min(43).max(128),
});

function writeChecks(checks: SignInChecks): string {
  return Buffer.from(JSON.stringify({ s: checks.state, n: checks.nonce, v: checks.codeVerifier }), 'utf8').toString(
    'base64url',
  );
}

function readChecks(value: string | undefined): SignInChecks | undefined {
  if (value === undefined || value.length > 1024 || !/^[A-Za-z0-9_-]+$/.test(value)) return undefined;
  try {
    const parsed = Checks.safeParse(JSON.parse(Buffer.from(value, 'base64url').toString('utf8')));
    return parsed.success ? { state: parsed.data.s, nonce: parsed.data.n, codeVerifier: parsed.data.v } : undefined;
  } catch {
    return undefined;
  }
}

export type StartOutcome = { readonly kind: 'started'; readonly url: string } | Unavailable;

// startSignIn (§4.1, start): new checks in the cookie, the provider's URL in the answer. Writes nothing else.
export async function startSignIn(ctx: IdentityContext, c: Context): Promise<StartOutcome> {
  const checks = newSignInChecks();
  let url: URL;
  try {
    url = await ctx.provider.authorizationUrl(checks);
  } catch (error) {
    if (error instanceof SignInError) return { kind: 'unavailable' };
    throw error;
  }
  setHostCookie(c, SIGNIN_COOKIE, writeChecks(checks), SIGNIN_COOKIE_MAX_AGE_SECONDS);
  return { kind: 'started', url: url.href };
}

export interface InviteInput {
  // Canonical (normaliseCode).
  readonly code: string;
  // Parsed (parseUsername).
  readonly username: string;
  readonly avatar?: Avatar | undefined;
}

export type FinishOutcome =
  | { readonly kind: 'signed_in'; readonly created: boolean; readonly profile: ProfileView }
  | { readonly kind: 'sign_in_failed' }
  | { readonly kind: 'no_profile' }
  | { readonly kind: 'invalid_or_expired' }
  | { readonly kind: 'username_taken' }
  | Limited
  | Unavailable;

// finishSignIn (§4.1, finish, steps 2 to 8). Every answer clears the sign-in cookie.
export async function finishSignIn(
  ctx: IdentityContext,
  c: Context,
  input: { readonly query: string; readonly invite?: InviteInput | undefined },
): Promise<FinishOutcome> {
  const checks = readChecks(readHostCookie(c, SIGNIN_COOKIE));
  clearHostCookie(c, SIGNIN_COOKIE);
  if (checks === undefined) return { kind: 'sign_in_failed' };

  // Step 3: the code grant and the ID token, by the provider.
  let account: ProvenAccount;
  try {
    account = await ctx.provider.finish(input.query, checks);
  } catch (error) {
    if (error instanceof SignInError) return { kind: error.kind === 'failed' ? 'sign_in_failed' : 'unavailable' };
    throw error;
  }

  const device = await authenticate(ctx, c);
  const macs = liveAccountMacs(ctx.codeKeys, account.issuer, account.subject);
  // Step 5: a bound account. Tried again once after step 7.3 finds the account bound by a concurrent sign-in.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const bound = await signInBound(ctx, c, device, account, macs);
    if (bound !== undefined) return bound;
    // Step 6: an unbound account needs an invite.
    if (input.invite === undefined) return { kind: 'no_profile' };
    const created = await createWithInvite(ctx, c, device, account, input.invite);
    if (created === 'account_bound') continue;
    // The same account finishing twice at once: the other sign-in may have consumed this very code, or taken this
    // username, a moment before binding the account. Then this one is step 5 too (§4.1 step 7.3).
    if (created.kind === 'invalid_or_expired' || created.kind === 'username_taken') {
      return (await signInBound(ctx, c, device, account, macs)) ?? created;
    }
    return created;
  }
  ctx.logger.error('identity: an account was bound and unbound twice during one sign-in');
  return { kind: 'unavailable' };
}

// Step 5: when a profile holds the account, the device takes it with a new credential; undefined when none does.
async function signInBound(
  ctx: IdentityContext,
  c: Context,
  device: Device | undefined,
  account: ProvenAccount,
  macs: readonly Buffer[],
): Promise<FinishOutcome | undefined> {
  let signedIn: { profile: ProfileView; credential: string } | undefined;
  try {
    signedIn = await ctx.db.transaction().execute(async (tx) => {
      const now = ctx.clock();
      // Lock order (context.ts): the profile first, FOR KEY SHARE, so a concurrent delete waits or wins outright.
      const profile = await tx
        .selectFrom('profiles')
        .select(['id', 'username', 'avatar', 'account_key_id'])
        .where('account_mac', 'in', macs)
        .forKeyShare()
        .executeTakeFirst();
      if (profile === undefined) return undefined;
      const current = ctx.codeKeys.current;
      if (profile.account_key_id !== current.id) {
        // A rotation: the MAC under the newest key, at this sign-in (§3).
        await tx
          .updateTable('profiles')
          .set({ account_mac: accountMac(current, account.issuer, account.subject), account_key_id: current.id })
          .where('id', '=', profile.id)
          .execute();
      }
      const issued = await takeProfile(tx, now, device, profile.id);
      return {
        profile: { profileId: profile.id, username: profile.username, avatar: profile.avatar },
        credential: issued.credential,
      };
    });
  } catch (error) {
    if (isDeadlock(error)) {
      ctx.logger.warn({ err: error }, 'identity: a sign-in deadlocked, answering 503');
      return { kind: 'unavailable' };
    }
    throw error;
  }
  if (signedIn === undefined) return undefined;
  setDeviceCookie(c, signedIn.credential);
  ctx.logger.info({ profileId: signedIn.profile.profileId }, 'identity: signed in');
  return { kind: 'signed_in', created: false, profile: signedIn.profile };
}

type Created =
  | { readonly kind: 'created'; readonly profile: ProfileView; readonly credential: string }
  | { readonly kind: 'invalid_or_expired' }
  | { readonly kind: 'username_taken'; readonly inviteId: string }
  | { readonly kind: 'account_bound' }
  | { readonly kind: 'retired_id' };

// Step 7: the invite's points, then one transaction that consumes the code, creates the profile bound to the account
// and puts it on the device. 'account_bound' when a concurrent sign-in bound the account first: the caller goes to
// step 5.
async function createWithInvite(
  ctx: IdentityContext,
  c: Context,
  device: Device | undefined,
  account: ProvenAccount,
  invite: InviteInput,
): Promise<FinishOutcome | 'account_bound'> {
  const points = await takeRedemptionPoints(ctx, device);
  if (points.kind !== 'taken') return points;
  const avatar = invite.avatar ?? randomAvatar();
  const codeMacs = liveMacs(ctx.codeKeys, 'invite', invite.code);
  const key = ctx.codeKeys.current;
  const mac = accountMac(key, account.issuer, account.subject);

  let settled: Created = { kind: 'retired_id' };
  // Step 7.2: a new id that was ever retired is drawn again, once `[A]`.
  for (let attempt = 0; attempt < 2 && settled.kind === 'retired_id'; attempt += 1) {
    const profileId = randomUUID();
    try {
      settled = await ctx.db.transaction().execute(async (tx): Promise<Created> => {
        const now = ctx.clock();
        // Step 7.1: one use of the invite. Concurrent sign-ins with one code wait for each other here, so it never lets in
        // more people than it may; the last one uses it up.
        const consumed = await tx
          .updateTable('invite_codes')
          .set({
            uses: sql`uses + 1`,
            consumed_at: sql`case when uses + 1 >= max_uses then ${now}::timestamptz end`,
            consumed_profile_id: sql`case when uses + 1 >= max_uses then ${profileId}::uuid end`,
          })
          .where('code_mac', 'in', codeMacs)
          .where('consumed_at', 'is', null)
          .where('revoked_at', 'is', null)
          .where('expires_at', '>', now)
          .returning(['id'])
          .executeTakeFirst();
        if (consumed === undefined) return { kind: 'invalid_or_expired' };
        // Step 7.3: a username has one owner, an account one profile. Thrown, so the code stays live.
        try {
          await tx
            .insertInto('profiles')
            .values({
              id: profileId,
              username: invite.username,
              avatar,
              account_mac: mac,
              account_key_id: key.id,
              created_at: now,
              last_used_at: now,
            })
            .execute();
        } catch (error) {
          if (isUniqueViolation(error, 'profiles_username_key')) {
            throw new Refusal<Created>({ kind: 'username_taken', inviteId: consumed.id });
          }
          if (isUniqueViolation(error, 'profiles_account_mac_key'))
            throw new Refusal<Created>({ kind: 'account_bound' });
          throw error;
        }
        if (await isRetired(tx, profileId)) throw new Refusal<Created>({ kind: 'retired_id' });
        // Step 7.4: the device, as in step 5.
        const issued = await takeProfile(tx, now, device, profileId);
        return {
          kind: 'created',
          profile: { profileId, username: invite.username, avatar },
          credential: issued.credential,
        };
      });
    } catch (error) {
      if (isDeadlock(error)) {
        // A deadlock proves nothing about the code: the points go back, and the answer is 503 (context.ts).
        await giveBack(ctx, points);
        ctx.logger.warn({ err: error }, 'identity: a sign-in with an invite deadlocked, answering 503');
        return { kind: 'unavailable' };
      }
      if (!(error instanceof Refusal)) throw error;
      settled = error.outcome as Created;
    }
  }

  if (settled.kind === 'invalid_or_expired') return settled;
  // The code was live: the points go back (§6).
  await giveBack(ctx, points);
  switch (settled.kind) {
    case 'created':
      setDeviceCookie(c, settled.credential);
      ctx.logger.info(
        { profileId: settled.profile.profileId },
        'identity: profile created by a sign-in with an invite',
      );
      return { kind: 'signed_in', created: true, profile: settled.profile };
    case 'account_bound':
      return 'account_bound';
    case 'retired_id':
      ctx.logger.error('identity: two new profile ids were both retired');
      return { kind: 'unavailable' };
    case 'username_taken': {
      // Each `username_taken` tells an invited person a username exists: one point of the invite's bucket (§6, §7).
      const limit = await limitOrUnavailable(ctx, ctx.limiters.usernameCheck, settled.inviteId, 'a 409 answer');
      return limit ?? { kind: 'username_taken' };
    }
  }
}

// After the insert, not before: an insert that waited for a concurrent delete of the same id sees its retired_ids row
// here, in a new snapshot.
async function isRetired(tx: Transaction<IdentityTables>, profileId: string): Promise<boolean> {
  const retired = await tx
    .selectFrom('retired_ids')
    .select(['value'])
    .where('kind', '=', 'profile_id')
    .where('value', '=', profileId)
    .executeTakeFirst();
  return retired !== undefined;
}

// signOut (§4.3): deletes the request's device row, if any, and clears its cookie. The profile and its other devices
// stay.
export async function signOut(ctx: IdentityContext, c: Context): Promise<void> {
  const device = await authenticate(ctx, c);
  if (device !== undefined) {
    await ctx.db
      .deleteFrom('devices')
      .where('id', '=', device.id)
      .where('credential_hash', '=', device.credentialHash)
      .execute();
    ctx.logger.info({ profileId: device.profileId }, 'identity: a device signed out');
  }
  clearHostCookie(c, DEVICE_COOKIE);
}
