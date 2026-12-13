// The only entry point that changes the schema (A2): `pnpm db:migrate` in development, the migration Job before the
// API rolls out in prod (ADR-0005). Runs every module's migrations, then installs or upgrades pg-boss's schema with
// every queue and schedule (K8 I3). Exits 0 when everything is up to date, 1 on any failure.
import { identityMigrations } from './modules/identity/index.ts';
import { savesMigrations } from './modules/saves/index.ts';
import { ConfigError, loadMigrateConfig, type MigrateConfig } from './platform/config.ts';
import { createDb, MIGRATE_DB_POOL } from './platform/db.ts';
import { installJobs } from './platform/jobs.ts';
import { createLogger } from './platform/logger.ts';
import { type ModuleMigrations, runMigrations } from './platform/migrations.ts';
import { scheduledQueues } from './queues.ts';

// Every module with tables, in the order they migrate. A module comes after the modules it depends on.
const modules: readonly ModuleMigrations[] = [identityMigrations, savesMigrations];

async function main(): Promise<number> {
  let config: MigrateConfig;
  try {
    config = loadMigrateConfig();
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    console.error(`migrate: ${error.message}`);
    return 1;
  }
  const logger = createLogger(config.logLevel);
  const db = createDb(config.databaseUrl, logger, MIGRATE_DB_POOL);
  try {
    const applied = await runMigrations(db, modules, logger);
    await installJobs(config.databaseUrl, scheduledQueues, logger);
    logger.info({ modules: modules.length, applied: applied.length, queues: scheduledQueues.length }, 'migrate: done');
    return 0;
  } catch (error) {
    logger.error({ err: error }, 'migrate: failed');
    return 1;
  } finally {
    await db.destroy();
  }
}

process.exitCode = await main();
