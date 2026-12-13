// The identity module's tables (identity spec §3.1, §3.3, §3.9, §3.11; the outbox of platform/outbox.ts), written by
// hand next to the migrations that make them.
import type { ColumnType, Generated, Kysely } from 'kysely';
import type { Database } from '../../platform/db.ts';

export const IDENTITY_SCHEMA = 'identity';

type Timestamp = ColumnType<Date, Date, Date>;

export interface DevicesTable {
  id: string;
  credential_hash: Buffer;
  created_at: Timestamp;
  last_seen_at: Timestamp;
}

export interface ProfilesTable {
  id: string;
  device_id: string | null;
  account_id: string | null;
  public_id: string | null;
  name: string;
  avatar: string;
  pin_hash: string | null;
  pin_key_id: number | null;
  age_band: string | null;
  created_at: Timestamp;
  last_used_at: Timestamp;
}

export interface RetiredIdsTable {
  kind: 'profile_id' | 'public_id';
  value: string;
  retired_at: Timestamp;
}

// The table rate-limiter-flexible's Postgres store uses; the library reads and writes it, not this module's code.
export interface RateLimitsTable {
  key: string;
  points: number;
  expire: string | null;
}

export interface OutboxTable {
  id: Generated<string>;
  event_id: string;
  type: string;
  payload: unknown;
  subscriber: string;
  created_at: Timestamp;
  attempts: Generated<number>;
  next_attempt_at: Timestamp;
  processed_at: Timestamp | null;
  failed_at: Timestamp | null;
  last_error: string | null;
}

// A type alias, not an interface: withTables() needs an index signature.
export type IdentityTables = {
  devices: DevicesTable;
  profiles: ProfilesTable;
  retired_ids: RetiredIdsTable;
  rate_limits: RateLimitsTable;
  outbox: OutboxTable;
};

export type IdentityDb = Kysely<IdentityTables>;

export function identityDb(db: Database): IdentityDb {
  return db.withSchema(IDENTITY_SCHEMA).withTables<IdentityTables>();
}
