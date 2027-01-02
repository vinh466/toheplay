// Identity's rate limits (identity spec §6), on rate-limiter-flexible's Postgres store in tohe_identity.rate_limits, on
// the API's pool. Rate limits are identity's (ADR-0004), also when another module needs one. No key holds an IP
// address, and nothing here reads a client address (ADR-0009 §4).
//
// | Limiter        | Key                          | Points / window |
// | redeemGlobal   | `redeem:global`              | 30 / 600 s `[A]`  |
// | redeemDevice   | `redeem:dev:<device id>`     | 10 / 600 s `[A]`  |
// | usernameCheck  | `username_check:<invite id>` | 30 / 600 s `[A]`  |
// | savePush       | `save_push:<profile id>`     | 60 / 600 s `[A]` (packet K11, V6) |
// | inviteCreate   | `invite_create:<profile id>` | 20 / 1 day `[A]` (ADR-0022) |
//
// The table is created by identity's migration, so the limiters run with `tableCreated: true` and create nothing on
// start. When the store cannot be reached, the caller answers 503 (fail closed).
//
// rate-limiter-flexible 11.7.1 (README.md "API methods" and types.d.ts, read 2026-12-13): `consume(key, points)`
// resolves with a RateLimiterRes while the key has points left and rejects with one when it has none (and with an
// Error when the store fails); `reward(key, points)` "Decrease number of consumed points in current duration". On
// Postgres both are one `INSERT … ON CONFLICT (key) DO UPDATE SET points = points + $2 … RETURNING points` statement
// (lib/RateLimiterPostgres.js, `_upsert`): the row lock makes concurrent consumes count one after the other, so no two
// of them see the same remaining point. `reward` is the same statement with `-points`.
import { CompiledQuery } from 'kysely';
import { RateLimiterPostgres, RateLimiterRes } from 'rate-limiter-flexible';
import type { Database } from '../../platform/db.ts';
import { IDENTITY_SCHEMA } from './db.ts';

export const REDEEM_GLOBAL_POINTS = 30;
export const REDEEM_DEVICE_POINTS = 10;
export const REDEEM_WINDOW_SECONDS = 600;
export const USERNAME_CHECK_POINTS = 30;
export const USERNAME_CHECK_WINDOW_SECONDS = 600;
export const SAVE_PUSH_POINTS = 60;
export const SAVE_PUSH_WINDOW_SECONDS = 600;
export const INVITE_CREATE_POINTS = 20;
export const INVITE_CREATE_WINDOW_SECONDS = 86_400;
// Every key of the two redemption buckets starts with this; `limits reset` (§4.6) deletes them by it.
export const REDEEM_KEY_PREFIX = 'redeem:';
export const REDEEM_GLOBAL_KEY = 'global';
export const LIMITER_TABLE = 'rate_limits';

export type LimitOutcome =
  | { readonly kind: 'allowed' }
  | { readonly kind: 'limited'; readonly retryAfterSeconds: number }
  | { readonly kind: 'unavailable'; readonly error: unknown };

export interface Limiter {
  // Takes one point for `key` (without the limiter's prefix), in one statement on the API's pool.
  consume(key: string): Promise<LimitOutcome>;
  // Gives one point back to `key`. Resolves with the store's error when it failed; the point then stays taken.
  reward(key: string): Promise<unknown>;
}

export interface IdentityLimiters {
  // Keyed by REDEEM_GLOBAL_KEY.
  readonly redeemGlobal: Limiter;
  // Keyed by the device id.
  readonly redeemDevice: Limiter;
  // Keyed by the invite id.
  readonly usernameCheck: Limiter;
  // Keyed by the profile id; consumed by the `saves` module through IdentityModule.limitSavePush.
  readonly savePush: Limiter;
  // Keyed by the profile id of who invites.
  readonly inviteCreate: Limiter;
}

// The library calls `client.query({ text, values, name? })` and reads `rows` (and `rowCount` on delete). This adapter
// runs those statements through the platform's Kysely, so the limiters share the API's one pool.
function storeClient(db: Database) {
  return {
    async query(query: { text: string; values?: readonly unknown[] }) {
      const result = await db.executeQuery(CompiledQuery.raw(query.text, [...(query.values ?? [])]));
      return { rows: result.rows, rowCount: Number(result.numAffectedRows ?? BigInt(result.rows.length)) };
    },
  };
}

function createLimiter(
  db: Database,
  keyPrefix: string,
  points: number,
  durationSeconds: number,
  clearExpiredByTimeout: boolean,
): Limiter {
  const limiter = new RateLimiterPostgres({
    storeClient: storeClient(db),
    storeType: 'pool',
    schemaName: IDENTITY_SCHEMA,
    tableName: LIMITER_TABLE,
    tableCreated: true,
    // A timer that deletes the table's expired rows every 5 minutes, whatever their prefix: one limiter arms it.
    clearExpiredByTimeout,
    keyPrefix,
    points,
    duration: durationSeconds,
  });
  return {
    async consume(key) {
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
    async reward(key) {
      try {
        await limiter.reward(key, 1);
        return undefined;
      } catch (error) {
        return error ?? new Error('reward failed');
      }
    },
  };
}

export function createIdentityLimiters(db: Database): IdentityLimiters {
  return {
    savePush: createLimiter(db, 'save_push', SAVE_PUSH_POINTS, SAVE_PUSH_WINDOW_SECONDS, true),
    redeemGlobal: createLimiter(db, 'redeem', REDEEM_GLOBAL_POINTS, REDEEM_WINDOW_SECONDS, false),
    redeemDevice: createLimiter(db, 'redeem:dev', REDEEM_DEVICE_POINTS, REDEEM_WINDOW_SECONDS, false),
    usernameCheck: createLimiter(db, 'username_check', USERNAME_CHECK_POINTS, USERNAME_CHECK_WINDOW_SECONDS, false),
    inviteCreate: createLimiter(db, 'invite_create', INVITE_CREATE_POINTS, INVITE_CREATE_WINDOW_SECONDS, false),
  };
}
