// The hub's settings, bound to the page and the build (packet K5a, H3).
import { games, origins } from 'virtual:toheplay/games';
import type { HubGame } from './hub-game.ts';
import { originFor } from './origins.ts';

export { games };

/** The game with this id, or `undefined`. */
export function findGame(id: string | undefined): HubGame | undefined {
  return games.find((game) => game.id === id);
}

/**
 * The game's own origin (ADR-0008): every caller, the frame seam included, uses this one function. Throws when it is
 * the hub's own origin.
 */
export function gameOrigin(id: string): string {
  return originFor(id, location, origins);
}
