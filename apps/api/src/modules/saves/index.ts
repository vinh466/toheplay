// The saves module's public entry point (packet K11; docs/architecture/contracts/save-sync.md): one save per profile
// and game, synced by compare-and-set on a revision. It reaches identity only through identity's index.ts (the
// resolver, the save-push limit and the `identity.profile_deleted` event) and never reads identity's tables.
import type { OpenAPIHono } from '@hono/zod-openapi';
import { MAX_SAVE_BYTES } from '@toheplay/contract';
import type { Clock } from '../../platform/clock.ts';
import type { KnownGame } from '../../platform/config.ts';
import type { Database } from '../../platform/db.ts';
import type { BodyLimitOverride } from '../../platform/http.ts';
import type { Logger } from '../../platform/logger.ts';
import type { Outbox } from '../../platform/outbox.ts';
import { PROFILE_DELETED, type ProfileDeletedEvent } from '../identity/index.ts';
import { savesDb } from './db.ts';
import { type SavesEnv, type SavesIdentity, savesRoutes } from './routes.ts';
import { SaveStore } from './store.ts';

export { savesMigrations } from './migrations/index.ts';
export type { SavesEnv, SavesIdentity } from './routes.ts';

// The largest body a push may carry: the largest save budget plus 4 KiB for the envelope and JSON escapes (V4). It
// is checked on the raw stream, before anything parses the body.
export const SAVES_BODY_LIMIT_BYTES = MAX_SAVE_BYTES + 4 * 1024;
// For createHttpApp: the routes of this module take bodies up to SAVES_BODY_LIMIT_BYTES, announced by Content-Length
// (411 otherwise), so a push is refused on its header and never buffered before the resolver runs (save sync §3.1).
export const savesBodyLimits: readonly BodyLimitOverride[] = [
  { pathPrefix: '/api/saves/', maxBytes: SAVES_BODY_LIMIT_BYTES, requireContentLength: true },
];

// The subscriber name of the `identity.profile_deleted` handler.
export const SAVES_PROFILE_DELETED_SUBSCRIBER = 'saves.profile-deleted';

export interface SavesDependencies {
  readonly db: Database;
  readonly logger: Logger;
  readonly clock: Clock;
  readonly outbox: Outbox;
  readonly identity: SavesIdentity;
  // TOHE_KNOWN_GAMES: the only games a push is accepted for, each with its save budget (V4).
  readonly knownGames: readonly KnownGame[];
}

export interface SavesModule {
  // Mounted on the app at '/'; every path starts with /saves.
  readonly routes: OpenAPIHono<SavesEnv>;
}

// Builds the module and subscribes it to `identity.profile_deleted`. Call it while building the app, after identity
// and before anything is emitted.
export function createSaves(deps: SavesDependencies): SavesModule {
  const store = new SaveStore(savesDb(deps.db), deps.clock);
  deps.outbox.subscribe<ProfileDeletedEvent>(PROFILE_DELETED, SAVES_PROFILE_DELETED_SUBSCRIBER, async (event) => {
    await store.dropProfile(event.payload.profileId);
  });
  const knownGames = new Map(deps.knownGames.map((game) => [game.id, game]));
  return { routes: savesRoutes({ store, identity: deps.identity, knownGames, logger: deps.logger }) };
}
