// What the build tells the hub about the games (packet K5a, H3): every `<dir>/*/game.json`, validated against the
// Game Contract, and the optional map of game origins from `VITE_TOHE_GAME_ORIGINS`. Any problem throws, and so fails
// the build. vite.config.ts serves the result as the module `virtual:toheplay/games`.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { manifestSchema } from '@toheplay/contract';
import type { GameOrigins, HubGame } from '../src/hub-game.ts';

/**
 * Ids no game may take: they are the hub's own paths under `/play/` (the routes of `src/main.tsx` and the folders of
 * the build), so a game with one could never be opened.
 */
export const RESERVED_GAME_IDS: ReadonlySet<string> = new Set(['join', 'auth', 'me', 'invite', 'assets', 'icons']);

/** Every game under the given folders, sorted by id. A folder without `game.json` is skipped. */
export function loadHubGames(dirs: readonly string[]): HubGame[] {
  const games = new Map<string, HubGame>();
  for (const dir of dirs) {
    for (const folder of readdirSync(dir).sort()) {
      const path = join(dir, folder, 'game.json');
      if (!statSync(join(dir, folder)).isDirectory()) continue;
      let text: string;
      try {
        text = readFileSync(path, 'utf8');
      } catch {
        continue;
      }
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch (error) {
        throw new Error(`play: the manifest ${path} is not JSON`, { cause: error });
      }
      const result = manifestSchema.safeParse(json);
      if (!result.success) {
        const issues = result.error.issues.map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`);
        throw new Error(`play: the manifest ${path} is invalid: ${issues.join('; ')}`);
      }
      const m = result.data;
      if (RESERVED_GAME_IDS.has(m.id))
        throw new Error(`play: the id "${m.id}" is one of the hub's own paths (${path})`);
      if (games.has(m.id)) throw new Error(`play: two games have the id "${m.id}" (${path})`);
      games.set(m.id, {
        id: m.id,
        version: m.version,
        entry: m.entry,
        title: m.title,
        capabilities: m.capabilities,
        saveBytes: m.budgets.saveBytes,
        orientation: m.orientation,
        screen: m.screen,
        ...(m.cover === undefined ? {} : { cover: m.cover }),
        ...(m.poster === undefined ? {} : { poster: m.poster }),
        ...(m.logo === undefined ? {} : { logo: m.logo }),
        ...(m.hook === undefined ? {} : { hook: m.hook }),
      });
    }
  }
  return [...games.values()].sort((a, b) => a.id.localeCompare(b.id));
}

function isHttpOrigin(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return (url.protocol === 'https:' || url.protocol === 'http:') && url.origin === value;
  } catch {
    return false;
  }
}

/**
 * The origins of `VITE_TOHE_GAME_ORIGINS`, a JSON object from game id to origin, or `null` when it is unset or empty.
 * When set, it must name an `http(s)` origin for every game, no two games may share one (ADR-0008, decision 2), and
 * none may be `hubOrigin`, the players' origin when the build knows it (contract §6.1). The page checks the default
 * origins again at run time (`originFor`).
 */
export function parseGameOrigins(
  raw: string | undefined,
  games: readonly HubGame[],
  hubOrigin?: string,
): GameOrigins | null {
  if (raw === undefined || raw.trim() === '') return null;
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch (error) {
    throw new Error('play: VITE_TOHE_GAME_ORIGINS is not JSON', { cause: error });
  }
  if (typeof json !== 'object' || json === null || Array.isArray(json)) {
    throw new Error('play: VITE_TOHE_GAME_ORIGINS must be a JSON object from game id to origin');
  }
  const origins = json as Record<string, unknown>;
  for (const [id, origin] of Object.entries(origins)) {
    if (!isHttpOrigin(origin)) throw new Error(`play: VITE_TOHE_GAME_ORIGINS gives "${id}" no http(s) origin`);
  }
  const missing = games.filter((game) => !Object.hasOwn(origins, game.id)).map((game) => game.id);
  if (missing.length > 0) throw new Error(`play: VITE_TOHE_GAME_ORIGINS names no origin for ${missing.join(', ')}`);
  const values = Object.values(origins) as string[];
  if (new Set(values).size !== values.length) throw new Error('play: two games share an origin');
  const onHub = games.filter((game) => origins[game.id] === hubOrigin).map((game) => game.id);
  if (onHub.length > 0) {
    throw new Error(`play: VITE_TOHE_GAME_ORIGINS gives ${onHub.join(', ')} the hub's own origin (contract §6.1)`);
  }
  return Object.fromEntries(games.map((game) => [game.id, origins[game.id] as string]));
}
