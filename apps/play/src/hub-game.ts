// A game the hub knows, as the build reads it from the game's manifest (packet K5a, H3). No `catalog` module yet.
import type { Capability } from '@toheplay/contract';

export interface HubGame {
  readonly id: string;
  readonly version: string;
  /** The entry HTML file, relative to the game's folder. */
  readonly entry: string;
  readonly title: { readonly vi: string; readonly en: string };
  readonly capabilities: readonly Capability[];
  /** The game's save budget, in bytes (contract §8). */
  readonly saveBytes: number;
}

/** A map from game id to the origin that serves it, when the build sets one (`VITE_TOHE_GAME_ORIGINS`). */
export type GameOrigins = Readonly<Record<string, string>>;
