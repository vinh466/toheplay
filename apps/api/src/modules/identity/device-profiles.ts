// Device profiles: flow §4.1 of the identity spec, the device cookie (§5.2), the device-creation limit (§6), the
// profile resolver and the retention job.
import { randomUUID } from 'node:crypto';
import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { Transaction } from 'kysely';
import { ipKey, requestClientIp } from '../../platform/client-ip.ts';
import type { Clock } from '../../platform/clock.ts';
import { readHostCookie, setHostCookie } from '../../platform/http.ts';
import type { Logger } from '../../platform/logger.ts';
import type { Outbox } from '../../platform/outbox.ts';
import { credentialHash, DEVICE_COOKIE, DEVICE_COOKIE_MAX_AGE_SECONDS, newCredential } from './credential.ts';
import type { IdentityDb, IdentityTables } from './db.ts';
import type { ProfileDeletedEvent } from './index.ts';
import type { DeviceCreationLimiter } from './limiter.ts';
import { type Avatar, type NameFilter, normaliseName, randomAvatar, suggestedName } from './names.ts';

export const MAX_PROFILES_PER_DEVICE = 5;
export const RETENTION_DAYS = 90;
// last_seen_at and last_used_at are written at most once per this interval (§3.1, §3.3).
const TOUCH_INTERVAL_MS = 86_400_000;
const RETENTION_BATCH = 500;
const DAY_MS = 86_400_000;

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuidV4(value: string): boolean {
  return UUID_V4.test(value);
}

export interface Device {
  readonly id: string;
}

export interface DeviceProfile {
  readonly profileId: string;
  readonly name: string;
  readonly avatar: string;
}

// What the resolver hands another module: the profile a request may act on, and the device it came through.
export interface ResolvedProfile {
  readonly profileId: string;
  readonly deviceId: string;
}

export type CreateOutcome =
  | { readonly kind: 'created'; readonly profile: DeviceProfile }
  | { readonly kind: 'replayed'; readonly profile: DeviceProfile }
  | { readonly kind: 'invalid_name' }
  | { readonly kind: 'name_refused' }
  | { readonly kind: 'profile_id_taken' }
  | { readonly kind: 'device_full' }
  | { readonly kind: 'limited'; readonly retryAfterSeconds: number }
  | { readonly kind: 'unavailable' };

export interface CreateInput {
  readonly profileId: string;
  readonly name?: string | undefined;
  readonly avatar?: Avatar | undefined;
}

export interface DeviceProfilesDependencies {
  readonly db: IdentityDb;
  readonly logger: Logger;
  readonly clock: Clock;
  readonly outbox: Outbox;
  readonly limiter: DeviceCreationLimiter;
  readonly nameFilter: NameFilter;
  readonly trustedProxyHops: number;
}

// Thrown inside a transaction to roll it back with an answer.
class Refusal extends Error {
  readonly outcome: CreateOutcome;
  constructor(outcome: CreateOutcome) {
    super(outcome.kind);
    this.outcome = outcome;
  }
}

function notFound(): HTTPException {
  return new HTTPException(404, { message: 'not_found' });
}

export class DeviceProfiles {
  readonly #deps: DeviceProfilesDependencies;

  constructor(deps: DeviceProfilesDependencies) {
    this.#deps = deps;
  }

  // The device of the request's cookie, or undefined without a valid one. Marks the device as seen at most once per
  // 24 h and, when it does, sets the cookie again with a fresh Max-Age (§3.1, §5.2).
  async authenticate(c: Context): Promise<Device | undefined> {
    const credential = readHostCookie(c, DEVICE_COOKIE);
    const hash = credentialHash(credential);
    if (credential === undefined || hash === undefined) return undefined;
    const { db, clock } = this.#deps;
    const device = await db.selectFrom('devices').select(['id']).where('credential_hash', '=', hash).executeTakeFirst();
    if (device === undefined) return undefined;
    const now = clock();
    const touched = await db
      .updateTable('devices')
      .set({ last_seen_at: now })
      .where('id', '=', device.id)
      .where('last_seen_at', '<', new Date(now.getTime() - TOUCH_INTERVAL_MS))
      .executeTakeFirst();
    if (touched.numUpdatedRows > 0n) setHostCookie(c, DEVICE_COOKIE, credential, DEVICE_COOKIE_MAX_AGE_SECONDS);
    return { id: device.id };
  }

