// An invite may let in more than one new person (ADR-0025): how many, and how many came. `consumed_at` is set by the last
// one, so it still says that the invite is used up, and `consumed_profile_id` names that last one.
import { type Kysely, sql } from 'kysely';

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    alter table tohe_identity.invite_codes
      add column max_uses integer not null default 1,
      add column uses integer not null default 0`.execute(db);
  await sql`update tohe_identity.invite_codes set uses = 1 where consumed_at is not null`.execute(db);
  await sql`
    alter table tohe_identity.invite_codes
      add constraint invite_codes_uses_within check (max_uses >= 1 and uses between 0 and max_uses)`.execute(db);
}
