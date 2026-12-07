// The only entry point that changes the schema (A2): `pnpm db:migrate` in development, the migration Job before the
// API rolls out in prod (ADR-0005). Exits 0 when every module is up to date, 1 on any failure.
import { type Config, ConfigError, loadConfig } from './platform/config.ts';
import { createDb } from './platform/db.ts';
import { createLogger } from './platform/logger.ts';
import { type ModuleMigrations, runMigrations } from './platform/migrations.ts';

// Every module with tables, in the order they migrate. A module comes after the modules it depends on.
const modules: readonly ModuleMigrations[] = [];

async function main(): Promise<number> {
  let config: Config;
  try {
    config = loadConfig();
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    console.error(`migrate: ${error.message}`);
    return 1;
  }
  const logger = createLogger(config.logLevel);
  const db = createDb(config.databaseUrl, logger);
  try {
    const applied = await runMigrations(db, modules, logger);
    logger.info({ modules: modules.length, applied: applied.length }, 'migrate: done');
    return 0;
  } catch (error) {
    logger.error({ err: error }, 'migrate: failed');
    return 1;
  } finally {
    await db.destroy();
  }
}

process.exitCode = await main();
