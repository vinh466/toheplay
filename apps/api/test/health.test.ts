import {
  type DatabaseConnection,
  DummyDriver,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler,
} from 'kysely';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.ts';
import { testSettings } from './support/settings.ts';
import { silentLogger } from './support/silent-logger.ts';

// A database that counts every attempt to reach it, and always fails.
class TrapDriver extends DummyDriver {
  touched = 0;
  override async acquireConnection(): Promise<DatabaseConnection> {
    this.touched += 1;
    throw new Error('the database was touched');
  }
}

function appWithTrap() {
  const driver = new TrapDriver();
  const db = new Kysely<Record<string, never>>({
    dialect: {
      createAdapter: () => new PostgresAdapter(),
      createDriver: () => driver,
      createIntrospector: (k) => new PostgresIntrospector(k),
      createQueryCompiler: () => new PostgresQueryCompiler(),
    },
  });
  return { app: buildApp({ db, logger: silentLogger, settings: testSettings }).http, driver };
}

describe('GET /api/health', () => {
  it('answers 200 {"status":"ok"} without touching the database', async () => {
    const { app, driver } = appWithTrap();
    const response = await app.request('/api/health');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok' });
    expect(driver.touched).toBe(0);
  });
});

describe('GET /api/health/ready', () => {
  it('answers 503 {"status":"unavailable"} when the database fails', async () => {
    const { app, driver } = appWithTrap();
    const response = await app.request('/api/health/ready');
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: 'unavailable' });
    expect(driver.touched).toBe(1);
  });
});

describe('errors', () => {
  it('answers an unknown path with 404 {"error":"not_found"}', async () => {
    const { app } = appWithTrap();
    for (const path of ['/api/nope', '/nope', '/']) {
      const response = await app.request(path);
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: 'not_found' });
    }
  });
});
