// The one Kysely instance of the process, on one `pg` pool (ADR-0003).
//
// It knows no tables. A module binds it to its own schema and its own hand-written table types (A3 in
// docs/architecture/overview.md, "Data and migrations"):
//   const db = platformDb.withSchema('saves').withTables<SavesTables>();
import { Kysely, PostgresDialect, sql } from 'kysely';
import pg from 'pg';
import type { Logger } from './logger.ts';

// No tables at the platform level; modules add theirs with withTables().
export type Database = Kysely<Record<string, never>>;

export function createDb(databaseUrl: string, logger: Logger): Database {
  const pool = new pg.Pool({ connectionString: databaseUrl, connectionTimeoutMillis: 5_000 });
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
