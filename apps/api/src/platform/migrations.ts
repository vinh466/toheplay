// The per-module migration runner (docs/architecture/overview.md, "Data and migrations", A1 and A2).
//
// Each module owns one Postgres schema, `tohe_<module>` (ADR-0011; `schemaName` of schemas.ts), and migrates it with
// Kysely's Migrator. The history tables (`kysely_migration`, `kysely_migration_lock`) live in that schema too, so a
// module owns its history. The modules run one after the other, in the order given; the first failure stops the run.
//
// A migration gets a Kysely bound to its module's schema: tables made through the schema builder land there. Raw `sql`
// is not rewritten and must name the schema itself, `tohe_<module>`.
import { type Migration, type MigrationResult, Migrator } from 'kysely/migration';
import type { Database } from './db.ts';
import type { Logger } from './logger.ts';
import { schemaName } from './schemas.ts';

export interface ModuleMigrations {
  // The module's name; its schema is `schemaName(module)`, `tohe_<module>`.
  readonly module: string;
  // Keyed by migration name. Kysely applies them in the names' alphabetical order, so names start with a sortable
  // timestamp or sequence: `2026-12-07-001-create-profiles`.
  readonly migrations: Readonly<Record<string, Migration>>;
}

export interface AppliedMigration {
  readonly module: string;
  readonly migration: string;
}

export class MigrationError extends Error {
  override name = 'MigrationError';
}

function validate(modules: readonly ModuleMigrations[]): void {
  const seen = new Set<string>();
  for (const { module } of modules) {
    try {
      schemaName(module);
    } catch (error) {
      throw new MigrationError(`module name "${module}" is not valid: ${String(error)}`, { cause: error });
    }
    if (seen.has(module)) throw new MigrationError(`module "${module}" is listed twice`);
    seen.add(module);
  }
}

// Applies every pending migration of every module, in order. Returns what it applied; throws a MigrationError on the
// first failure (that module's migrations run in one transaction, so a failed module applies none of its run).
export async function runMigrations(
  db: Database,
  modules: readonly ModuleMigrations[],
  logger: Logger,
): Promise<AppliedMigration[]> {
  validate(modules);
  const applied: AppliedMigration[] = [];
  for (const { module, migrations } of modules) {
    const schema = schemaName(module);
    const migrator = new Migrator({
      db: db.withSchema(schema),
      provider: { getMigrations: async () => ({ ...migrations }) },
      migrationTableSchema: schema,
    });
    const { error, results = [] } = await migrator.migrateToLatest();
    for (const result of results) log(logger, module, result);
    if (error !== undefined) {
      throw new MigrationError(`migrations of module "${module}" failed: ${String(error)}`, { cause: error });
    }
    const done = results.filter((r) => r.status === 'Success');
    if (done.length === 0) logger.info({ module }, 'migrate: up to date');
    applied.push(...done.map((r) => ({ module, migration: r.migrationName })));
  }
  return applied;
}

function log(logger: Logger, module: string, result: MigrationResult): void {
  const fields = { module, migration: result.migrationName };
  if (result.status === 'Success') logger.info(fields, 'migrate: applied');
  else if (result.status === 'Error') logger.error(fields, 'migrate: failed');
  else logger.warn(fields, 'migrate: not run, an earlier migration failed');
}
