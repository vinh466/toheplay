// The owner's commands (identity spec §4.6; packet K8b, B4). The logic lives here; src/identity-cli.ts only parses
// arguments, prints, and refuses to make a code unless stdout is a terminal. Each command logs one line naming what it
// did, never a code.
import { randomUUID } from 'node:crypto';
import { type Clock, systemClock } from '../../platform/clock.ts';
import type { Database } from '../../platform/db.ts';
import type { Logger } from '../../platform/logger.ts';
import { codeKeys, codeMac, formatCode, newCode } from './codes.ts';
import { DAY_MS } from './context.ts';
import { identityDb } from './db.ts';
import { isUuidV4 } from './ids.ts';
import { LIMITER_TABLE, REDEEM_KEY_PREFIX } from './limiter.ts';
import { issueLinkCode } from './link-codes.ts';
import { parseUsername } from './usernames.ts';

// An invite lives 7 days `[A]` [ADR-0009 §4].
export const INVITE_LIFETIME_MS = 7 * DAY_MS;
export const INVITE_LABEL_MAX_LENGTH = 64;

export interface OwnerCommandsDependencies {
  readonly db: Database;
  readonly logger: Logger;
  // TOHE_IDENTITY_CODE_KEY, decoded.
  readonly codeKey: Buffer;
  readonly clock?: Clock;
}

export interface CreatedInvite {
  readonly id: string;
  // As a person reads it, four groups of 5. Shown once; only its MAC is stored.
  readonly code: string;
  readonly expiresAt: Date;
}

export interface LiveInvite {
  readonly id: string;
  readonly label: string | null;
  readonly createdAt: Date;
  readonly expiresAt: Date;
}

export interface RecoveryCode {
  readonly profileId: string;
  // Shown once; only its MAC is stored.
  readonly code: string;
  readonly expiresAt: Date;
  // So the owner checks it is the person they mean: a freed username may have a new holder (§2.2).
  readonly profileCreatedAt: Date;
}

export interface SignedOut {
  readonly profileId: string;
  readonly devices: number;
  readonly linkCodes: number;
}

export class OwnerCommandError extends Error {
  override name = 'OwnerCommandError';
}

export interface OwnerCommands {
  // `invite create [--label <text>]`.
  createInvite(options?: { readonly label?: string | undefined }): Promise<CreatedInvite>;
  // `invite list`: the codes not yet consumed, revoked or expired, oldest first.
  listInvites(): Promise<LiveInvite[]>;
  // `invite revoke <id>`: false when no live code has that id.
  revokeInvite(id: string): Promise<boolean>;
  // `recover <username>`: an `owner` link code of 7 days for that profile; undefined when no profile has it.
  recover(username: string): Promise<RecoveryCode | undefined>;
  // `signout <username>`: every device holding the profile and its live link codes, in one transaction; undefined
  // when no profile has that username.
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
    return db.selectFrom('profiles').select(['id', 'created_at']).where('username', '=', parsed).executeTakeFirst();
  }

  return {
    async createInvite(options = {}) {
      const label = options.label ?? null;
      if (label !== null && label.length > INVITE_LABEL_MAX_LENGTH) {
        throw new OwnerCommandError(`a label has at most ${INVITE_LABEL_MAX_LENGTH} characters`);
      }
      const code = newCode('invite');
      const id = randomUUID();
      const now = clock();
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
        })
        .execute();
      logger.info({ inviteId: id, expiresAt }, 'identity: invite created');
      return { id, code: formatCode(code), expiresAt };
    },

    async listInvites() {
      const now = clock();
      const rows = await db
        .selectFrom('invite_codes')
        .select(['id', 'label', 'created_at', 'expires_at'])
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

    async recover(username) {
      const profile = await profileByUsername(username);
      if (profile === undefined) return undefined;
      const issued = await db.transaction().execute(async (tx) => {
        // Lock order (context.ts): the profile first, FOR NO KEY UPDATE, so two recoveries leave one live code.
        const locked = await tx
          .selectFrom('profiles')
          .select(['id'])
          .where('id', '=', profile.id)
          .forNoKeyUpdate()
          .executeTakeFirst();
        if (locked === undefined) return undefined;
        return issueLinkCode(tx, keys, clock(), profile.id, 'owner');
      });
      if (issued === undefined) return undefined;
      logger.info(
        { profileId: profile.id, linkCodeId: issued.id, expiresAt: issued.expiresAt },
        'identity: recovery link code made',
      );
      return {
        profileId: profile.id,
        code: issued.code,
        expiresAt: issued.expiresAt,
        profileCreatedAt: profile.created_at,
      };
    },

    async signout(username) {
      const profile = await profileByUsername(username);
      if (profile === undefined) return undefined;
      const result = await db.transaction().execute(async (tx) => {
        // Lock order (context.ts): the profile first, FOR UPDATE, so a link code being issued or redeemed for it
        // either commits before (and is deleted here) or waits and then finds its device gone.
        const locked = await tx
          .selectFrom('profiles')
          .select(['id'])
          .where('id', '=', profile.id)
          .forUpdate()
          .executeTakeFirst();
        if (locked === undefined) return undefined;
        const devices = await tx.deleteFrom('devices').where('profile_id', '=', profile.id).executeTakeFirst();
        const linkCodes = await tx
          .deleteFrom('link_codes')
          .where('profile_id', '=', profile.id)
          .where('consumed_at', 'is', null)
          .executeTakeFirst();
        return {
          profileId: profile.id,
          devices: Number(devices.numDeletedRows),
          linkCodes: Number(linkCodes.numDeletedRows),
        };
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
