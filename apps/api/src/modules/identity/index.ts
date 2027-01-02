// The identity module's public entry point (identity spec; packets K8, K8b and identity-oidc): the model of ADR-0009
// with sign-in by ADR-0012. Other modules use the resolver, the save-push limit, the event types and nothing else; they
// never read identity's tables. The owner's commands (§4.6) are exported for src/identity-cli.ts.
import type { OpenAPIHono } from '@hono/zod-openapi';
import type { Context } from 'hono';
import type { Clock } from '../../platform/clock.ts';
import type { OidcSettings } from '../../platform/config.ts';
import type { Database } from '../../platform/db.ts';
import type { JobRegistry, ScheduledQueue } from '../../platform/jobs.ts';
import type { Logger } from '../../platform/logger.ts';
import type { Outbox } from '../../platform/outbox.ts';
import { codeKeys } from './codes.ts';
import type { IdentityContext } from './context.ts';
import { IDENTITY_MODULE, identityDb } from './db.ts';
import { type ResolvedProfile, resolveProfile } from './devices.ts';
import { createIdentityLimiters, type IdentityLimiters, type LimitOutcome } from './limiter.ts';
import { createOidcProvider, type OidcProvider } from './oidc.ts';
import { type RetentionResult, runRetention } from './profiles.ts';
import { identityRoutes } from './routes.ts';

export type { ResolvedProfile } from './devices.ts';
export { PROFILE_DELETED, type ProfileDeletedEvent } from './events.ts';
// The pattern of a profile id (a UUIDv4, §3.2), for other modules' OpenAPI path parameters.
export { UUID_V4_PATTERN as PROFILE_ID_PATTERN } from './ids.ts';
export type { CreatedInvite } from './invites.ts';
export type { LimitOutcome } from './limiter.ts';
export { SAVE_PUSH_POINTS, SAVE_PUSH_WINDOW_SECONDS } from './limiter.ts';
export { identityMigrations } from './migrations/index.ts';
export type { OidcProvider, ProvenAccount, SignInChecks } from './oidc.ts';
export { SignInError } from './oidc.ts';
export {
  createOwnerCommands,
  type LiveInvite,
  OwnerCommandError,
  type OwnerCommands,
  type OwnerCommandsDependencies,
  type SignedOut,
} from './owner.ts';
export type { RetentionResult } from './profiles.ts';

// The daily retention of §4.5 step 2, at 03:15 UTC.
export const RETENTION_QUEUE = 'identity.retention';
export const identityQueues: readonly ScheduledQueue[] = [{ name: RETENTION_QUEUE, cron: '15 3 * * *' }];

export interface IdentityDependencies {
  readonly db: Database;
  readonly logger: Logger;
  readonly clock: Clock;
  readonly outbox: Outbox;
  readonly jobs: JobRegistry;
  // TOHE_IDENTITY_CODE_KEY, decoded (§3). The origin check of §5.3 runs in platform/http.ts.
  readonly codeKey: Buffer;
  // TOHE_PLAYERS_ORIGIN, for the redirect URI (§4.1).
  readonly playersOrigin: string;
  // The sign-in provider's settings (§4.1).
  readonly oidc: OidcSettings;
  readonly limiters?: IdentityLimiters;
  // Tests may stand in for the provider; by default the real one, from `oidc`.
  readonly provider?: OidcProvider;
}

export interface IdentityModule {
  // Mounted on the app at '/'; every path starts with /identity.
  readonly routes: OpenAPIHono;
  // The one way another module learns which profile a request may act on: the profile the request's device holds.
  // Throws 404 {"error":"not_found"} otherwise. It is also the request's proof of use: it keeps the device and the
  // profile from retention and renews the device cookie (§4.2, §5.2). Call it on every request that acts as a profile.
  resolveProfile(c: Context, profileId: string): Promise<ResolvedProfile>;
  // One point of the save-push limit (§6, `save_push:<profile id>`; packet K11, V6). Call it only with a profile the
  // resolver returned. `unavailable` means the store cannot be reached: the caller fails closed with 503.
  limitSavePush(profileId: string): Promise<LimitOutcome>;
  // The retention job's work, also run by the job `identity.retention`.
  runRetention(): Promise<RetentionResult>;
}

export function createIdentity(deps: IdentityDependencies): IdentityModule {
  deps.outbox.addSource(IDENTITY_MODULE);
  const limiters = deps.limiters ?? createIdentityLimiters(deps.db);
  const ctx: IdentityContext = {
    db: identityDb(deps.db),
    logger: deps.logger,
    clock: deps.clock,
    outbox: deps.outbox,
    limiters,
    codeKeys: codeKeys(deps.codeKey),
    provider: deps.provider ?? createOidcProvider(deps.oidc, deps.playersOrigin, deps.logger),
  };
  deps.jobs.register(RETENTION_QUEUE, async () => {
    await runRetention(ctx);
  });
  return {
    routes: identityRoutes(ctx),
    resolveProfile: (c, profileId) => resolveProfile(ctx, c, profileId),
    limitSavePush: (profileId) => limiters.savePush.consume(profileId),
    runRetention: () => runRetention(ctx),
  };
}
