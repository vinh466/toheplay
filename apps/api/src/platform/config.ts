// The API's configuration, read once from the environment at start. `pnpm dev` and `pnpm db:migrate` load the root
// .env first when it exists (docs/guides/development.md, "API").
import { DEFAULT_SAVE_BYTES, GAME_ID_PATTERN, MAX_ID_LENGTH, MAX_SAVE_BYTES } from '@toheplay/contract';
import { z } from 'zod';

export const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;

const environmentSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/, error: 'must be a postgres:// or postgresql:// URL' }),
  TOHE_API_HOST: z.string().min(1).default('127.0.0.1'),
  TOHE_API_PORT: z.coerce.number().int().min(1).max(65_535).default(7100),
  LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
  // The exact Origin the CSRF check of identity §5.3 expects on the players' host: scheme, host and port, nothing
  // else. Never derived from the request's Host header. Required by the API (loadApiConfig), not by migrate.
  TOHE_PLAYERS_ORIGIN: z
    .string()
    .refine(isExactHttpsOrigin, 'must be an https:// origin with no path, query or trailing slash')
    .optional(),
  // N of identity §6: how many proxies in front of the API append to X-Forwarded-For. Required by the API.
  TOHE_TRUSTED_PROXY_HOPS: z.coerce.number().int().min(0).max(10).optional(),
  // The games the `saves` module accepts saves for, until the `catalog` module exists (packet K11, V4). Unset or
  // empty: none.
  TOHE_KNOWN_GAMES: z
    .string()
    .optional()
    .transform((value, context) => {
      const parsed = parseKnownGames(value ?? '');
      if (parsed.ok) return parsed.games;
      context.issues.push({ code: 'custom', message: parsed.message, input: value });
      return z.NEVER;
    }),
});

// A game the API accepts saves for, with its save budget in UTF-8 bytes (Game Contract §8).
export interface KnownGame {
  readonly id: string;
  readonly saveBytes: number;
}

export type KnownGamesResult =
  | { readonly ok: true; readonly games: readonly KnownGame[] }
  | { readonly ok: false; readonly message: string };

// TOHE_KNOWN_GAMES: a comma-separated list of `id` or `id:saveBytes` (spaces around an entry are ignored). An id is a
// manifest id (Game Contract §3); saveBytes is an integer from 1 to MAX_SAVE_BYTES, DEFAULT_SAVE_BYTES when left out.
// An empty or blank value is an empty list. The message names the entry by its position, never by its text.
export function parseKnownGames(value: string): KnownGamesResult {
  if (value.trim() === '') return { ok: true, games: [] };
  const games: KnownGame[] = [];
  const seen = new Set<string>();
  const entries = value.split(',');
  for (const [index, raw] of entries.entries()) {
    const position = `entry ${index + 1}`;
    const match = /^([^:]*)(?::(.*))?$/.exec(raw.trim());
    const id = match?.[1] ?? '';
    const bytes = match?.[2];
    if (id.length > MAX_ID_LENGTH || !GAME_ID_PATTERN.test(id)) {
      return { ok: false, message: `${position} is not a game id (lower-case kebab-case, at most 64 characters)` };
    }
    if (seen.has(id)) return { ok: false, message: `${position} repeats a game id` };
    seen.add(id);
    if (bytes !== undefined && !(/^[1-9][0-9]{0,7}$/.test(bytes) && Number(bytes) <= MAX_SAVE_BYTES)) {
      const message = `${position} has a save budget that is not an integer from 1 to ${MAX_SAVE_BYTES}`;
      return { ok: false, message };
    }
    games.push({ id, saveBytes: bytes === undefined ? DEFAULT_SAVE_BYTES : Number(bytes) });
  }
  return { ok: true, games };
}

function isExactHttpsOrigin(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.origin === value;
  } catch {
    return false;
  }
}

export type LogLevel = (typeof LOG_LEVELS)[number];

export interface Config {
  readonly databaseUrl: string;
  readonly host: string;
  readonly port: number;
  readonly logLevel: LogLevel;
  readonly playersOrigin: string | undefined;
  readonly trustedProxyHops: number | undefined;
  readonly knownGames: readonly KnownGame[];
}

// What the API process needs beyond Config: no default, since a wrong value is a security fault (§5.3, §6).
export interface ApiConfig extends Config {
  readonly playersOrigin: string;
  readonly trustedProxyHops: number;
}

export class ConfigError extends Error {
  override name = 'ConfigError';
}

// Throws a ConfigError naming each bad variable. The message never repeats a value: DATABASE_URL holds a password.
export function loadConfig(environment: NodeJS.ProcessEnv = process.env): Config {
  const parsed = environmentSchema.safeParse(environment);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
    throw new ConfigError(`invalid configuration:\n  ${problems.join('\n  ')}`);
  }
  const env = parsed.data;
  return {
    databaseUrl: env.DATABASE_URL,
    host: env.TOHE_API_HOST,
    port: env.TOHE_API_PORT,
    logLevel: env.LOG_LEVEL,
    playersOrigin: env.TOHE_PLAYERS_ORIGIN,
    trustedProxyHops: env.TOHE_TRUSTED_PROXY_HOPS,
    knownGames: env.TOHE_KNOWN_GAMES,
  };
}

// loadConfig, plus the variables only the API process needs. Throws a ConfigError naming each missing one.
export function loadApiConfig(environment: NodeJS.ProcessEnv = process.env): ApiConfig {
  const config = loadConfig(environment);
  const { playersOrigin, trustedProxyHops } = config;
  if (playersOrigin === undefined || trustedProxyHops === undefined) {
    const missing = [
      playersOrigin === undefined ? 'TOHE_PLAYERS_ORIGIN: required by the API' : undefined,
      trustedProxyHops === undefined ? 'TOHE_TRUSTED_PROXY_HOPS: required by the API' : undefined,
    ].filter((line) => line !== undefined);
    throw new ConfigError(`invalid configuration:\n  ${missing.join('\n  ')}`);
  }
  return { ...config, playersOrigin, trustedProxyHops };
}
