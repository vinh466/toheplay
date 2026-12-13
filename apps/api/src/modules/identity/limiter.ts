// Identity's rate limits (identity spec §6), on rate-limiter-flexible's Postgres store in identity.rate_limits, on
// the API's pool. Rate limits are identity's (ADR-0004), also when another module needs one. M0 has three:
// - device creation, key `ip_device:<ip>`, 30 per 3600 s `[A]` (Q-021);
// - profile churn, key `profile_churn:<device id>`, 30 per 86400 s `[new] [A]`: one point per profile a device creates
//   or deletes (not on replays), so a device cannot cycle profile ids without bound;
// - save pushes, key `save_push:<profile id>`, 60 per 600 s `[A]` (packet K11, V6): one point per push the `saves`
//   module accepts for a profile the device owns, so re-pushing large saves cannot churn the database.
//
// The table is created by identity's migration, so the limiters run with `tableCreated: true` and create nothing on
// start. When the store cannot be reached, the caller answers 503 (fail closed).
import { CompiledQuery } from 'kysely';
import { RateLimiterPostgres, RateLimiterRes } from 'rate-limiter-flexible';
import type { Database } from '../../platform/db.ts';
import { IDENTITY_SCHEMA } from './db.ts';

export const DEVICE_CREATION_POINTS = 30;
export const DEVICE_CREATION_WINDOW_SECONDS = 3_600;
export const PROFILE_CHURN_POINTS = 30;
export const PROFILE_CHURN_WINDOW_SECONDS = 86_400;
export const SAVE_PUSH_POINTS = 60;
export const SAVE_PUSH_WINDOW_SECONDS = 600;
const LIMITER_TABLE = 'rate_limits';

export type LimitOutcome =
  | { readonly kind: 'allowed' }
  | { readonly kind: 'limited'; readonly retryAfterSeconds: number }
  | { readonly kind: 'unavailable'; readonly error: unknown };

// Where a limiter runs its statement: the API's Kysely, or a transaction of it.
export type LimiterExecutor = Pick<Database, 'executeQuery'>;

export interface Limiter {
  // Takes one point for `key` (without the limiter's prefix). A caller inside a transaction passes it as `executor`:
  // the statement then runs on the transaction's connection, so the caller never holds one pooled connection while
  // it waits for a second. With the API's small pool (platform/db.ts) that wait deadlocks under load. The point then
  // commits or rolls back with the transaction.
  consume(key: string, executor?: LimiterExecutor): Promise<LimitOutcome>;
}

export interface IdentityLimiters {
  // Keyed by ipKey() of platform/client-ip.ts.
  readonly deviceCreation: Limiter;
  // Keyed by the device id.
  readonly profileChurn: Limiter;
  // Keyed by the profile id; consumed by the `saves` module through IdentityModule.limitSavePush.
  readonly savePush: Limiter;
}

// The library calls `client.query({ text, values, name? })` and reads `rows` (and `rowCount` on delete). This adapter
// runs those statements through the platform's Kysely, so the limiters share the API's one pool, or through a
// transaction of it.
function storeClient(db: LimiterExecutor) {
  return {
    async query(query: { text: string; values?: readonly unknown[] }) {
      const result = await db.executeQuery(CompiledQuery.raw(query.text, [...(query.values ?? [])]));
      return { rows: result.rows, rowCount: Number(result.numAffectedRows ?? BigInt(result.rows.length)) };
    },
  };
}

function createLimiter(db: Database, keyPrefix: string, points: number, durationSeconds: number): Limiter {
  // `clearExpiredByTimeout` arms a timer that deletes expired rows every 5 minutes and re-arms itself for ever. Only
  // the shared store runs it: on a per-transaction store it would leak one timer per call, each querying through a
  // finished transaction.
  const store = (executor: LimiterExecutor, clearExpiredByTimeout: boolean) =>
    new RateLimiterPostgres({
      storeClient: storeClient(executor),
      storeType: 'pool',
      schemaName: IDENTITY_SCHEMA,
      tableName: LIMITER_TABLE,
      tableCreated: true,
      clearExpiredByTimeout,
      keyPrefix,
      points,
      duration: durationSeconds,
    });
  const shared = store(db, true);
  return {
    async consume(key, executor) {
      // A limiter on a transaction is built per call: cheap with `tableCreated: true`, and it never outlives it.
      const limiter = executor === undefined ? shared : store(executor, false);
      try {
        await limiter.consume(key, 1);
        return { kind: 'allowed' };
      } catch (rejection) {
        if (rejection instanceof RateLimiterRes) {
          return { kind: 'limited', retryAfterSeconds: Math.max(1, Math.ceil(rejection.msBeforeNext / 1_000)) };
        }
        return { kind: 'unavailable', error: rejection };
      }
    },
  };
}

export function createIdentityLimiters(db: Database): IdentityLimiters {
  return {
    deviceCreation: createLimiter(db, 'ip_device', DEVICE_CREATION_POINTS, DEVICE_CREATION_WINDOW_SECONDS),
    profileChurn: createLimiter(db, 'profile_churn', PROFILE_CHURN_POINTS, PROFILE_CHURN_WINDOW_SECONDS),
    savePush: createLimiter(db, 'save_push', SAVE_PUSH_POINTS, SAVE_PUSH_WINDOW_SECONDS),
  };
}
