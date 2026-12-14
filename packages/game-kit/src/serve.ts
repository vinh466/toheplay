// The games service (ADR-0008, decision 8; packet K9a, D3): every built game of a folder, one per host
// (`<id>.games.<rest>`), with the production headers of `headers.ts`, the one source. The `games` image runs its build,
// `dist/serve.js`; from the repository root, after `pnpm build`, `node packages/game-kit/src/serve.ts` runs it on
// `games/*/dist`. Settings, from the environment (docs/guides/development.md, "Images and chart"):
//
//   TOHE_PLAYERS_ORIGIN   required: the origin of the hub, in every game's `frame-ancestors`
//   TOHE_GAMES_HOST       the address to listen on; default 127.0.0.1, the image sets 0.0.0.0
//   TOHE_GAMES_PORT       default 7400; the image sets 8080
//   TOHE_GAMES_DIR        a folder of games, each built in `<folder>/dist/`; default `games` under the working directory
//
// It refuses to start, naming the setting, on a bad value or a folder that holds no built game. `GET /healthz` on a
// host that names no game answers `200 ok`, for the probes. It stops on SIGTERM or SIGINT.
import { resolve } from 'node:path';
import { isHttpOrigin } from './headers.ts';
import { findBuiltGames, type StaticServer, startHostGamesServer } from './server.ts';

/** The probes' path (packet K9a, D4). */
export const HEALTH_PATH = '/healthz';

export interface ServeConfig {
  readonly playersOrigin: string;
  readonly host: string;
  readonly port: number;
  readonly gamesDir: string;
}

/** The settings from `environment`, or the list of what is wrong with them. Never repeats a value. */
export function readServeConfig(
  environment: NodeJS.ProcessEnv,
  cwd = process.cwd(),
): { readonly ok: true; readonly config: ServeConfig } | { readonly ok: false; readonly problems: string[] } {
  const problems: string[] = [];
  const playersOrigin = environment.TOHE_PLAYERS_ORIGIN ?? '';
  if (!isHttpOrigin(playersOrigin)) {
    problems.push('TOHE_PLAYERS_ORIGIN: required, an http(s) origin with no path, such as https://toheplay.vn');
  }
  const host = environment.TOHE_GAMES_HOST || '127.0.0.1';
  const rawPort = environment.TOHE_GAMES_PORT || '7400';
  const port = Number(rawPort);
  if (!/^[0-9]+$/.test(rawPort) || port < 1 || port > 65_535) {
    problems.push('TOHE_GAMES_PORT: must be an integer from 1 to 65535');
  }
  const gamesDir = resolve(cwd, environment.TOHE_GAMES_DIR || 'games');
  if (problems.length > 0) return { ok: false, problems };
  return { ok: true, config: { playersOrigin, host, port, gamesDir } };
}

/** Starts the games service. Throws when the folder holds no built game, or a manifest is bad. */
export async function serveGames(config: ServeConfig): Promise<{ server: StaticServer; games: string[] }> {
  const games = findBuiltGames(config.gamesDir).map((game) => `${game.id}@${game.version}`);
  if (games.length === 0)
    throw new Error(`TOHE_GAMES_DIR: no built game (<folder>/dist/game.json) in ${config.gamesDir}`);
  const server = await startHostGamesServer({
    gamesDir: config.gamesDir,
    playersOrigin: config.playersOrigin,
    host: config.host,
    port: config.port,
    healthPath: HEALTH_PATH,
    recordRequests: false,
  });
  return { server, games };
}

async function main(): Promise<void> {
  const read = readServeConfig(process.env);
  if (!read.ok) {
    console.error(`games: invalid configuration:\n  ${read.problems.join('\n  ')}`);
    process.exit(1);
  }
  const { config } = read;
  let started: Awaited<ReturnType<typeof serveGames>>;
  try {
    started = await serveGames(config);
  } catch (error) {
    console.error(`games: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  }
  console.log(`games: ${started.games.join(', ')} on ${config.host}:${config.port}, by host (<id>.games.<host>)`);
  let stopping = false;
  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.once(signal, () => {
      if (stopping) return;
      stopping = true;
      void started.server.close().then(
        () => process.exit(0),
        () => process.exit(1),
      );
    });
  }
}

if (import.meta.main) await main();
