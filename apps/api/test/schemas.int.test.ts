// The guard of ADR-0011 (packet K9c, C9): `migrate`, the entry point src/migrate.ts as the migration Job runs it,
// against a throwaway PostgreSQL that already holds what the earlier app keeps in prod's database (a schema `identity`
// and `public."__EFMigrationsHistory"`), creates schemas named `tohe_<name>` only and leaves the earlier ones as they
// were.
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
let earlierBefore: string;

// The earlier app's objects, as text: a change to any of them changes it.
async function earlier(): Promise<string> {
  const { rows } = await sql<{ dump: string }>`
    select (select json_agg(t order by t.id)::text from identity.account_logins t)
      || (select json_agg(h order by h."MigrationId")::text from public."__EFMigrationsHistory" h)
      || (select string_agg(c.relname, ',' order by c.relname) from pg_class c join pg_namespace n
          on n.oid = c.relnamespace where n.nspname in ('identity', 'public')) as dump`.execute(db);
  return rows[0]?.dump ?? '';
}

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
  // What prod's database holds before the first install (ADR-0011): the earlier app's schema of the same name as a
  // module's, and its migration history in `public`.
  await sql`create schema identity`.execute(db);
  await sql`create table identity.account_logins (id int primary key, provider text not null)`.execute(db);
  await sql`insert into identity.account_logins values (1, 'google'), (2, 'github')`.execute(db);
  await sql`create table public."__EFMigrationsHistory" ("MigrationId" text primary key, "ProductVersion" text)`.execute(
    db,
  );
  await sql`insert into public."__EFMigrationsHistory" values ('20261013072841_Initial', '10.0.0')`.execute(db);
  before = await schemas();
  earlierBefore = await earlier();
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
  it("creates only schemas under tohe_, beside the earlier app's", async () => {
    expect(before).toEqual(['identity', 'public']);
    const made = (await schemas()).filter((name) => !before.includes(name));
    expect(made).toEqual(['tohe_identity', 'tohe_pgboss', 'tohe_saves']);
    for (const name of made) expect(name.startsWith(SCHEMA_PREFIX), name).toBe(true);
  });

  it("leaves the earlier app's schema and its history in public as they were", async () => {
    expect(earlierBefore).toContain('google');
    expect(await earlier()).toBe(earlierBefore);
  });

  it('adds no table, view, sequence, type or function to public', async () => {
    const { rows } = await sql<{ name: string }>`
      select c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and position('__EFMigrationsHistory' in c.relname) = 0
      union all
      select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
      union all
      select t.typname from pg_type t join pg_namespace n on n.oid = t.typnamespace
      where n.nspname = 'public' and position('__EFMigrationsHistory' in t.typname) = 0`.execute(db);
    expect(rows).toEqual([]);
  });
});
