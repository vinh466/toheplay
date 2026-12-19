// Identity spec §3.6 (packet identity-oidc; ADR-0012): every profile bound to one account at the sign-in provider; the
// redemption replay and link codes removed. K8's and K8b's migrations are merged and never edited.
import { type Kysely, sql } from 'kysely';

export const PROFILES_REFUSAL =
  'identity: migration 2026-12-19-001-sign-in binds every profile to an account and refuses to run while ' +
  'tohe_identity.profiles holds a row, which has no account to bind (identity spec §3.6). Prod is installed fresh ' +
  'after this migration, so only a dev or test database can hold one: in dev, run `pnpm stack:reset`, then ' +
  '`pnpm stack:up` and `pnpm db:migrate`.';

export async function up(db: Kysely<unknown>): Promise<void> {
  // 1. Refuse to run over existing profiles. The lock keeps a running API from adding one meanwhile.
  await sql`lock table tohe_identity.profiles, tohe_identity.devices in access exclusive mode`.execute(db);
  const { rows } = await sql<{ held: boolean }>`
    select exists (select 1 from tohe_identity.profiles) as held`.execute(db);
  if (rows[0]?.held !== false) throw new Error(PROFILES_REFUSAL);

  // 2. The account a profile is bound to, as a MAC under the code key (§3, §3.2).
  await sql`
    alter table tohe_identity.profiles
      add column account_mac bytea not null,
      add column account_key_id smallint not null,
      add constraint profiles_account_mac_length check (octet_length(account_mac) = 32),
      add constraint profiles_account_mac_key unique (account_mac)`.execute(db);

  // 3. The replay of a lost answer is gone (§4.1 step 8).
  await sql`
    alter table tohe_identity.invite_codes
      drop constraint invite_codes_consumed_together,
      drop constraint invite_codes_nonce_hash_length,
      drop column redeem_nonce_hash,
      drop column consumed_device_id,
      add constraint invite_codes_consumed_together check ((consumed_at is null) = (consumed_profile_id is null))`.execute(
    db,
  );

  // 4. Link codes are gone (ADR-0012 §5).
  await sql`drop table tohe_identity.link_codes`.execute(db);

  // 5. The rows of the removed limiter.
  await sql`delete from tohe_identity.rate_limits where starts_with(key, 'link_issue:')`.execute(db);
}
