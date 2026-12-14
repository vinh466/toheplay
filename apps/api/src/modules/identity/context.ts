// What every part of the identity module works with, built once by createIdentity (index.ts).
import type { Clock } from '../../platform/clock.ts';
import type { Logger } from '../../platform/logger.ts';
import type { Outbox } from '../../platform/outbox.ts';
import type { CodeKeys } from './codes.ts';
import type { IdentityDb } from './db.ts';
import type { IdentityLimiters } from './limiter.ts';

export interface IdentityContext {
  readonly db: IdentityDb;
  readonly logger: Logger;
  readonly clock: Clock;
  readonly outbox: Outbox;
  readonly limiters: IdentityLimiters;
  readonly codeKeys: CodeKeys;
}

// What a player sees of a profile: its key, its username and its avatar.
export interface ProfileView {
  readonly profileId: string;
  readonly username: string;
  readonly avatar: string;
}

export type Limited = { readonly kind: 'limited'; readonly retryAfterSeconds: number };
export type Unavailable = { readonly kind: 'unavailable' };

export const MINUTE_MS = 60_000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

// LOCK ORDER (every transaction of this module, so two of them never wait on each other in a cycle):
//   1. the profile row: FOR UPDATE to delete it or its devices (deleteMe, retention, signout), FOR NO KEY UPDATE to
//      replace its live link code (createLinkCode, recover), FOR KEY SHARE to put it on a device (redeemLinkCode);
//   2. then device rows and link-code rows of that profile (UPDATE, DELETE, a cascade, or FOR KEY SHARE).
// A row of rank 2 is never locked before its profile: redeemLinkCode reads the code's profile id without a lock, locks
// the profile, then consumes the code. The invite paths lock no existing profile: they consume the invite row, insert
// the new profile, then take a device row. A deadlock (40P01) that still happens answers 503 (platform/http.ts), and a
// redemption gives its rate points back first.

// Thrown inside a transaction to roll it back with an answer.
export class Refusal<T> extends Error {
  readonly outcome: T;
  constructor(outcome: T & { readonly kind: string }) {
    super(outcome.kind);
    this.outcome = outcome;
  }
}

// PostgreSQL's unique_violation (SQLSTATE 23505) on the named constraint.
export function isUniqueViolation(error: unknown, constraint: string): boolean {
  const pg = error as { code?: unknown; constraint?: unknown } | undefined;
  return pg?.code === '23505' && pg.constraint === constraint;
}
