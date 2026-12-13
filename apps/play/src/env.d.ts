// Types of what the build provides: the games module (vite.config.ts, H3) and the E2E flag (H16).

declare module 'virtual:toheplay/games' {
  import type { GameOrigins, HubGame } from './hub-game.ts';
  /** Every game the hub knows, sorted by id. */
  export const games: readonly HubGame[];
  /** The origin of each game when the build set `VITE_TOHE_GAME_ORIGINS`, otherwise `null`. */
  export const origins: GameOrigins | null;
}

/** True only in the E2E build, which exposes `window.__toheTest`. */
declare const __TOHE_E2E__: boolean;
