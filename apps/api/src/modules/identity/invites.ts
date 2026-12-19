// Checking a username under an invite (identity spec §4.1, on the hub, step 1). The invite itself is used by a sign-in
// (sign-in.ts).
import type { Context } from 'hono';
import { liveMacs } from './codes.ts';
import type { IdentityContext, Limited, Unavailable } from './context.ts';
import { authenticate } from './devices.ts';
import { giveBack, limitOrUnavailable, takeRedemptionPoints } from './redemption.ts';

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
