// Builds the whole HTTP app: the platform's routes, then each module's routes, through their index.ts. Modules
// register their outbox sources, subscriptions and job handlers here, in dependency order.
import { createIdentity, type IdentityModule, identityQueues } from './modules/identity/index.ts';
import { type Clock, systemClock } from './platform/clock.ts';
import type { Database } from './platform/db.ts';
import { healthRoutes } from './platform/health.ts';
import { createHttpApp, type HttpApp } from './platform/http.ts';
import type { JobRegistry, ScheduledQueue } from './platform/jobs.ts';
import type { Logger } from './platform/logger.ts';
import { OUTBOX_CLEANUP_QUEUE, Outbox, outboxQueues } from './platform/outbox.ts';

// Every scheduled queue of the app: `migrate` installs them, the API works on them.
export const scheduledQueues: readonly ScheduledQueue[] = [...outboxQueues, ...identityQueues];

export interface AppSettings {
  // TOHE_PLAYERS_ORIGIN: the exact Origin of the players' host (identity §5.3).
  readonly playersOrigin: string;
  // TOHE_TRUSTED_PROXY_HOPS: N of identity §6 for the players' host.
  readonly trustedProxyHops: number;
}

export interface AppDependencies {
  readonly db: Database;
  readonly logger: Logger;
  readonly settings: AppSettings;
  readonly clock?: Clock;
  // The process's outbox; main.ts starts its dispatcher. A fresh, never started one by default.
  readonly outbox?: Outbox;
  // Where modules register their job handlers; main.ts passes the pg-boss Jobs. Ignored by default.
  readonly jobs?: JobRegistry;
}

export interface App {
  readonly http: HttpApp;
  readonly outbox: Outbox;
  readonly identity: IdentityModule;
}

const noJobs: JobRegistry = { register: () => undefined };

export function buildApp({ db, logger, settings, clock = systemClock, outbox, jobs = noJobs }: AppDependencies): App {
  const events = outbox ?? new Outbox(db, logger, clock);
  jobs.register(OUTBOX_CLEANUP_QUEUE, async () => {
    const deleted = await events.cleanup();
    logger.info({ deleted }, 'outbox: clean-up done');
  });

  const http = createHttpApp(logger);
  http.route('/', healthRoutes(db, logger));

  const identity = createIdentity({
    db,
    logger,
    clock,
    outbox: events,
    jobs,
    playersOrigin: settings.playersOrigin,
    trustedProxyHops: settings.trustedProxyHops,
  });
  http.route('/', identity.routes);

  return { http, outbox: events, identity };
}
