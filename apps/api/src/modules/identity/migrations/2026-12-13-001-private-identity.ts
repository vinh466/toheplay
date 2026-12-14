// Identity spec §3.9 (packet K8b, B1): reshapes K8's tables into the model of ADR-0009, in the order the spec lists.
// K8's migration (2026-12-07-001-device-profiles) is merged and never edited.
import { type Kysely, sql } from 'kysely';

export const K8_ROWS_REFUSAL =
  'identity: migration 2026-12-13-001-private-identity reshapes tohe_identity.profiles and tohe_identity.devices ' +
  'and refuses to run while either holds a row (identity spec §3.9). Nothing is deployed before K9, so only a dev ' +
  'or test database can hold them: in dev, run `pnpm stack:reset`, then `pnpm stack:up` and `pnpm db:migrate`.';

export async function up(db: Kysely<unknown>): Promise<void> {
  // 1. Refuse to run over K8 rows: the saves of those profiles live in another module, so deleting them here would
  // leave saves that no deletion event ever reaches. The lock keeps a running API from adding a row meanwhile.
  await sql`lock table tohe_identity.profiles, tohe_identity.devices in access exclusive mode`.execute(db);
  const { rows } = await sql<{ held: boolean }>`
    select exists (select 1 from tohe_identity.profiles) or exists (select 1 from tohe_identity.devices) as held`.execute(
    db,
  );
  if (rows[0]?.held !== false) throw new Error(K8_ROWS_REFUSAL);

  // 2. profiles: drop the K7 columns with their constraints and indexes (§3.2), add the username (§2.2).
  await sql`drop index tohe_identity.profiles_device_id`.execute(db);
  await sql`drop index tohe_identity.profiles_account_id`.execute(db);
  await sql`drop index tohe_identity.profiles_device_last_used_at`.execute(db);
  await sql`
    alter table tohe_identity.profiles
      drop constraint profiles_one_owner,
      drop constraint profiles_public_id_needs_account,
      drop constraint profiles_account_needs_public_id,
      drop constraint profiles_name_length,
      drop constraint profiles_no_accounts_yet,
      drop column device_id,
      drop column account_id,
      drop column public_id,
      drop column name,
      drop column pin_hash,
      drop column pin_key_id,
      drop column age_band,
      add column username text not null,
      add constraint profiles_username_pattern check (username ~ '^[a-z0-9_.]{3,20}$'),
      add constraint profiles_username_key unique (username)`.execute(db);
  await sql`create index profiles_last_used_at on tohe_identity.profiles (last_used_at)`.execute(db);

  // 3. devices: the one profile a device holds (§3.1).
  await sql`
    alter table tohe_identity.devices
      add column profile_id uuid not null references tohe_identity.profiles (id) on delete cascade`.execute(db);
  await sql`create index devices_profile_id on tohe_identity.devices (profile_id)`.execute(db);

  // 4. Invite codes (§3.3) and link codes (§3.4). Codes are stored only as MACs under the code key (§3).
  await sql`
    create table tohe_identity.invite_codes (
      id uuid primary key,
      code_mac bytea not null unique,
      key_id smallint not null,
      label text,
      created_at timestamptz not null,
      expires_at timestamptz not null,
      consumed_at timestamptz,
      consumed_profile_id uuid,
      consumed_device_id uuid,
      redeem_nonce_hash bytea,
      revoked_at timestamptz,
      constraint invite_codes_code_mac_length check (octet_length(code_mac) = 32),
      constraint invite_codes_label_length check (char_length(label) <= 64),
      constraint invite_codes_nonce_hash_length check (octet_length(redeem_nonce_hash) = 32),
      constraint invite_codes_consumed_together check (
        (consumed_at is null) = (consumed_profile_id is null)
        and (consumed_at is null) = (redeem_nonce_hash is null)
      )
    )`.execute(db);

  await sql`
    create table tohe_identity.link_codes (
      id uuid primary key,
      profile_id uuid not null references tohe_identity.profiles (id) on delete cascade,
      issuer text not null,
      code_mac bytea not null unique,
      key_id smallint not null,
      created_at timestamptz not null,
      expires_at timestamptz not null,
      consumed_at timestamptz,
      constraint link_codes_issuer check (issuer in ('device', 'owner')),
      constraint link_codes_code_mac_length check (octet_length(code_mac) = 32)
    )`.execute(db);
  await sql`create index link_codes_profile_id on tohe_identity.link_codes (profile_id)`.execute(db);

  // 5. Only profile ids are retired now (§3.8).
  await sql`
    alter table tohe_identity.retired_ids
      drop constraint retired_ids_kind,
      add constraint retired_ids_kind check (kind = 'profile_id')`.execute(db);

  // 6. The rows of the limiters ADR-0009 §8 removed: `ip_device:<ip>` held IP addresses (§3.6, §6).
  await sql`
    delete from tohe_identity.rate_limits
    where starts_with(key, 'ip_device:') or starts_with(key, 'profile_churn:')`.execute(db);
}
