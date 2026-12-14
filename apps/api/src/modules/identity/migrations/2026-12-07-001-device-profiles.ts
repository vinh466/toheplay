// The M0 set of identity spec §3.11: devices, profiles (every column; account_id without its FK and with a temporary
// CHECK until `accounts` exists), retired_ids, the limiter table, and the module's outbox (platform/outbox.ts).
// Merged migrations are never edited: add a new one.
import { type Kysely, sql } from 'kysely';

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    create table tohe_identity.devices (
      id uuid primary key,
      credential_hash bytea not null unique,
      created_at timestamptz not null,
      last_seen_at timestamptz not null,
      constraint devices_credential_hash_length check (octet_length(credential_hash) = 32)
    )`.execute(db);
  await sql`create index devices_last_seen_at on tohe_identity.devices (last_seen_at)`.execute(db);

  await sql`
    create table tohe_identity.profiles (
      id uuid primary key,
      device_id uuid references tohe_identity.devices (id) on delete cascade,
      account_id uuid,
      public_id char(12) unique,
      name text not null,
      avatar text not null,
      pin_hash text,
      pin_key_id smallint,
      age_band text,
      created_at timestamptz not null,
      last_used_at timestamptz not null,
      constraint profiles_one_owner check ((device_id is null) <> (account_id is null)),
      constraint profiles_public_id_needs_account check (public_id is null or account_id is not null),
      constraint profiles_account_needs_public_id check (account_id is null or public_id is not null),
      constraint profiles_name_length check (char_length(name) between 1 and 64),
      -- Temporary: dropped by the migration that creates tohe_identity.accounts and adds the account_id FK (§3.11).
      constraint profiles_no_accounts_yet check (account_id is null)
    )`.execute(db);
  await sql`create index profiles_device_id on tohe_identity.profiles (device_id)`.execute(db);
  await sql`create index profiles_account_id on tohe_identity.profiles (account_id)`.execute(db);
  await sql`
    create index profiles_device_last_used_at on tohe_identity.profiles (last_used_at)
    where device_id is not null`.execute(db);

  await sql`
    create table tohe_identity.retired_ids (
      kind text not null,
      value text not null,
      retired_at timestamptz not null,
      primary key (kind, value),
      constraint retired_ids_kind check (kind in ('profile_id', 'public_id'))
    )`.execute(db);

  // rate-limiter-flexible's Postgres store, created here so the API creates nothing on start: the limiter runs with
  // `tableCreated: true`. The layout is the library's own (RateLimiterPostgres._getCreateTableStmt, 11.7.1).
  await sql`
    create table tohe_identity.rate_limits (
      key varchar(255) primary key,
      points integer not null default 0,
      expire bigint
    )`.execute(db);

  // The outbox shape of platform/outbox.ts.
  await sql`
    create table tohe_identity.outbox (
      id bigint generated always as identity primary key,
      event_id uuid not null,
      type text not null,
      payload jsonb not null,
      subscriber text not null,
      created_at timestamptz not null,
      attempts integer not null default 0,
      next_attempt_at timestamptz not null,
      processed_at timestamptz,
      failed_at timestamptz,
      last_error text,
      unique (event_id, subscriber)
    )`.execute(db);
  await sql`
    create index outbox_due on tohe_identity.outbox (next_attempt_at)
    where processed_at is null and failed_at is null`.execute(db);
  await sql`
    create index outbox_processed on tohe_identity.outbox (processed_at)
    where processed_at is not null`.execute(db);
}