  // The resolver: the profile `profileId` when this request's device owns it, otherwise 404 not_found (§4.1 step 7),
  // the same for a malformed id, a missing profile, another device's profile, and no or a forged cookie. Marks the
  // profile as used at most once per 24 h (§3.3), and the device as seen (authenticate).
  async resolveProfile(c: Context, profileId: string): Promise<ResolvedProfile> {
    if (!isUuidV4(profileId)) throw notFound();
    const device = await this.authenticate(c);
    if (device === undefined) throw notFound();
    const { db, clock } = this.#deps;
    const id = profileId.toLowerCase();
    const profile = await db
      .selectFrom('profiles')
      .select(['id'])
      .where('id', '=', id)
      .where('device_id', '=', device.id)
      .executeTakeFirst();
    if (profile === undefined) throw notFound();
    const now = clock();
    await db
      .updateTable('profiles')
      .set({ last_used_at: now })
      .where('id', '=', id)
      .where('device_id', '=', device.id)
      .where('last_used_at', '<', new Date(now.getTime() - TOUCH_INTERVAL_MS))
      .execute();
    return { profileId: id, deviceId: device.id };
  }

  // createDeviceProfile (§4.1 steps 2–5).
  async create(c: Context, input: CreateInput): Promise<CreateOutcome> {
    const named = this.#nameAndAvatar(input);
    if ('kind' in named) return named;

    let device = await this.authenticate(c);
    if (device === undefined) {
      const created = await this.#createDevice(c);
      if ('kind' in created) return created;
      device = created;
    }

    const { db, clock } = this.#deps;
    const id = input.profileId.toLowerCase();
    const deviceId = device.id;
    try {
      return await db.transaction().execute(async (tx) => {
        await tx.selectFrom('devices').select(['id']).where('id', '=', deviceId).forUpdate().executeTakeFirstOrThrow();
        const now = clock();
        const inserted = await tx
          .insertInto('profiles')
          .values({
            id,
            device_id: deviceId,
            name: named.name,
            avatar: named.avatar,
            created_at: now,
            last_used_at: now,
          })
          .onConflict((oc) => oc.column('id').doNothing())
          .returning(['id'])
          .executeTakeFirst();

        if (inserted === undefined) {
          // Never re-owned (§4.1 step 4.4): a replay from this device answers as before, anything else is taken.
          const existing = await tx
            .selectFrom('profiles')
            .select(['device_id', 'name', 'avatar'])
            .where('id', '=', id)
            .executeTakeFirst();
          if (existing === undefined || existing.device_id !== deviceId) {
            return { kind: 'profile_id_taken' } as const;
          }
          return {
            kind: 'replayed',
            profile: { profileId: id, name: existing.name, avatar: existing.avatar },
          } as const;
        }

        // Checked after the insert: an insert that waited for a concurrent delete of the same id sees its retired_ids
        // row here, in a new snapshot, and rolls back.
        const retired = await tx
          .selectFrom('retired_ids')
          .select(['value'])
          .where('kind', '=', 'profile_id')
          .where('value', '=', id)
          .executeTakeFirst();
        if (retired !== undefined) throw new Refusal({ kind: 'profile_id_taken' });

        const { count } = await tx
          .selectFrom('profiles')
          .select((eb) => eb.fn.countAll<string>().as('count'))
          .where('device_id', '=', deviceId)
          .executeTakeFirstOrThrow();
        if (Number(count) > MAX_PROFILES_PER_DEVICE) throw new Refusal({ kind: 'device_full' });

        return { kind: 'created', profile: { profileId: id, name: named.name, avatar: named.avatar } } as const;
      });
    } catch (error) {
      if (error instanceof Refusal) return error.outcome;
      throw error;
    }
  }

  // listDeviceProfiles (§4.1 step 8). Without a valid cookie: no profiles, and no device row is created.
  async list(c: Context): Promise<DeviceProfile[]> {
    const device = await this.authenticate(c);
    if (device === undefined) return [];
    const rows = await this.#deps.db
      .selectFrom('profiles')
      .select(['id', 'name', 'avatar'])
      .where('device_id', '=', device.id)
      .orderBy('created_at')
      .orderBy('id')
      .execute();
    return rows.map((row) => ({ profileId: row.id, name: row.name, avatar: row.avatar }));
  }

