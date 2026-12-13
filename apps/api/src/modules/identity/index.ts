// The identity module's public entry point (identity spec; packet K8). Device profiles only, as the spec marks [M0].
// Other modules use the resolver, the event types and nothing else; they never read identity's tables.
import type { OpenAPIHono } from '@hono/zod-openapi';
import type { Context } from 'hono';
import type { Clock } from '../../platform/clock.ts';
import type { Database } from '../../platform/db.ts';
import type { JobRegistry, ScheduledQueue } from '../../platform/jobs.ts';
import type { Logger } from '../../platform/logger.ts';
import type { Outbox } from '../../platform/outbox.ts';
import { IDENTITY_SCHEMA, identityDb } from './db.ts';
import { DeviceProfiles, type ResolvedProfile } from './device-profiles.ts';
import { createIdentityLimiters, type IdentityLimiters, type LimitOutcome } from './limiter.ts';
import { emptyNameFilter, type NameFilter } from './names.ts';
import { identityRoutes } from './routes.ts';

export type { ResolvedProfile } from './device-profiles.ts';
export type { LimitOutcome } from './limiter.ts';
export { SAVE_PUSH_POINTS, SAVE_PUSH_WINDOW_SECONDS } from './limiter.ts';
export { identityMigrations } from './migrations/index.ts';
// The pattern of a profile id (a UUIDv4, §4.1), for other modules' OpenAPI path parameters.
export { UUID_V4_PATTERN as PROFILE_ID_PATTERN } from './routes.ts';

// Events (§3.10), written to identity.outbox in the transaction of the change. Subscribe with
// `outbox.subscribe<ProfileDeletedEvent>(PROFILE_DELETED, '<module>.<what>', handler)`; handlers are idempotent.
export const PROFILE_DELETED = 'identity.profile_deleted';
// A profile was deleted by any path: a user's delete, the retention job, a device's deletion.
export interface ProfileDeletedEvent {
  readonly type: typeof PROFILE_DELETED;
  readonly payload: { readonly profileId: string };
}

// The daily retention of §4.1 step 10, at 03:15 UTC.
export const RETENTION_QUEUE = 'identity.retention';
export const identityQueues: readonly ScheduledQueue[] = [{ name: RETENTION_QUEUE, cron: '15 3 * * *' }];

export interface IdentityDependencies {
  readonly db: Database;
  readonly logger: Logger;
  readonly clock: Clock;
  readonly outbox: Outbox;
  readonly jobs: JobRegistry;
  // TOHE_TRUSTED_PROXY_HOPS (§6). The origin check of §5.3 runs in platform/http.ts.
  readonly trustedProxyHops: number;
  readonly nameFilter?: NameFilter;
  readonly limiters?: IdentityLimiters;
}

export interface IdentityModule {
  // Mounted on the app at '/'; every path starts with /identity.
  readonly routes: OpenAPIHono;
  // The one way another module learns which profile a request may act on. Throws 404 {"error":"not_found"}
  // otherwise. It is also the request's proof of use: it keeps the device and the profile from retention and renews
  // the device cookie (§3.1, §3.3, §5.2). Call it on every request that acts as a profile.
  resolveProfile(c: Context, profileId: string): Promise<ResolvedProfile>;
  // One point of the save-push limit (§6, `save_push:<profile id>`; packet K11, V6). Call it only with a profile the
  // resolver returned. `unavailable` means the store cannot be reached: the caller fails closed with 503.
  limitSavePush(profileId: string): Promise<LimitOutcome>;
  // The retention job's work, also run by the job `identity.retention`.
  runRetention(): Promise<{ readonly profiles: number; readonly devices: number }>;
}

export function createIdentity(deps: IdentityDependencies): IdentityModule {
  const db = identityDb(deps.db);
  deps.outbox.addSource(IDENTITY_SCHEMA);
  const limiters = deps.limiters ?? createIdentityLimiters(deps.db);
  const profiles = new DeviceProfiles({
    db,
    logger: deps.logger,
    clock: deps.clock,
    outbox: deps.outbox,
    limiters,
    nameFilter: deps.nameFilter ?? emptyNameFilter,
    trustedProxyHops: deps.trustedProxyHops,
  });
  deps.jobs.register(RETENTION_QUEUE, async () => {
    await profiles.runRetention();
  });
  return {
    routes: identityRoutes(profiles),
    resolveProfile: (c, profileId) => profiles.resolveProfile(c, profileId),
    limitSavePush: (profileId) => limiters.savePush.consume(profileId),
    runRetention: () => profiles.runRetention(),
  };
}
