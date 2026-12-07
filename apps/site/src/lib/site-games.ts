// The games of this build: the content entries joined with the manifests under the repository's `games/` folder.
// A problem throws and fails the build (packet K6, S3). Not cached, so `astro dev` picks up an edited manifest.
import { gameEntries } from '../content/games/index.ts';
import { loadGames, type SiteGame } from './games.ts';

/** Set by `vite.define` in astro.config.ts. */
declare const __TOHE_GAMES_DIR__: string;

export function siteGames(): SiteGame[] {
  return loadGames(gameEntries, __TOHE_GAMES_DIR__);
}
