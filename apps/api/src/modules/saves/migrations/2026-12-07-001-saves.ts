// The saves module's tables (packet K11, V1 and V5). No foreign key to identity: another module's tables are never
// referenced (ADR-0002 rule 1); deleted profiles reach this module as `identity.profile_deleted` events.
// `data` is `text`, not `jsonb`: jsonb refuses `\u0000` and lone surrogates, and the server never queries inside a
// save. Merged migrations are never edited: add a new one.
import { type Kysely, sql } from 'kysely';

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`
    create table tohe_saves.saves (
      profile_id uuid not null,
      game_id text not null,
      revision bigint not null,
      data text not null,
      bytes integer not null,
      updated_at timestamptz not null,
      primary key (profile_id, game_id),
      constraint saves_revision_positive check (revision >= 1),
      constraint saves_bytes_positive check (bytes >= 1)
    )`.execute(db);

  await sql`
    create table tohe_saves.deleted_profiles (
      profile_id uuid primary key,
      deleted_at timestamptz not null
    )`.execute(db);
}
