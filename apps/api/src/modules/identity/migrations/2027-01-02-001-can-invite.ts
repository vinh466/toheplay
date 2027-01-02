// Who may let new people in from the hub (ADR-0022): a mark on the profile, set by the owner's command.
import { type Kysely, sql } from 'kysely';

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`alter table tohe_identity.profiles add column can_invite boolean not null default false`.execute(db);
}
