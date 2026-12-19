// pg-boss jobs (packet K8, I3): installed only by migrate, refused by the API when missing, and a module's job runs.
import { randomBytes, randomUUID } from 'node:crypto';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.ts';
import { identityMigrations, RETENTION_QUEUE } from '../src/modules/identity/index.ts';
import { API_DB_POOL, createDb, type Database } from '../src/platform/db.ts';
import { installJobs, JOBS_SCHEMA, Jobs, JobsError } from '../src/platform/jobs.ts';
import { runMigrations } from '../src/platform/migrations.ts';
import { scheduledQueues } from '../src/queues.ts';
import { startPostgres } from './support/postgres.ts';
import { testSettings } from './support/settings.ts';
import { silentLogger } from './support/silent-logger.ts';

let container: StartedPostgreSqlContainer;
let db: Database;
let url: string;

beforeAll(async () => {
  container = await startPostgres();
  url = container.getConnectionUri();
  db = createDb(url, silentLogger, API_DB_POOL);
});

afterAll(async () => {
  await db?.destroy();
  await container?.stop();
});

async function schemaExists(name: string): Promise<boolean> {
  const { rows } = await sql<{ n: string }>`
    select count(*) as n from information_schema.schemata where schema_name = ${name}`.execute(db);
  return Number(rows[0]?.n) === 1;
}

describe('jobs', () => {
  it('the API refuses to start on a missing pg-boss schema, and creates none', async () => {
    const jobs = new Jobs(url, scheduledQueues, silentLogger);
    jobs.register(RETENTION_QUEUE, async () => undefined);
    await expect(jobs.start()).rejects.toThrow(JobsError);
    await jobs.stop();
    const again = new Jobs(url, scheduledQueues, silentLogger);
    await expect(again.start()).rejects.toThrow(/pg-boss schema "tohe_pgboss" is missing.*pnpm db:migrate/s);
    await again.stop();
    expect(await schemaExists(JOBS_SCHEMA)).toBe(false);
  });

  it('migrate installs the schema, the queues and their UTC schedules, and a second run changes nothing', async () => {
    await installJobs(url, scheduledQueues, silentLogger);
    await installJobs(url, scheduledQueues, silentLogger);
    expect(await schemaExists(JOBS_SCHEMA)).toBe(true);
    const { rows: queues } = await sql<{ name: string; partition: boolean }>`
      select name, partition from tohe_pgboss.queue order by name`.execute(db);
    expect(queues).toEqual([
      { name: 'identity.retention', partition: false },
      { name: 'platform.outbox-cleanup', partition: false },
    ]);
    const { rows: schedules } = await sql<{ name: string; cron: string; timezone: string }>`
      select name, cron, timezone from tohe_pgboss.schedule order by name`.execute(db);
    expect(schedules).toEqual([
      { name: 'identity.retention', cron: '15 3 * * *', timezone: 'UTC' },
      { name: 'platform.outbox-cleanup', cron: '45 3 * * *', timezone: 'UTC' },
    ]);
  });

  it('refuses to start when a queue it works on was never installed', async () => {
    const jobs = new Jobs(url, [...scheduledQueues, { name: 'fixture.unknown', cron: '0 0 * * *' }], silentLogger);
    jobs.register('fixture.unknown', async () => undefined);
    await expect(jobs.start()).rejects.toThrow(/queue "fixture.unknown" or its schedule is missing/);
    await jobs.stop();
  });

  it('runs a job registered by a module: identity.retention deletes a stale profile and its device', async () => {
    await runMigrations(db, [identityMigrations], silentLogger);
    const deviceId = randomUUID();
    const profileId = randomUUID();
    const stale = new Date(Date.now() - 100 * 86_400_000);
    await sql`
      insert into tohe_identity.profiles (id, username, avatar, account_mac, account_key_id, created_at, last_used_at)
      values (${profileId}, 'old_player', 'avatar-1', ${randomBytes(32)}, 1, ${stale}, ${stale})`.execute(db);
    await sql`
      insert into tohe_identity.devices (id, credential_hash, profile_id, created_at, last_seen_at)
      values (${deviceId}, ${randomBytes(32)}, ${profileId}, ${stale}, ${stale})`.execute(db);

    const jobs = new Jobs(url, scheduledQueues, silentLogger);
    buildApp({ db, logger: silentLogger, settings: testSettings, jobs });
    await jobs.start();
    try {
      await jobs.runNow(RETENTION_QUEUE);
      let gone = false;
      for (let i = 0; i < 100 && !gone; i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 200));
        const { rows } = await sql`select 1 from tohe_identity.devices where id = ${deviceId}`.execute(db);
        gone = rows.length === 0;
      }
      expect(gone).toBe(true);
      const { rows } = await sql<{ value: string }>`
        select value from tohe_identity.retired_ids where value = ${profileId}`.execute(db);
      expect(rows).toEqual([{ value: profileId }]);
    } finally {
      await jobs.stop();
    }
  });
});