  // deleteDeviceProfile (§4.1 step 9): at once, its id retired, `identity.profile_deleted` emitted, in one
  // transaction. 404 not_found unless this device owns it.
  async delete(c: Context, profileId: string): Promise<void> {
    if (!isUuidV4(profileId)) throw notFound();
    const device = await this.authenticate(c);
    if (device === undefined) throw notFound();
    const id = profileId.toLowerCase();
    const deviceId = device.id;
    const deleted = await this.#deps.db.transaction().execute(async (tx) => {
      // The device row first, as create does, so a delete and a create of the same id on this device never interleave.
      await tx.selectFrom('devices').select(['id']).where('id', '=', deviceId).forUpdate().executeTakeFirst();
      const profile = await tx
        .selectFrom('profiles')
        .select(['id'])
        .where('id', '=', id)
        .where('device_id', '=', deviceId)
        .forUpdate()
        .executeTakeFirst();
      if (profile === undefined) return false;
      await this.#retireAndDelete(tx, [id]);
      return true;
    });
    if (!deleted) throw notFound();
  }

  // The daily retention of §4.1 step 10: device profiles unused for 90 days, and every profile of a device unseen for
  // 90 days, each retired with its event, in batches of one transaction each; then the devices unseen for 90 days
  // that have no profile left. No row goes by a cascade alone (§3.10).
  async runRetention(): Promise<{ readonly profiles: number; readonly devices: number }> {
    const { db, clock, logger } = this.#deps;
    const now = clock();
    const cutoff = new Date(now.getTime() - RETENTION_DAYS * DAY_MS);
    let profiles = 0;
    for (;;) {
      const batch = await db.transaction().execute(async (tx) => {
        const rows = await tx
          .selectFrom('profiles as p')
          .leftJoin('devices as d', 'd.id', 'p.device_id')
          .select(['p.id'])
          .where('p.device_id', 'is not', null)
          .where((eb) => eb.or([eb('p.last_used_at', '<', cutoff), eb('d.last_seen_at', '<', cutoff)]))
          .orderBy('p.id')
          .limit(RETENTION_BATCH)
          .forUpdate('p')
          .skipLocked()
          .execute();
        const ids = rows.map((row) => row.id);
        if (ids.length > 0) await this.#retireAndDelete(tx, ids);
        return ids.length;
      });
      profiles += batch;
      if (batch < RETENTION_BATCH) break;
    }
    const result = await db
      .deleteFrom('devices')
      .where('last_seen_at', '<', cutoff)
      .where(({ not, exists, selectFrom }) =>
        not(exists(selectFrom('profiles').select('profiles.id').whereRef('profiles.device_id', '=', 'devices.id'))),
      )
      .executeTakeFirst();
    const devices = Number(result.numDeletedRows);
    logger.info({ profiles, devices, cutoff }, 'identity: retention done');
    return { profiles, devices };
  }

  // Inside `tx`: retire every id, emit identity.profile_deleted for each, then delete the rows (§3.10, §3.11).
  async #retireAndDelete(tx: Transaction<IdentityTables>, ids: readonly string[]): Promise<void> {
    const now = this.#deps.clock();
    await tx
      .insertInto('retired_ids')
      .values(ids.map((value) => ({ kind: 'profile_id' as const, value, retired_at: now })))
      .onConflict((oc) => oc.columns(['kind', 'value']).doNothing())
      .execute();
    for (const profileId of ids) {
      const event: ProfileDeletedEvent = { type: 'identity.profile_deleted', payload: { profileId } };
      await this.#deps.outbox.emit(tx, event);
    }
    await tx.deleteFrom('profiles').where('id', 'in', ids).execute();
  }

  // A device row and its cookie, after one point of the per-IP limit (§6, §4.1 step 3).
  async #createDevice(c: Context): Promise<Device | Extract<CreateOutcome, { kind: 'limited' | 'unavailable' }>> {
    const { db, clock, limiter, logger, trustedProxyHops } = this.#deps;
    const outcome = await limiter.consume(ipKey(requestClientIp(c, trustedProxyHops)));
    if (outcome.kind === 'limited') return { kind: 'limited', retryAfterSeconds: outcome.retryAfterSeconds };
    if (outcome.kind === 'unavailable') {
      logger.error({ err: outcome.error }, 'identity: rate-limit store unreachable, refusing device creation');
      return { kind: 'unavailable' };
    }
    const credential = newCredential();
    const hash = credentialHash(credential);
    if (hash === undefined) throw new Error('identity: a new credential failed its own format check');
    const now = clock();
    const id = randomUUID();
    await db.insertInto('devices').values({ id, credential_hash: hash, created_at: now, last_seen_at: now }).execute();
    setHostCookie(c, DEVICE_COOKIE, credential, DEVICE_COOKIE_MAX_AGE_SECONDS);
    return { id };
  }

  // §3.3 names and I5/I6: a given name normalised and filtered; an empty one gets a suggested name.
  #nameAndAvatar(input: CreateInput): { name: string; avatar: Avatar } | Extract<CreateOutcome, { kind: string }> {
    const normalised = normaliseName(input.name ?? '');
    if (!normalised.ok) return { kind: 'invalid_name' };
    if (normalised.name === '') return { name: suggestedName(), avatar: input.avatar ?? randomAvatar() };
    if (!this.#deps.nameFilter.allows(normalised.name)) return { kind: 'name_refused' };
    return { name: normalised.name, avatar: input.avatar ?? randomAvatar() };
  }
}
