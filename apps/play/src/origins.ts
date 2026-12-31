// Where a game is served from: its own origin (ADR-0008; its shape, ADR-0010 decision 1). `config.ts` binds it to the
// page and the build.
import { GAME_HOST_PREFIX } from '@toheplay/contract';
import type { GameOrigins } from './hub-game.ts';

/** The hub's page: its host with the port, and its origin. */
export interface HubPage {
  readonly host: string;
  readonly origin: string;
}

/**
 * The origin of the game `id`: the one the build's map names, or `https://game-<id>.<host>`, where `host` is the
 * players' host with its port. So `https://game-<id>.<players' host>` in prod and
 * `https://game-<id>.toheplay.localhost:8443` in dev (packet K5a, H3; ADR-0010). A hub opened over `http:`, which only
 * a name under `.localhost` is (ADR-0020 §5), frames its games over `http:` too.
 *
 * Throws when that origin is the hub's own: `allow-scripts allow-same-origin` is safe only on a frame from another
 * origin, which could otherwise remove its own sandbox (Game Contract §6.1).
 */
export function originFor(id: string, page: HubPage, origins: GameOrigins | null): string {
  const scheme = page.origin.startsWith('http:') ? 'http' : 'https';
  const origin =
    origins && Object.hasOwn(origins, id)
      ? (origins[id] as string)
      : `${scheme}://${GAME_HOST_PREFIX}${id}.${page.host}`;
  if (origin === page.origin) {
    throw new Error(`play: the game "${id}" would be framed from the hub's own origin, ${origin} (contract §6.1)`);
  }
  return origin;
}
