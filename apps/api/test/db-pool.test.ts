// The connection budget of docs/architecture/overview.md, "Data and migrations": prod's role may open 10 connections,
// 8 for the API process and 2 for a migration (vinetic-spaces/infra at 1175f31). Every pool a process opens counts.
import { describe, expect, it } from 'vitest';
import { API_CONNECTION_BUDGET, API_DB_POOL, MIGRATE_CONNECTION_BUDGET, MIGRATE_DB_POOL } from '../src/platform/db.ts';
import { JOBS_INSTALL_POOL_MAX, JOBS_POOL_MAX } from '../src/platform/jobs.ts';

// connectionLimit of the role `tohe` (system/data/postgres/overlays/production/tohe-database.yaml).
const ROLE_CONNECTION_LIMIT = 10;

describe('the connection budget', () => {
  it('keeps the API process at 8 connections at most: the Kysely pool plus pg-boss', () => {
    expect(API_CONNECTION_BUDGET).toBe(8);
    expect(API_DB_POOL.max + JOBS_POOL_MAX).toBeLessThanOrEqual(API_CONNECTION_BUDGET);
  });

  it('keeps migrate at 2 connections at most: the Kysely pool plus the pg-boss install', () => {
    expect(MIGRATE_CONNECTION_BUDGET).toBe(2);
    expect(MIGRATE_DB_POOL.max + JOBS_INSTALL_POOL_MAX).toBeLessThanOrEqual(MIGRATE_CONNECTION_BUDGET);
  });

  it("fits both within the role's limit, so a migration runs while the API is up", () => {
    expect(API_CONNECTION_BUDGET + MIGRATE_CONNECTION_BUDGET).toBeLessThanOrEqual(ROLE_CONNECTION_LIMIT);
  });

  it('times statements out in the API only, never in migrate', () => {
    expect(API_DB_POOL.statementTimeoutMillis).toBe(10_000);
    expect(MIGRATE_DB_POOL.statementTimeoutMillis).toBeUndefined();
    expect(API_DB_POOL.idleTimeoutMillis).toBeGreaterThan(0);
    expect(MIGRATE_DB_POOL.idleTimeoutMillis).toBeGreaterThan(0);
  });
});
