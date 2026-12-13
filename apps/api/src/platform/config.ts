// The API's configuration, read once from the environment at start. `pnpm dev` and `pnpm db:migrate` load the root
// .env first when it exists (docs/guides/development.md, "API").
import { DEFAULT_SAVE_BYTES, GAME_ID_PATTERN, MAX_ID_LENGTH, MAX_SAVE_BYTES } from '@toheplay/contract';
import { z } from 'zod';

export const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;

// What `migrate` reads. It validates nothing else, so a bad API-only value never stops a migration.
const migrateSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/, error: 'must be a postgres:// or postgresql:// URL' }),
  LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
});

// What the API process reads: the migrate settings and its own.
const apiSchema = migrateSchema.extend({
  TOHE_API_HOST: z.string().min(1).default('127.0.0.1'),
  TOHE_API_PORT: z.coerce.number().int().min(1).max(65_535).default(7100),
  // The exact Origin the CSRF check of identity §5.3 expects on the players' host: scheme, host and port, nothing
  // else. Never derived from the request's Host header. Required (checked in loadApiConfig).
  TOHE_PLAYERS_ORIGIN: z
    .string()
    .refine(isExactHttpsOrigin, 'must be an https:// origin with no path, query or trailing slash')
    .optional(),
  // N of identity §6: how many proxies in front of the API append to X-Forwarded-For. Required.
  TOHE_TRUSTED_PROXY_HOPS: z.coerce.number().int().min(0).max(10).optional(),
  // The games the `saves` module accepts saves for, until the `catalog` module exists (packet K11, V4). Required, with
  // at least one game: an empty list would answer every push 404 without a sign.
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

// What the `migrate` entry point needs.
export interface MigrateConfig {
  readonly databaseUrl: string;
  readonly logLevel: LogLevel;
}

// What the API process needs. No default for the origin, the proxy hops or the games, since a wrong value is a
// security fault (§5.3, §6) or a silent loss of every push.
export interface ApiConfig extends MigrateConfig {
  readonly host: string;
  readonly port: number;
  readonly playersOrigin: string;
  readonly trustedProxyHops: number;
  readonly knownGames: readonly KnownGame[];
}

export class ConfigError extends Error {
  override name = 'ConfigError';
}

// Throws a ConfigError naming each bad variable. The message never repeats a value: DATABASE_URL holds a password.
function parse<T extends z.ZodType>(schema: T, environment: NodeJS.ProcessEnv): z.output<T> {
  const parsed = schema.safeParse(environment);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`);
    throw new ConfigError(`invalid configuration:\n  ${problems.join('\n  ')}`);
  }
  return parsed.data;
}

// The settings of `migrate`: DATABASE_URL and LOG_LEVEL only. Throws a ConfigError naming each bad one.
export function loadMigrateConfig(environment: NodeJS.ProcessEnv = process.env): MigrateConfig {
  const env = parse(migrateSchema, environment);
  return { databaseUrl: env.DATABASE_URL, logLevel: env.LOG_LEVEL };
}

// The settings of the API process. Throws a ConfigError naming each bad or missing one.
export function loadApiConfig(environment: NodeJS.ProcessEnv = process.env): ApiConfig {
  const env = parse(apiSchema, environment);
  const playersOrigin = env.TOHE_PLAYERS_ORIGIN;
  const trustedProxyHops = env.TOHE_TRUSTED_PROXY_HOPS;
  const knownGames = env.TOHE_KNOWN_GAMES;
  if (playersOrigin === undefined || trustedProxyHops === undefined || knownGames.length === 0) {
    const missing = [
      playersOrigin === undefined ? 'TOHE_PLAYERS_ORIGIN: required by the API' : undefined,
      trustedProxyHops === undefined ? 'TOHE_TRUSTED_PROXY_HOPS: required by the API' : undefined,
      knownGames.length === 0 ? 'TOHE_KNOWN_GAMES: required by the API, with at least one game' : undefined,
    ].filter((line) => line !== undefined);
    throw new ConfigError(`invalid configuration:\n  ${missing.join('\n  ')}`);
  }
  return {
    databaseUrl: env.DATABASE_URL,
    logLevel: env.LOG_LEVEL,
    host: env.TOHE_API_HOST,
    port: env.TOHE_API_PORT,
    playersOrigin,
    trustedProxyHops,
    knownGames,
  };
}
