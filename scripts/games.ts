// The one list of games (packet uat-stack, U1): a folder of `games/` with a `game.json` is a game, as the hub's build
// counts them (apps/play/scripts/hub-games.ts). uat, the lab, conformance and CI take it from here; what names games
// by hand, such as the chart's values, is held to it by scripts/games.test.ts. It reads files only, with no import but
// Node's: CI plans its suites before anything is installed. Whether a manifest is right is the hub's build to say.
//
//   node scripts/games.ts [players' origin]   the lines a stack needs, such as TOHE_KNOWN_GAMES
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface ListedGame {
  /** Its id, and the name of its folder. */
  readonly id: string;
  readonly version: string;
  /** The page the hub frames, inside the game's build. */
  readonly entry: string;
  /** Its save budget, when it asks for another than the platform's (Game Contract §8). */
  readonly saveBytes: number | undefined;
}

/** The folders of `games/` that are games, in order; nothing in them is read. */
export function gameFolders(root: string): string[] {
  return readdirSync(join(root, 'games'))
    .sort()
    .filter((folder) => existsSync(join(root, 'games', folder, 'game.json')));
}

/** Every game of the repository at `root`, by id. */
export function gamesIn(root: string): ListedGame[] {
  return gameFolders(root).map((folder) => {
    const manifest = JSON.parse(readFileSync(join(root, 'games', folder, 'game.json'), 'utf8')) as {
      id: string;
      version: string;
      entry: string;
      budgets?: { saveBytes?: number };
    };
    // Commands take a game by its folder, addresses by its id: two names for one game would part them.
    if (manifest.id !== folder)
      throw new Error(`games/${folder}/game.json has the id "${manifest.id}", not "${folder}"`);
    const { id, version, entry, budgets } = manifest;
    return { id, version, entry, saveBytes: budgets?.saveBytes };
  });
}

/** TOHE_KNOWN_GAMES of the API, and the chart's `knownGames`: `id`, or `id:saveBytes` for a budget of its own. */
export function knownGames(games: readonly Pick<ListedGame, 'id' | 'saveBytes'>[]): string {
  return games.map(({ id, saveBytes }) => (saveBytes === undefined ? id : `${id}:${saveBytes}`)).join(',');
}

/** The host a game is served from, one level below the players' host (ADR-0010). */
export function gameHost(id: string, playersHost: string): string {
  return `game-${id}.${playersHost}`;
}

/** TOHE_GAME_ORIGINS of the web image: each game's origin, beside the players' origin. */
export function gameOrigins(games: readonly ListedGame[], playersOrigin: string): string {
  const { protocol, host } = new URL(playersOrigin);
  return games.map(({ id }) => `${protocol}//${gameHost(id, host)}`).join(' ');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const games = gamesIn(resolve(dirname(fileURLToPath(import.meta.url)), '..'));
  console.log(`TOHE_KNOWN_GAMES=${knownGames(games)}`);
  console.log(`TOHE_GAME_ORIGINS=${gameOrigins(games, process.argv[2] ?? 'https://toheplay.localhost:8443')}`);
}
