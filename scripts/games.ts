// The one list of games (packet uat-stack, U1): a folder of `games/` with a `game.json` is a game, as the hub's build
// counts them (apps/play/scripts/hub-games.ts). uat, the lab, conformance and CI take it from here. No file names a game
// by hand: the few that cannot read the folder, such as the chart's values, are written by `--write`, and
// scripts/games.test.ts says when they are out of date. It imports nothing but Node's own: CI plans its suites before
// anything is installed. Whether a manifest is right is the hub's build to say.
//
//   node scripts/games.ts [players' origin]   the lines a stack needs, such as TOHE_KNOWN_GAMES
//   node scripts/games.ts --write             after a game was added or taken away
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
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

/**
 * The element the kit taps to make a game save, `toheplay.savesAt` of its package.json; a variant has its game's. The
 * kit taps it three times in a row, so it stays there and takes a touch whatever the first one did.
 */
export function savesAt(root: string, folder: string): string | undefined {
  const own = JSON.parse(readFileSync(join(root, folder, 'package.json'), 'utf8')) as {
    toheplay?: { savesAt?: string };
  };
  const { capabilities } = JSON.parse(readFileSync(join(root, folder, 'game.json'), 'utf8')) as {
    capabilities?: readonly string[];
  };
  const selector = own.toheplay?.savesAt;
  if (!selector && capabilities?.includes('save')) {
    throw new Error(
      `${folder} saves, and nothing says how: give its package.json "toheplay": { "savesAt": "#<id>" }, an element ` +
        'that makes it save when it is tapped, and can be tapped three times in a row',
    );
  }
  return selector;
}

/** A list of games in a file that cannot read the folder: what finds it, and how it reads for these games. */
interface Written {
  readonly file: string;
  readonly finds: RegExp;
  readonly reads: (games: readonly ListedGame[]) => string;
}

const inValues = (games: readonly ListedGame[]) => `knownGames: ${knownGames(games)}`;
const WRITTEN: readonly Written[] = [
  {
    file: '.env.example',
    finds: /^TOHE_KNOWN_GAMES=.*$/m,
    reads: (games) => `TOHE_KNOWN_GAMES=${knownGames(games)}`,
  },
  { file: 'deploy/helm/toheplay/ci/values.yaml', finds: /^knownGames: .*$/m, reads: inValues },
  { file: 'deploy/cluster/values.yaml', finds: /^knownGames: .*$/m, reads: inValues },
  {
    // One host a line: on one line the fourth game would pass the width the formatter allows.
    file: 'deploy/cluster/values.yaml',
    finds: /(?<= {2}games:\n {4}tls:\n {6}- hosts:\n)( {10}- .*\n)+/,
    reads: (games) => games.map(({ id }) => `          - ${gameHost(id, 'toheplay.localhost')}\n`).join(''),
  },
];

/** Each of those files as it should be. */
export function writtenFiles(root: string): Map<string, string> {
  const games = gamesIn(root);
  const files = new Map<string, string>();
  for (const { file, finds, reads } of WRITTEN) {
    const text = files.get(file) ?? readFileSync(join(root, file), 'utf8');
    if (!finds.test(text)) throw new Error(`${file} has no place for the games like ${finds}`);
    files.set(
      file,
      text.replace(finds, () => reads(games)),
    );
  }
  return files;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const games = gamesIn(root);
  if (process.argv[2] === '--write') {
    for (const [file, text] of writtenFiles(root)) {
      if (readFileSync(join(root, file), 'utf8') === text) continue;
      writeFileSync(join(root, file), text);
      console.log(`games: wrote ${file}`);
    }
    console.log(`games: ${games.map(({ id }) => id).join(', ')}`);
    process.exit(0);
  }
  console.log(`TOHE_KNOWN_GAMES=${knownGames(games)}`);
  console.log(`TOHE_GAME_ORIGINS=${gameOrigins(games, process.argv[2] ?? 'https://toheplay.localhost:8443')}`);
}
