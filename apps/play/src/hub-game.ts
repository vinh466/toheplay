// A game the hub knows, as the build reads it from the game's manifest (packet K5a, H3). No `catalog` module yet.
import type { Capability, Orientation, Screen } from '@toheplay/contract';

export interface HubGame {
  readonly id: string;
  readonly version: string;
  /** The entry HTML file, relative to the game's folder. */
  readonly entry: string;
  readonly title: { readonly vi: string; readonly en: string };
  readonly capabilities: readonly Capability[];
  /** The game's save budget, in bytes (contract §8). */
  readonly saveBytes: number;
  /** How the game wants the screen held (ADR-0013). */
  readonly orientation: Orientation;
  /** Whether the hub's bar stays above the running game, or the game holds the whole screen (ADR-0018). */
  readonly screen: Screen;
  /** The cover image, a path relative to the game's folder, when the game has one (ADR-0013). */
  readonly cover?: string;
  /** An upright picture, and the title in the game's own lettering: paths like `cover` (look §5). */
  readonly poster?: string;
  readonly logo?: string;
  /** One line under the title on the shelf, when the game has one (ADR-0013). */
  readonly hook?: { readonly vi: string; readonly en: string };
}

/** A map from game id to the origin that serves it, when the build sets one (`VITE_TOHE_GAME_ORIGINS`). */
export type GameOrigins = Readonly<Record<string, string>>;
