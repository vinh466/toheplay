// The one Kysely instance of the process, on one `pg` pool (ADR-0003).
//
// It knows no tables. A module binds it to its own schema and its own hand-written table types (A3 in
// docs/architecture/overview.md, "Data and migrations"):
//   const db = platformDb.withSchema(schemaName('saves')).withTables<SavesTables>();   // tohe_saves (ADR-0011)
import { Kysely, PostgresDialect, sql } from 'kysely';
import pg from 'pg';
import type { Logger } from './logger.ts';

// No tables at the platform level; modules add theirs with withTables().
export type Database = Kysely<Record<string, never>>;

// The connection budget (docs/architecture/overview.md, "Data and migrations"). Prod's role `tohe` may open at most 10
// connections; the infra repository gives the API 8 and keeps 2 for a migration (vinetic-spaces/infra at 1175f31,
// system/data/postgres/overlays/production/tohe-database.yaml). Each process stays within its share with every pool
// it opens: this Kysely pool plus pg-boss's (platform/jobs.ts). test/db-pool.test.ts checks the sums.
export const API_CONNECTION_BUDGET = 8;
export const MIGRATE_CONNECTION_BUDGET = 2;

export interface DbPoolSettings {
  // The most connections the pool opens.
  readonly max: number;
  // An idle connection is closed after this, so a quiet process holds fewer than `max`.
  readonly idleTimeoutMillis: number;
  // The server cancels a statement that runs longer than this; undefined: no limit.
  readonly statementTimeoutMillis: number | undefined;
}

// The API process. A statement over 10 s `[A]` is cancelled, so a stuck query frees its connection instead of
// starving the 4 `[A]`; the API's statements are short, and the slowest wait is a push's per-profile lock.
export const API_DB_POOL: DbPoolSettings = { max: 4, idleTimeoutMillis: 30_000, statementTimeoutMillis: 10_000 };
// The `migrate` entry point: one connection `[A]` (the migrator runs on one, in order), and no statement timeout,
// since a migration may rewrite a large table.
export const MIGRATE_DB_POOL: DbPoolSettings = { max: 1, idleTimeoutMillis: 10_000, statementTimeoutMillis: undefined };

export function createDb(databaseUrl: string, logger: Logger, settings: DbPoolSettings): Database {
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    connectionTimeoutMillis: 5_000,
    max: settings.max,
    idleTimeoutMillis: settings.idleTimeoutMillis,
    ...(settings.statementTimeoutMillis === undefined ? {} : { statement_timeout: settings.statementTimeoutMillis }),
  });
  // An idle client loses its connection when the server goes away. Without a listener that error kills the process;
  // the pool drops the client and the next query reconnects.
  pool.on('error', (error) => logger.warn({ err: error }, 'database: idle client error'));
  return new Kysely({ dialect: new PostgresDialect({ pool }) });
}

// `select 1`; rejects when it fails or takes longer than `timeoutMs`.
export async function pingDatabase(db: Database, timeoutMs: number): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`no answer within ${timeoutMs} ms`)), timeoutMs);
  });
  try {
    await Promise.race([sql`select 1`.execute(db), timeout]);
  } finally {
    clearTimeout(timer);
  }
}
