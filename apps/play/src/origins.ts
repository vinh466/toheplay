// Where a game is served from: its own origin (ADR-0008, decision 1). `config.ts` binds it to the page and the build.
import type { GameOrigins } from './hub-game.ts';

/**
 * The origin of the game `id`: the one the build's map names, or `https://<id>.games.<host>`, where `host` is the
 * players' host with its port. So `https://<id>.games.<players' host>` in prod and
 * `https://<id>.games.toheplay.localhost:8443` in dev (packet K5a, H3).
 */
export function originFor(id: string, host: string, origins: GameOrigins | null): string {
  const set = origins?.[id];
  if (set !== undefined) return set;
  return `https://${id}.games.${host}`;
}
