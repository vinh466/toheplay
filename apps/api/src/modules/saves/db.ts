// The saves module's tables (packet K11, V1 and V5; docs/architecture/contracts/save-sync.md), written by hand next to
// the migrations that make them.
import type { ColumnType, Kysely } from 'kysely';
import type { Database } from '../../platform/db.ts';
import { schemaName } from '../../platform/schemas.ts';

// The module's name, and its schema, `tohe_saves` (ADR-0011).
export const SAVES_MODULE = 'saves';
export const SAVES_SCHEMA = schemaName(SAVES_MODULE);

type Timestamp = ColumnType<Date, Date, Date>;

// One save per profile and game. `data` is `JSON.stringify` of the checked value, so U+0000 and lone surrogates appear
// only as ASCII escapes; `bytes` is its UTF-8 length. pg returns `bigint` as a string.
export interface SavesTable {
  profile_id: string;
  game_id: string;
  revision: ColumnType<string, number, number>;
  data: string;
  bytes: number;
  updated_at: Timestamp;
}

// Profiles identity has deleted (V5): a push for one of them answers 404 and stores nothing. Kept forever, like
// identity's retired ids, which never come back.
export interface DeletedProfilesTable {
  profile_id: string;
  deleted_at: Timestamp;
}

// A type alias, not an interface: withTables() needs an index signature.
export type SavesTables = {
  saves: SavesTable;
  deleted_profiles: DeletedProfilesTable;
};

export type SavesDb = Kysely<SavesTables>;

export function savesDb(db: Database): SavesDb {
  return db.withSchema(SAVES_SCHEMA).withTables<SavesTables>();
}
