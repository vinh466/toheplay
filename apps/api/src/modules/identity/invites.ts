// Making an invite, by the owner's command or from the hub (ADR-0022), and checking a username under one (identity spec
// §4.1, on the hub, step 1). The invite itself is used by a sign-in (sign-in.ts).
import { randomUUID } from 'node:crypto';
import type { Context } from 'hono';
import { type CodeKeys, codeMac, formatCode, liveMacs, newCode } from './codes.ts';
import { DAY_MS, type IdentityContext, type Limited, type Unavailable } from './context.ts';
import type { IdentityDb } from './db.ts';
import { authenticate } from './devices.ts';
import { giveBack, limitOrUnavailable, takeRedemptionPoints } from './redemption.ts';

// An invite lives 7 days `[A]` [ADR-0009 §4].
export const INVITE_LIFETIME_MS = 7 * DAY_MS;

// How many new people one invite may let in at most `[A]` [ADR-0025].
export const INVITE_MAX_USES = 20;

export interface CreatedInvite {
  readonly id: string;
  // As a person reads it, four groups of 5. Shown once; only its MAC is stored.
  readonly code: string;
  readonly expiresAt: Date;
  // How many new people it lets in.
  readonly uses: number;
}

export async function insertInvite(
  db: IdentityDb,
  keys: CodeKeys,
  now: Date,
  label: string | null,
  uses: number,
): Promise<CreatedInvite> {
  const code = newCode('invite');
  const id = randomUUID();
  const expiresAt = new Date(now.getTime() + INVITE_LIFETIME_MS);
  await db
    .insertInto('invite_codes')
    .values({
      id,
      code_mac: codeMac(keys.current, 'invite', code),
      key_id: keys.current.id,
      label,
      created_at: now,
      expires_at: expiresAt,
      max_uses: uses,
    })
    .execute();
  return { id, code: formatCode(code), expiresAt, uses };
}

export type CreateInviteOutcome =
  | { readonly kind: 'created'; readonly invite: CreatedInvite }
  | { readonly kind: 'not_found' }
  | { readonly kind: 'not_allowed' }
  | Limited
  | Unavailable;

// createInvite (§4.7): one invite for `uses` new people, by a profile the owner let invite. Its label names who made it,
// so `invite list` tells it from the owner's own.
export async function createInvite(ctx: IdentityContext, c: Context, uses: number): Promise<CreateInviteOutcome> {
  const device = await authenticate(ctx, c);
  if (device === undefined) return { kind: 'not_found' };
  const profile = await ctx.db
    .selectFrom('profiles')
    .select(['id', 'username', 'can_invite'])
    .where('id', '=', device.profileId)
    .executeTakeFirst();
  if (profile === undefined) return { kind: 'not_found' };
  if (!profile.can_invite) return { kind: 'not_allowed' };
  const limit = await limitOrUnavailable(ctx, ctx.limiters.inviteCreate, profile.id, 'an invite');
  if (limit !== undefined) return limit;
  const invite = await insertInvite(ctx.db, ctx.codeKeys, ctx.clock(), `hub: ${profile.username}`, uses);
  ctx.logger.info(
    { inviteId: invite.id, profileId: profile.id, expiresAt: invite.expiresAt, uses },
    'identity: invite created',
  );
  return { kind: 'created', invite };
}

type InvalidOrExpired = { readonly kind: 'invalid_or_expired' };

export type CheckUsernameOutcome =
  | { readonly kind: 'checked'; readonly available: boolean }
  | InvalidOrExpired
  | Limited
  | Unavailable;

// checkUsername (§4.1, on the hub, step 1): spends the redemption buckets like a sign-in with an invite and gives the points back when the code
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
