// Where a game is served from: its own origin (ADR-0008, decision 1). `config.ts` binds it to the page and the build.
import type { GameOrigins } from './hub-game.ts';

/** The hub's page: its host with the port, and its origin. */
export interface HubPage {
  readonly host: string;
  readonly origin: string;
}

/**
 * The origin of the game `id`: the one the build's map names, or `https://<id>.games.<host>`, where `host` is the
 * players' host with its port. So `https://<id>.games.<players' host>` in prod and
 * `https://<id>.games.toheplay.localhost:8443` in dev (packet K5a, H3).
 *
 * Throws when that origin is the hub's own: `allow-scripts allow-same-origin` is safe only on a frame from another
 * origin, which could otherwise remove its own sandbox (Game Contract §6.1).
 */
export function originFor(id: string, page: HubPage, origins: GameOrigins | null): string {
  const origin = origins && Object.hasOwn(origins, id) ? (origins[id] as string) : `https://${id}.games.${page.host}`;
  if (origin === page.origin) {
    throw new Error(`play: the game "${id}" would be framed from the hub's own origin, ${origin} (contract §6.1)`);
  }
  return origin;
}
