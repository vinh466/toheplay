// Builds the whole HTTP app: the platform's routes, then each module's routes, through their index.ts. Modules
// register their outbox sources, subscriptions and job handlers here, in dependency order.
import { createIdentity, type IdentityModule, type OidcProvider } from './modules/identity/index.ts';
import { createSaves, type SavesModule, savesBodyLimits } from './modules/saves/index.ts';
import { type Clock, systemClock } from './platform/clock.ts';
import type { KnownGame, OidcSettings } from './platform/config.ts';
import type { Database } from './platform/db.ts';
import { healthRoutes } from './platform/health.ts';
import { createHttpApp, type HttpApp } from './platform/http.ts';
import type { JobRegistry } from './platform/jobs.ts';
import type { Logger } from './platform/logger.ts';
import { OUTBOX_CLEANUP_QUEUE, Outbox } from './platform/outbox.ts';

export interface AppSettings {
  // TOHE_PLAYERS_ORIGIN: the exact Origin of the players' host (identity §5.3).
  readonly playersOrigin: string;
  // TOHE_IDENTITY_CODE_KEY, decoded: the key of the invite codes' and accounts' MACs (identity §3). Never logged.
  readonly identityCodeKey: Buffer;
  // TOHE_OIDC_*: the sign-in provider (identity §4.1).
  readonly oidc: OidcSettings;
  // TOHE_KNOWN_GAMES: the games the saves module accepts pushes for (packet K11, V4).
  readonly knownGames: readonly KnownGame[];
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
  // Tests may stand in for the sign-in provider; by default the real one, from settings.oidc.
  readonly oidcProvider?: OidcProvider;
}

export interface App {
  readonly http: HttpApp;
  readonly outbox: Outbox;
  readonly identity: IdentityModule;
  readonly saves: SavesModule;
}

const noJobs: JobRegistry = { register: () => undefined };

export function buildApp({
  db,
  logger,
  settings,
  clock = systemClock,
  outbox,
  jobs = noJobs,
  oidcProvider,
}: AppDependencies): App {
  const events = outbox ?? new Outbox(db, logger, clock);
  jobs.register(OUTBOX_CLEANUP_QUEUE, async () => {
    const deleted = await events.cleanup();
    logger.info({ deleted }, 'outbox: clean-up done');
  });

  const http = createHttpApp(logger, {
    allowedOrigin: settings.playersOrigin,
    bodyLimitOverrides: savesBodyLimits,
  });
  http.route('/', healthRoutes(db, logger));

  const identity = createIdentity({
    db,
    logger,
    clock,
    outbox: events,
    jobs,
    codeKey: settings.identityCodeKey,
    playersOrigin: settings.playersOrigin,
    oidc: settings.oidc,
    ...(oidcProvider === undefined ? {} : { provider: oidcProvider }),
  });
  http.route('/', identity.routes);

  const saves = createSaves({ db, logger, clock, outbox: events, identity, knownGames: settings.knownGames });
  http.route('/', saves.routes);

  return { http, outbox: events, identity, saves };
}
