// The guard of ADR-0011 (packet K9c, C9): a fresh `migrate`, the entry point src/migrate.ts as the migration Job runs
// it, against a throwaway PostgreSQL, creates schemas named `tohe_<name>` only and leaves `public` empty.
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Database, MIGRATE_DB_POOL } from '../src/platform/db.ts';
import { SCHEMA_PREFIX } from '../src/platform/schemas.ts';
import { startPostgres } from './support/postgres.ts';
import { silentLogger } from './support/silent-logger.ts';

const MIGRATE = fileURLToPath(new URL('../src/migrate.ts', import.meta.url));

let container: StartedPostgreSqlContainer;
let db: Database;
let before: string[];

// Every schema of the database but PostgreSQL's own.
async function schemas(): Promise<string[]> {
  const { rows } = await sql<{ name: string }>`
    select nspname as name from pg_namespace
    where nspname !~ '^pg_' and nspname <> 'information_schema' order by 1`.execute(db);
  return rows.map((r) => r.name);
}

beforeAll(async () => {
  container = await startPostgres();
  db = createDb(container.getConnectionUri(), silentLogger, MIGRATE_DB_POOL);
  before = await schemas();
  await promisify(execFile)(process.execPath, [MIGRATE], {
    env: { PATH: process.env.PATH ?? '', DATABASE_URL: container.getConnectionUri(), LOG_LEVEL: 'silent' },
    timeout: 60_000,
  });
});

afterAll(async () => {
  await db?.destroy();
  await container?.stop();
});

describe('schemas.int', () => {
  it('a fresh migrate creates only schemas under tohe_', async () => {
    expect(before).toEqual(['public']);
    const made = (await schemas()).filter((name) => !before.includes(name));
    expect(made).toEqual(['tohe_identity', 'tohe_pgboss', 'tohe_saves']);
    for (const name of made) expect(name.startsWith(SCHEMA_PREFIX), name).toBe(true);
  });

  it('leaves public without a table, view, sequence, type or function of ours', async () => {
    const { rows } = await sql<{ name: string }>`
      select c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
      union all
      select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
      union all
      select t.typname from pg_type t join pg_namespace n on n.oid = t.typnamespace where n.nspname = 'public'`.execute(
      db,
    );
    expect(rows).toEqual([]);
  });
});
