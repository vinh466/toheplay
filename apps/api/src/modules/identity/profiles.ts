// Deleting profiles (identity spec §3.7, §4.5): by the player (`deleteMe`) and by the daily retention job, which also
// removes unseen devices and spent codes. No profile row ever goes by a cascade alone: every path selects the ids,
// writes their `retired_ids` rows and `identity.profile_deleted` events, then deletes, in one transaction.
import type { Context } from 'hono';
import type { Transaction } from 'kysely';
import { clearHostCookie } from '../../platform/http.ts';
import { DAY_MS, HOUR_MS, type IdentityContext } from './context.ts';
import { DEVICE_COOKIE } from './credential.ts';
import type { IdentityTables } from './db.ts';
import { authenticate } from './devices.ts';
import type { ProfileDeletedEvent } from './events.ts';

export const RETENTION_DAYS = 90;
// Codes are kept this long after they expired, were consumed or were revoked (§3.3 `[A]`, §3.4).
export const INVITE_CODE_RETENTION_MS = 30 * DAY_MS;
export const LINK_CODE_RETENTION_MS = HOUR_MS;
const RETENTION_BATCH = 500;

export type DeleteMeOutcome =
  | { readonly kind: 'deleted' }
  | { readonly kind: 'not_found' }
  | { readonly kind: 'username_mismatch' };

// deleteMe (§4.5 step 1): the typed username must equal the profile's. At once, in one transaction: the id retired,
// the event written, the profile deleted with every device holding it and its link codes. The cookie is cleared.
export async function deleteMe(ctx: IdentityContext, c: Context, username: string): Promise<DeleteMeOutcome> {
  const device = await authenticate(ctx, c);
  if (device === undefined) return { kind: 'not_found' };
  const outcome = await ctx.db.transaction().execute(async (tx): Promise<DeleteMeOutcome> => {
    const profile = await tx
      .selectFrom('devices as d')
      .innerJoin('profiles as p', 'p.id', 'd.profile_id')
      .select(['p.id', 'p.username'])
      .where('d.id', '=', device.id)
      .where('d.credential_hash', '=', device.credentialHash)
      .forUpdate('p')
      .executeTakeFirst();
    if (profile === undefined) return { kind: 'not_found' };
    if (profile.username !== username) return { kind: 'username_mismatch' };
    await retireAndDelete(ctx, tx, [profile.id]);
    return { kind: 'deleted' };
  });
  if (outcome.kind === 'deleted') {
    clearHostCookie(c, DEVICE_COOKIE);
    ctx.logger.info({ profileId: device.profileId }, 'identity: profile deleted by its player');
  }
  return outcome;
}

export interface RetentionResult {
  readonly profiles: number;
  readonly devices: number;
  readonly codes: number;
}

// The daily retention of §4.5 step 2: profiles unused for 90 days, each retired with its event, in batches of one
// transaction each; devices unseen for 90 days (no event: no other module keys data by device); invite and link codes
// past their retention.
export async function runRetention(ctx: IdentityContext): Promise<RetentionResult> {
  const { db, clock, logger } = ctx;
  const now = clock();
  const cutoff = new Date(now.getTime() - RETENTION_DAYS * DAY_MS);
  let profiles = 0;
  for (;;) {
    const batch = await db.transaction().execute(async (tx) => {
      const rows = await tx
        .selectFrom('profiles')
        .select(['id'])
        .where('last_used_at', '<', cutoff)
        .orderBy('id')
        .limit(RETENTION_BATCH)
        .forUpdate()
        .skipLocked()
        .execute();
      const ids = rows.map((row) => row.id);
      if (ids.length > 0) await retireAndDelete(ctx, tx, ids);
      return ids.length;
    });
    profiles += batch;
    if (batch < RETENTION_BATCH) break;
  }
  const devices = await db.deleteFrom('devices').where('last_seen_at', '<', cutoff).executeTakeFirst();
  const inviteCutoff = new Date(now.getTime() - INVITE_CODE_RETENTION_MS);
  const invites = await db
    .deleteFrom('invite_codes')
    .where((eb) =>
      eb.or([
        eb('expires_at', '<', inviteCutoff),
        eb('consumed_at', '<', inviteCutoff),
        eb('revoked_at', '<', inviteCutoff),
      ]),
    )
    .executeTakeFirst();
  const linkCutoff = new Date(now.getTime() - LINK_CODE_RETENTION_MS);
  const links = await db
    .deleteFrom('link_codes')
    .where((eb) => eb.or([eb('expires_at', '<', linkCutoff), eb('consumed_at', '<', linkCutoff)]))
    .executeTakeFirst();
  const result = {
    profiles,
    devices: Number(devices.numDeletedRows),
    codes: Number(invites.numDeletedRows) + Number(links.numDeletedRows),
  };
  logger.info({ ...result, cutoff }, 'identity: retention done');
  return result;
}

// Inside `tx`: retire every id, emit identity.profile_deleted for each, then delete the rows; their devices, link
// codes (and, after M0, passkeys) go with them by cascade (§3.7, §3.8).
export async function retireAndDelete(
  ctx: IdentityContext,
  tx: Transaction<IdentityTables>,
  ids: readonly string[],
): Promise<void> {
  const now = ctx.clock();
  await tx
    .insertInto('retired_ids')
    .values(ids.map((value) => ({ kind: 'profile_id' as const, value, retired_at: now })))
    .onConflict((oc) => oc.columns(['kind', 'value']).doNothing())
    .execute();
  for (const profileId of ids) {
    const event: ProfileDeletedEvent = { type: 'identity.profile_deleted', payload: { profileId } };
    await ctx.outbox.emit(tx, event);
  }
  await tx.deleteFrom('profiles').where('id', 'in', ids).execute();
}
