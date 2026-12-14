// The identity module's tables (identity spec §3.1 to §3.4, §3.6, §3.8; the outbox of platform/outbox.ts), written by
// hand next to the migrations that make them.
import type { ColumnType, Generated, Kysely } from 'kysely';
import type { Database } from '../../platform/db.ts';
import { schemaName } from '../../platform/schemas.ts';

// The module's name, which names its outbox's events ('identity.<event>'), and its schema, `tohe_identity` (ADR-0011).
export const IDENTITY_MODULE = 'identity';
export const IDENTITY_SCHEMA = schemaName(IDENTITY_MODULE);

type Timestamp = ColumnType<Date, Date, Date>;

export interface DevicesTable {
  id: string;
  credential_hash: Buffer;
  profile_id: string;
  created_at: Timestamp;
  last_seen_at: Timestamp;
}

export interface ProfilesTable {
  id: string;
  username: string;
  avatar: string;
  created_at: Timestamp;
  last_used_at: Timestamp;
}

export interface InviteCodesTable {
  id: string;
  code_mac: Buffer;
  key_id: number;
  label: string | null;
  created_at: Timestamp;
  expires_at: Timestamp;
  consumed_at: Timestamp | null;
  consumed_profile_id: string | null;
  consumed_device_id: string | null;
  redeem_nonce_hash: Buffer | null;
  revoked_at: Timestamp | null;
}

export type LinkCodeIssuer = 'device' | 'owner';

export interface LinkCodesTable {
  id: string;
  profile_id: string;
  issuer: LinkCodeIssuer;
  code_mac: Buffer;
  key_id: number;
  created_at: Timestamp;
  expires_at: Timestamp;
  consumed_at: Timestamp | null;
}

export interface RetiredIdsTable {
  kind: 'profile_id';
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
  invite_codes: InviteCodesTable;
  link_codes: LinkCodesTable;
  retired_ids: RetiredIdsTable;
  rate_limits: RateLimitsTable;
  outbox: OutboxTable;
};

export type IdentityDb = Kysely<IdentityTables>;

export function identityDb(db: Database): IdentityDb {
  return db.withSchema(IDENTITY_SCHEMA).withTables<IdentityTables>();
}
