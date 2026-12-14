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
  it("applies each module's migrations into its own schema, tohe_<module>, and history tables", async () => {
    const applied = await runMigrations(db, [alpha, beta], silentLogger);

    expect(applied).toEqual([
      { module: 'alpha', migration: '0001-create-widgets' },
      { module: 'alpha', migration: '0002-add-widget-name' },
      { module: 'beta', migration: '0001-create-gadgets' },
    ]);
    expect(await tables()).toEqual([
      'tohe_alpha.kysely_migration',
      'tohe_alpha.kysely_migration_lock',
      'tohe_alpha.widgets',
      'tohe_beta.gadgets',
      'tohe_beta.kysely_migration',
      'tohe_beta.kysely_migration_lock',
    ]);
    expect(await history('tohe_alpha')).toEqual(['0001-create-widgets', '0002-add-widget-name']);
    expect(await history('tohe_beta')).toEqual(['0001-create-gadgets']);
    const { rows } = await sql<{ column_name: string }>`
      select column_name from information_schema.columns
      where table_schema = 'tohe_alpha' and table_name = 'widgets' order by ordinal_position`.execute(db);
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
    expect(all.filter((t) => t.startsWith('tohe_broken.') && !t.startsWith('tohe_broken.kysely_'))).toEqual([]);
    expect(all.filter((t) => t.startsWith('tohe_later.'))).toEqual([]);
    expect(await history('tohe_broken')).toEqual([]);
  });

  it('refuses a module name that is not a plain name, or a module listed twice', async () => {
    for (const module of ['Bad-Name', 'tohe.alpha', '', `a${'b'.repeat(58)}`]) {
      await expect(runMigrations(db, [{ module, migrations: {} }], silentLogger)).rejects.toThrow(
        /module name ".*" is not valid/,
      );
    }
    await expect(runMigrations(db, [alpha, alpha], silentLogger)).rejects.toThrow(/listed twice/);
  });

  it('never touches public: a module named public migrates tohe_public', async () => {
    const publicModule: ModuleMigrations = {
      module: 'public',
      migrations: {
        '0001-create-notes': {
          up: async (k) => {
            await k.schema.createTable('notes').addColumn('id', 'integer').execute();
          },
        },
      },
    };
    expect(await runMigrations(db, [publicModule], silentLogger)).toHaveLength(1);
    const all = await tables();
    expect(all).toContain('tohe_public.notes');
    expect(all.filter((t) => t.startsWith('public.'))).toEqual([]);
  });
});
