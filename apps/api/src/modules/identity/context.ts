// What every part of the identity module works with, built once by createIdentity (index.ts).
import type { Clock } from '../../platform/clock.ts';
import type { Logger } from '../../platform/logger.ts';
import type { Outbox } from '../../platform/outbox.ts';
import type { CodeKeys } from './codes.ts';
import type { IdentityDb } from './db.ts';
import type { IdentityLimiters } from './limiter.ts';
import type { OidcProvider } from './oidc.ts';

export interface IdentityContext {
  readonly db: IdentityDb;
  readonly logger: Logger;
  readonly clock: Clock;
  readonly outbox: Outbox;
  readonly limiters: IdentityLimiters;
  readonly codeKeys: CodeKeys;
  // The sign-in provider (§4.1).
  readonly provider: OidcProvider;
}

// What a player sees of a profile: its key, its username and its avatar.
export interface ProfileView {
  readonly profileId: string;
  readonly username: string;
  readonly avatar: string;
}

// What the device's own profile says of itself: also whether it may let new people in (ADR-0022).
export interface MeView extends ProfileView {
  readonly canInvite: boolean;
}

export type Limited = { readonly kind: 'limited'; readonly retryAfterSeconds: number };
export type Unavailable = { readonly kind: 'unavailable' };

export const MINUTE_MS = 60_000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

// LOCK ORDER (every transaction of this module, so two of them never wait on each other in a cycle):
//   1. the profile row: FOR UPDATE to delete it or its devices (deleteMe, retention, signout), FOR KEY SHARE to put it
//      on a device (a sign-in of a bound account, sign-in.ts);
//   2. then device rows (UPDATE, DELETE, a cascade).
// A device row is never locked before its profile. A sign-in with an invite locks no existing profile: it consumes the
// invite row, inserts the new profile, then takes a device row. A deadlock (40P01) that still happens answers 503
// (platform/http.ts), and a sign-in with an invite gives its rate points back first.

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
