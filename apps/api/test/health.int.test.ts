import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.ts';
import { API_DB_POOL, createDb, type Database } from '../src/platform/db.ts';
import { startPostgres } from './support/postgres.ts';
import { testSettings } from './support/settings.ts';
import { silentLogger } from './support/silent-logger.ts';

let container: StartedPostgreSqlContainer | undefined;
let db: Database;

beforeAll(async () => {
  container = await startPostgres();
  db = createDb(container.getConnectionUri(), silentLogger, API_DB_POOL);
});

afterAll(async () => {
  await db?.destroy();
  await container?.stop();
});

describe('GET /api/health/ready against PostgreSQL', () => {
  it('answers 200 while the database answers, then 503 once it is gone', async () => {
    const app = buildApp({ db, logger: silentLogger, settings: testSettings }).http;

    const up = await app.request('/api/health/ready');
    expect(up.status).toBe(200);
    expect(await up.json()).toEqual({ status: 'ok' });

    await container?.stop();
    container = undefined;

    const down = await app.request('/api/health/ready');
    expect(down.status).toBe(503);
    expect(await down.json()).toEqual({ status: 'unavailable' });

    const live = await app.request('/api/health');
    expect(live.status).toBe(200);
  });
});
