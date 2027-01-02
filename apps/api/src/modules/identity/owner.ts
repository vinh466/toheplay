// The owner's commands (identity spec §4.6; packet K8b, B4). The logic lives here; src/identity-cli.ts only parses
// arguments, prints, and refuses to make a code unless stdout is a terminal. Each command logs one line naming what it
// did, never a code.
import { type Clock, systemClock } from '../../platform/clock.ts';
import type { Database } from '../../platform/db.ts';
import type { Logger } from '../../platform/logger.ts';
import { codeKeys } from './codes.ts';
import { identityDb } from './db.ts';
import { isUuidV4 } from './ids.ts';
import { type CreatedInvite, INVITE_MAX_USES, insertInvite } from './invites.ts';
import { LIMITER_TABLE, REDEEM_KEY_PREFIX } from './limiter.ts';
import { parseUsername } from './usernames.ts';

export const INVITE_LABEL_MAX_LENGTH = 64;

export interface OwnerCommandsDependencies {
  readonly db: Database;
  readonly logger: Logger;
  // TOHE_IDENTITY_CODE_KEY, decoded.
  readonly codeKey: Buffer;
  readonly clock?: Clock;
}

export interface LiveInvite {
  readonly id: string;
  readonly label: string | null;
  readonly createdAt: Date;
  readonly expiresAt: Date;
  // How many new people came in by it, and how many may.
  readonly uses: number;
  readonly maxUses: number;
}

export interface SignedOut {
  readonly profileId: string;
  readonly devices: number;
}

export class OwnerCommandError extends Error {
  override name = 'OwnerCommandError';
}

export interface OwnerCommands {
  // `invite create [--label <text>] [--uses <n>]`: for one new person unless `uses` says more.
  createInvite(options?: {
    readonly label?: string | undefined;
    readonly uses?: number | undefined;
  }): Promise<CreatedInvite>;
  // `invite list`: the codes not yet used up, revoked or expired, oldest first.
  listInvites(): Promise<LiveInvite[]>;
  // `invite revoke <id>`: false when no live code has that id.
  revokeInvite(id: string): Promise<boolean>;
  // `invite allow <username>` and `invite deny <username>`: whether that player may make invites in the hub (ADR-0022);
  // false when no profile has that username.
  setCanInvite(username: string, canInvite: boolean): Promise<boolean>;
  // `signout <username>`: every device holding the profile, in one transaction; undefined when no profile has that
  // username. The person signs in again (§4.6).
  signout(username: string): Promise<SignedOut | undefined>;
  // `limits reset`: deletes the rows of the redemption buckets (`redeem:%`); returns how many.
  resetLimits(): Promise<number>;
}

export function createOwnerCommands(deps: OwnerCommandsDependencies): OwnerCommands {
  const db = identityDb(deps.db);
  const keys = codeKeys(deps.codeKey);
  const clock = deps.clock ?? systemClock;
  const { logger } = deps;

  async function profileByUsername(username: string) {
    const parsed = parseUsername(username);
    if (parsed === undefined) return undefined;
    return db.selectFrom('profiles').select(['id']).where('username', '=', parsed).executeTakeFirst();
  }

  return {
    async createInvite(options = {}) {
      const label = options.label ?? null;
      if (label !== null && label.length > INVITE_LABEL_MAX_LENGTH) {
        throw new OwnerCommandError(`a label has at most ${INVITE_LABEL_MAX_LENGTH} characters`);
      }
      const uses = options.uses ?? 1;
      if (!Number.isInteger(uses) || uses < 1 || uses > INVITE_MAX_USES) {
        throw new OwnerCommandError(`an invite lets in 1 to ${INVITE_MAX_USES} new people`);
      }
      const invite = await insertInvite(db, keys, clock(), label, uses);
      logger.info({ inviteId: invite.id, expiresAt: invite.expiresAt, uses }, 'identity: invite created');
      return invite;
    },

    async listInvites() {
      const now = clock();
      const rows = await db
        .selectFrom('invite_codes')
        .select(['id', 'label', 'created_at', 'expires_at', 'uses', 'max_uses'])
        .where('consumed_at', 'is', null)
        .where('revoked_at', 'is', null)
        .where('expires_at', '>', now)
        .orderBy('created_at')
        .orderBy('id')
        .execute();
      logger.info({ live: rows.length }, 'identity: invites listed');
      return rows.map((row) => ({
        id: row.id,
        label: row.label,
        createdAt: row.created_at,
        expiresAt: row.expires_at,
        uses: row.uses,
        maxUses: row.max_uses,
      }));
    },

    async revokeInvite(id) {
      if (!isUuidV4(id)) return false;
      const now = clock();
      const revoked = await db
        .updateTable('invite_codes')
        .set({ revoked_at: now })
        .where('id', '=', id.toLowerCase())
        .where('consumed_at', 'is', null)
        .where('revoked_at', 'is', null)
        .where('expires_at', '>', now)
        .returning(['id'])
        .executeTakeFirst();
      logger.info({ inviteId: id, revoked: revoked !== undefined }, 'identity: invite revoke');
      return revoked !== undefined;
    },

    async setCanInvite(username, canInvite) {
      const parsed = parseUsername(username);
      if (parsed === undefined) return false;
      const changed = await db
        .updateTable('profiles')
        .set({ can_invite: canInvite })
        .where('username', '=', parsed)
        .returning(['id'])
        .executeTakeFirst();
      if (changed !== undefined) logger.info({ profileId: changed.id, canInvite }, 'identity: who may invite');
      return changed !== undefined;
    },

    async signout(username) {
      const profile = await profileByUsername(username);
      if (profile === undefined) return undefined;
      const result = await db.transaction().execute(async (tx) => {
        // Lock order (context.ts): the profile first, FOR UPDATE, so a sign-in putting it on a device either commits
        // before (and its device is deleted here) or waits and then adds its device after.
        const locked = await tx
          .selectFrom('profiles')
          .select(['id'])
          .where('id', '=', profile.id)
          .forUpdate()
          .executeTakeFirst();
        if (locked === undefined) return undefined;
        const devices = await tx.deleteFrom('devices').where('profile_id', '=', profile.id).executeTakeFirst();
        return { profileId: profile.id, devices: Number(devices.numDeletedRows) };
      });
      if (result !== undefined) logger.info(result, 'identity: profile signed out of every device');
      return result;
    },

    async resetLimits() {
      const result = await db
        .deleteFrom(LIMITER_TABLE)
        .where((eb) => eb.fn<boolean>('starts_with', [eb.ref('key'), eb.val(REDEEM_KEY_PREFIX)]))
        .executeTakeFirst();
      const deleted = Number(result.numDeletedRows);
      logger.info({ deleted }, 'identity: redemption limits reset');
      return deleted;
    },
  };
}
