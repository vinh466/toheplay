// The connection budget (docs/architecture/overview.md, "Data and migrations"), against a role whose connection limit
// is the budget, as prod's role `tohe` has one (vinetic-spaces/infra at 1175f31): `migrate` runs within 2 connections,
// the API within 8. Postgres refuses a connection over a role's limit, so an over-wide pool fails these tests.
import { Writable } from 'node:stream';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { sql } from 'kysely';
import { pino } from 'pino';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.ts';
import { identityMigrations, RETENTION_QUEUE } from '../src/modules/identity/index.ts';
import { savesMigrations } from '../src/modules/saves/index.ts';
import {
  API_CONNECTION_BUDGET,
  API_DB_POOL,
  createDb,
  type Database,
  MIGRATE_CONNECTION_BUDGET,
  MIGRATE_DB_POOL,
} from '../src/platform/db.ts';
import { installJobs, JOBS_SCHEMA, Jobs } from '../src/platform/jobs.ts';
import { runMigrations } from '../src/platform/migrations.ts';
import { scheduledQueues } from '../src/queues.ts';
import { startPostgres } from './support/postgres.ts';
import { testSettings } from './support/settings.ts';
import { silentLogger } from './support/silent-logger.ts';

const ROLE = 'tohe';

let container: StartedPostgreSqlContainer;
// The container's superuser: sets the role up and watches its connections. A superuser ignores role limits.
let admin: Database;
// DATABASE_URL as the limited role.
let roleUrl: string;

// A logger that keeps every warning and error: a connection refused to pg-boss or to an idle pool client is only
// logged (platform/jobs.ts, platform/db.ts), so a test must read the log, not only the statements' results.
function capturingLogger() {
  const lines: { level: number; msg?: string }[] = [];
  const sink = new Writable({
    write(chunk, _encoding, done) {
      lines.push(JSON.parse(String(chunk)));
      done();
    },
  });
  return { lines, logger: pino({ level: 'warn' }, sink) };
}

async function limitRole(connections: number): Promise<void> {
  await sql`alter role ${sql.id(ROLE)} connection limit ${sql.lit(connections)}`.execute(admin);
}

async function roleConnections(): Promise<number> {
  const { rows } = await sql<{ n: string }>`
    select count(*) as n from pg_stat_activity where usename = ${ROLE}`.execute(admin);
  return Number(rows[0]?.n);
}

async function statementTimeout(db: Database): Promise<string | undefined> {
  const { rows } = await sql<{ statement_timeout: string }>`show statement_timeout`.execute(db);
  return rows[0]?.statement_timeout;
}

beforeAll(async () => {
  container = await startPostgres();
  admin = createDb(container.getConnectionUri(), silentLogger, API_DB_POOL);
  await sql`create role ${sql.id(ROLE)} login password ${sql.lit(ROLE)}`.execute(admin);
  await sql`grant create on database ${sql.id(container.getDatabase())} to ${sql.id(ROLE)}`.execute(admin);
  const url = new URL(container.getConnectionUri());
  url.username = ROLE;
  url.password = ROLE;
  roleUrl = url.toString();
});

afterAll(async () => {
  await admin?.destroy();
  await container?.stop();
});

describe('the connection budget on a limited role', () => {
  it('is enforced by Postgres: one connection over the limit is refused', async () => {
    await limitRole(MIGRATE_CONNECTION_BUDGET);
    const wide = createDb(roleUrl, silentLogger, { ...MIGRATE_DB_POOL, max: MIGRATE_CONNECTION_BUDGET + 1 });
    try {
      const sleeps = [...Array(MIGRATE_CONNECTION_BUDGET + 1)].map(() => sql`select pg_sleep(0.3)`.execute(wide));
      await expect(Promise.all(sleeps)).rejects.toThrow(/too many connections for role/);
      await Promise.allSettled(sleeps);
    } finally {
      await wide.destroy();
    }
  });

  it(`runs migrate within ${MIGRATE_CONNECTION_BUDGET} connections, with no statement timeout`, async () => {
    await limitRole(MIGRATE_CONNECTION_BUDGET);
    // What src/migrate.ts does: every module's migrations, then pg-boss's schema, while its Kysely pool is open.
    const { lines, logger } = capturingLogger();
    const db = createDb(roleUrl, logger, MIGRATE_DB_POOL);
    try {
      expect(await statementTimeout(db)).toBe('0');
      const applied = await runMigrations(db, [identityMigrations, savesMigrations], logger);
      expect(applied.length).toBeGreaterThan(0);
      await installJobs(roleUrl, scheduledQueues, logger);
    } finally {
      await db.destroy();
    }
    expect(lines).toEqual([]);
    const { rows } = await sql<{ n: string }>`
      select count(*) as n from information_schema.schemata where schema_name = ${JOBS_SCHEMA}`.execute(admin);
    expect(Number(rows[0]?.n)).toBe(1);
  });

  it(`runs the API within ${API_CONNECTION_BUDGET} connections under load, with a 10 s statement timeout`, async () => {
    await limitRole(API_CONNECTION_BUDGET);
    const { lines, logger } = capturingLogger();
    const db = createDb(roleUrl, logger, API_DB_POOL);
    const jobs = new Jobs(roleUrl, scheduledQueues, logger);
    buildApp({ db, logger, settings: testSettings, jobs });
    try {
      await jobs.start();
      expect(await statementTimeout(db)).toBe('10s');
      await jobs.runNow(RETENTION_QUEUE);
      // More statements at once than the pool holds, while pg-boss works on the retention job.
      let peak = 0;
      const load = Promise.all([...Array(3 * API_DB_POOL.max)].map(() => sql`select pg_sleep(0.2)`.execute(db)));
      for (let i = 0; i < 5; i += 1) {
        peak = Math.max(peak, await roleConnections());
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      await load;
      expect(peak).toBeGreaterThanOrEqual(API_DB_POOL.max);
      expect(peak).toBeLessThanOrEqual(API_CONNECTION_BUDGET);
      await waitForJob(RETENTION_QUEUE);
    } finally {
      await jobs.stop();
      await db.destroy();
    }
    expect(lines).toEqual([]);
  });
});

async function waitForJob(queue: string): Promise<void> {
  for (let i = 0; i < 200; i += 1) {
    const { rows } = await sql<{ state: string }>`
      select state from tohe_pgboss.job where name = ${queue}`.execute(admin);
    if (rows.some((row) => row.state === 'completed')) return;
    if (rows.some((row) => row.state === 'failed')) throw new Error(`job ${queue} failed`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`timed out waiting for job ${queue}`);
}
