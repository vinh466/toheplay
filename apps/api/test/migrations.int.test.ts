import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Database, MIGRATE_DB_POOL } from '../src/platform/db.ts';
import { MigrationError, type ModuleMigrations, runMigrations } from '../src/platform/migrations.ts';
import { alpha, beta, broken } from './fixtures/migration-modules.ts';
import { startPostgres } from './support/postgres.ts';
import { silentLogger } from './support/silent-logger.ts';

let container: StartedPostgreSqlContainer;
let db: Database;

beforeAll(async () => {
  container = await startPostgres();
  db = createDb(container.getConnectionUri(), silentLogger, MIGRATE_DB_POOL);
});

afterAll(async () => {
  await db?.destroy();
  await container?.stop();
});

async function tables(): Promise<string[]> {
  const { rows } = await sql<{ name: string }>`
    select table_schema || '.' || table_name as name from information_schema.tables
    where table_schema not in ('pg_catalog', 'information_schema') order by 1`.execute(db);
  return rows.map((r) => r.name);
}

async function history(schema: string): Promise<string[]> {
  const { rows } = await sql<{ name: string }>`
    select name from ${sql.table(`${schema}.kysely_migration`)} order by name`.execute(db);
  return rows.map((r) => r.name);
}

describe('runMigrations', () => {
  it("applies each module's migrations into its own schema and history tables", async () => {
    const applied = await runMigrations(db, [alpha, beta], silentLogger);

    expect(applied).toEqual([
      { module: 'alpha', migration: '0001-create-widgets' },
      { module: 'alpha', migration: '0002-add-widget-name' },
      { module: 'beta', migration: '0001-create-gadgets' },
    ]);
    expect(await tables()).toEqual([
      'alpha.kysely_migration',
      'alpha.kysely_migration_lock',
      'alpha.widgets',
      'beta.gadgets',
      'beta.kysely_migration',
      'beta.kysely_migration_lock',
    ]);
    expect(await history('alpha')).toEqual(['0001-create-widgets', '0002-add-widget-name']);
    expect(await history('beta')).toEqual(['0001-create-gadgets']);
    const { rows } = await sql<{ column_name: string }>`
      select column_name from information_schema.columns
      where table_schema = 'alpha' and table_name = 'widgets' order by ordinal_position`.execute(db);
    expect(rows.map((r) => r.column_name)).toEqual(['id', 'name']);
  });

  it('applies nothing on a second run', async () => {
    const before = await tables();
    expect(await runMigrations(db, [alpha, beta], silentLogger)).toEqual([]);
    expect(await tables()).toEqual(before);
  });

  it('stops at a failing module, rolls back its whole run and runs no later module', async () => {
    const later: ModuleMigrations = {
      module: 'later',
      migrations: {
        '0001-create-things': {
          up: async (k) => {
            await k.schema.createTable('things').addColumn('id', 'integer').execute();
          },
        },
      },
    };
    await expect(runMigrations(db, [broken, later], silentLogger)).rejects.toThrow(MigrationError);
    const all = await tables();
    expect(all.filter((t) => t.startsWith('broken.') && !t.startsWith('broken.kysely_'))).toEqual([]);
    expect(all.filter((t) => t.startsWith('later.'))).toEqual([]);
    expect(await history('broken')).toEqual([]);
  });

  it('refuses a module name that is not a plain schema name, or a module listed twice', async () => {
    await expect(runMigrations(db, [{ module: 'Bad-Name', migrations: {} }], silentLogger)).rejects.toThrow(
      /not a valid schema name/,
    );
    await expect(runMigrations(db, [{ module: 'public', migrations: {} }], silentLogger)).rejects.toThrow(/public/);
    await expect(runMigrations(db, [alpha, alpha], silentLogger)).rejects.toThrow(/listed twice/);
  });
});
