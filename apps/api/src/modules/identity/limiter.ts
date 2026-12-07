// The per-IP limit on device creation (identity spec §6): key `ip_device:<ip>`, 30 per 3600 s `[A]` (Q-021), on
// rate-limiter-flexible's Postgres store in identity.rate_limits, on the API's pool.
//
// The table is created by identity's migration, so the limiter runs with `tableCreated: true` and creates nothing on
// start. When the store cannot be reached, the caller answers 503 (fail closed).
import { CompiledQuery } from 'kysely';
import { RateLimiterPostgres, RateLimiterRes } from 'rate-limiter-flexible';
import type { Database } from '../../platform/db.ts';
import { IDENTITY_SCHEMA } from './db.ts';

export const DEVICE_CREATION_POINTS = 30;
export const DEVICE_CREATION_WINDOW_SECONDS = 3_600;
const LIMITER_TABLE = 'rate_limits';

export type LimitOutcome =
  | { readonly kind: 'allowed' }
  | { readonly kind: 'limited'; readonly retryAfterSeconds: number }
  | { readonly kind: 'unavailable'; readonly error: unknown };

export interface DeviceCreationLimiter {
  // Takes one point for `ipKey` (an ipKey() of platform/client-ip.ts).
  consume(ipKey: string): Promise<LimitOutcome>;
}

// The library calls `client.query({ text, values, name? })` and reads `rows` (and `rowCount` on delete). This adapter
// runs those statements through the platform's Kysely, so the limiter shares the API's one pool.
function storeClient(db: Database) {
  return {
    async query(query: { text: string; values?: readonly unknown[] }) {
      const result = await db.executeQuery(CompiledQuery.raw(query.text, [...(query.values ?? [])]));
      return { rows: result.rows, rowCount: Number(result.numAffectedRows ?? BigInt(result.rows.length)) };
    },
  };
}

export function createDeviceCreationLimiter(db: Database): DeviceCreationLimiter {
  const limiter = new RateLimiterPostgres({
    storeClient: storeClient(db),
    storeType: 'pool',
    schemaName: IDENTITY_SCHEMA,
    tableName: LIMITER_TABLE,
    tableCreated: true,
    keyPrefix: 'ip_device',
    points: DEVICE_CREATION_POINTS,
    duration: DEVICE_CREATION_WINDOW_SECONDS,
  });
  return {
    async consume(ipKey) {
      try {
        await limiter.consume(ipKey, 1);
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
