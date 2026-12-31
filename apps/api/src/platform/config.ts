// The API's configuration, read once from the environment at start. `pnpm dev`, `pnpm db:migrate` and the owner's
// commands load the root .env first when it exists (docs/guides/development.md, "API").
import { DEFAULT_SAVE_BYTES, GAME_ID_PATTERN, MAX_ID_LENGTH, MAX_SAVE_BYTES } from '@toheplay/contract';
import { z } from 'zod';

export const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;

const databaseUrl = z.url({ protocol: /^postgres(ql)?$/, error: 'must be a postgres:// or postgresql:// URL' });

// The exact Origin the CSRF check of identity §5.3 expects on the players' host: scheme, host and port, nothing else.
// Never derived from the request's Host header. http:// only on localhost and *.localhost, which browsers treat as
// secure (ADR-0020 §5). Required by the API and the owner's commands (checked by their loaders).
const playersOrigin = z
  .string()
  .refine(isPlayersOrigin, 'must be an https:// origin with no path, query or trailing slash (http:// on *.localhost)')
  .optional();

// The code key of identity §3: 32 random bytes, base64url (43 characters), from a Secret. Required by the API and the
// owner's commands (checked by their loaders). No message ever repeats the value.
const identityCodeKey = z
  .string()
  .optional()
  .transform((value, context) => {
    if (value === undefined) return undefined;
    const key = parseCodeKey(value);
    if (key !== undefined) return key;
    context.issues.push({ code: 'custom', message: 'must be 32 bytes, base64url (43 characters)', input: undefined });
    return z.NEVER;
  });

// What `migrate` reads. It validates nothing else, so a bad API-only value never stops a migration.
const migrateSchema = z.object({
  DATABASE_URL: databaseUrl,
  LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
});

// The sign-in provider of identity §4.1 (ADR-0012): its issuer, an http(s) URL; checked against the players' origin
// by the loader (an http:// issuer only on a loopback players' host).
const oidcIssuer = z
  .string()
  .optional()
  .refine((value) => value === undefined || isIssuerUrl(value), 'must be an http:// or https:// URL with no query');

// What the API process reads: the migrate settings and its own.
const apiSchema = migrateSchema.extend({
  TOHE_OIDC_ISSUER: oidcIssuer,
  TOHE_OIDC_CLIENT_ID: z.string().min(1).optional(),
  // Never logged; no message repeats it.
  TOHE_OIDC_CLIENT_SECRET: z.string().min(1).optional(),
  TOHE_API_HOST: z.string().min(1).default('127.0.0.1'),
  TOHE_API_PORT: z.coerce.number().int().min(1).max(65_535).default(7100),
  TOHE_PLAYERS_ORIGIN: playersOrigin,
  TOHE_IDENTITY_CODE_KEY: identityCodeKey,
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

// What the owner's commands read (identity §4.6; src/identity-cli.ts): these three and nothing else.
const ownerCliSchema = z.object({
  DATABASE_URL: databaseUrl,
  TOHE_IDENTITY_CODE_KEY: identityCodeKey,
  TOHE_PLAYERS_ORIGIN: playersOrigin,
});

// The code key `.env.example` carries for the local stack. It is public, so the API and the owner's commands refuse it
// unless the players' host is `localhost` or ends in `.localhost` (test/config.test.ts checks the file still holds it).
export const LOCAL_ONLY_CODE_KEY = '-_KWgXc9wilPYNAIU-7AYGizKWTkcO--VVp9-aiiYHk';

// True when a players' origin is a local one, where the public dev key may be used.
export function isLocalOrigin(origin: string): boolean {
  const host = new URL(origin).hostname;
  return host === 'localhost' || host.endsWith('.localhost');
}

// True when a players' origin is on this machine: a local name or 127.0.0.1 (the E2E harness). Only there may the
// sign-in provider be http:// (identity §4.1, ADR-0012 §8): prod's players' host can never be one of these.
export function isLoopbackOrigin(origin: string): boolean {
  return isLocalOrigin(origin) || new URL(origin).hostname === '127.0.0.1';
}

function isIssuerUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === 'https:' || url.protocol === 'http:') && url.search === '' && url.hash === '';
  } catch {
    return false;
  }
}

// A code key from its base64url form: exactly 43 characters that decode to 32 bytes, or undefined.
export function parseCodeKey(value: string): Buffer | undefined {
  if (!/^[A-Za-z0-9_-]{43}$/.test(value)) return undefined;
  const key = Buffer.from(value, 'base64url');
  // 43 characters carry 258 bits; the last one must leave its 2 spare bits clear, so the value has one spelling.
  return key.length === 32 && key.toString('base64url') === value ? key : undefined;
}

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
      return {
        ok: false,
        message: `${position} is not a game id (lower-case kebab-case, at most ${MAX_ID_LENGTH} characters)`,
      };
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

function isPlayersOrigin(value: string): boolean {
  try {
    const url = new URL(value);
    return url.origin === value && (url.protocol === 'https:' || (url.protocol === 'http:' && isLocalOrigin(value)));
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

// The one sign-in provider (identity §4.1; ADR-0012 §1). The redirect URI is derived from the players' origin.
export interface OidcSettings {
  readonly issuer: URL;
  readonly clientId: string;
  // Never logged.
  readonly clientSecret: string;
}

// What the API process needs. No default for the origin, the code key, the provider or the games, since a wrong value
// is a security fault (identity §3, §4.1, §5.3) or a silent loss of every push.
export interface ApiConfig extends MigrateConfig {
  readonly host: string;
  readonly port: number;
  readonly playersOrigin: string;
  // TOHE_IDENTITY_CODE_KEY, decoded. Never logged.
  readonly identityCodeKey: Buffer;
  readonly knownGames: readonly KnownGame[];
  readonly oidc: OidcSettings;
}

// What the owner's commands need.
export interface OwnerCliConfig {
  readonly databaseUrl: string;
  readonly playersOrigin: string;
  readonly identityCodeKey: Buffer;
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
  const identityCodeKey = env.TOHE_IDENTITY_CODE_KEY;
  const knownGames = env.TOHE_KNOWN_GAMES;
  const issuer = env.TOHE_OIDC_ISSUER;
  const clientId = env.TOHE_OIDC_CLIENT_ID;
  const clientSecret = env.TOHE_OIDC_CLIENT_SECRET;
  if (
    playersOrigin === undefined ||
    identityCodeKey === undefined ||
    knownGames.length === 0 ||
    issuer === undefined ||
    clientId === undefined ||
    clientSecret === undefined
  ) {
    missing([
      playersOrigin === undefined ? 'TOHE_PLAYERS_ORIGIN: required by the API' : undefined,
      identityCodeKey === undefined ? 'TOHE_IDENTITY_CODE_KEY: required by the API' : undefined,
      knownGames.length === 0 ? 'TOHE_KNOWN_GAMES: required by the API, with at least one game' : undefined,
      issuer === undefined ? 'TOHE_OIDC_ISSUER: required by the API (the sign-in provider, ADR-0012)' : undefined,
      clientId === undefined ? 'TOHE_OIDC_CLIENT_ID: required by the API' : undefined,
      clientSecret === undefined ? 'TOHE_OIDC_CLIENT_SECRET: required by the API' : undefined,
    ]);
  }
  const issuerUrl = new URL(issuer);
  if (issuerUrl.protocol !== 'https:' && !isLoopbackOrigin(playersOrigin)) {
    missing([
      "TOHE_OIDC_ISSUER: must be https://; http:// is only for a players' origin on localhost, *.localhost or " +
        '127.0.0.1 (identity §4.1)',
    ]);
  }
  return {
    databaseUrl: env.DATABASE_URL,
    logLevel: env.LOG_LEVEL,
    host: env.TOHE_API_HOST,
    port: env.TOHE_API_PORT,
    ...refuseLocalOnlyKey(playersOrigin, identityCodeKey),
    knownGames,
    oidc: { issuer: issuerUrl, clientId, clientSecret },
  };
}

// The public dev key with a players' origin that is not local is a configuration error: anyone could make that
// host's codes. Returns both values when they may go together.
function refuseLocalOnlyKey(playersOrigin: string, identityCodeKey: Buffer) {
  if (identityCodeKey.equals(Buffer.from(LOCAL_ONLY_CODE_KEY, 'base64url')) && !isLocalOrigin(playersOrigin)) {
    missing([
      "TOHE_IDENTITY_CODE_KEY: the key of .env.example is public, for a *.localhost players' origin only; " +
        'give this environment its own',
    ]);
  }
  return { playersOrigin, identityCodeKey };
}

// The settings of the owner's commands. Throws a ConfigError naming each bad or missing one.
export function loadOwnerCliConfig(environment: NodeJS.ProcessEnv = process.env): OwnerCliConfig {
  const env = parse(ownerCliSchema, environment);
  const playersOrigin = env.TOHE_PLAYERS_ORIGIN;
  const identityCodeKey = env.TOHE_IDENTITY_CODE_KEY;
  if (playersOrigin === undefined || identityCodeKey === undefined) {
    missing([
      playersOrigin === undefined ? 'TOHE_PLAYERS_ORIGIN: required by the owner commands' : undefined,
      identityCodeKey === undefined ? 'TOHE_IDENTITY_CODE_KEY: required by the owner commands' : undefined,
    ]);
  }
  return { databaseUrl: env.DATABASE_URL, ...refuseLocalOnlyKey(playersOrigin, identityCodeKey) };
}

function missing(lines: readonly (string | undefined)[]): never {
  const problems = lines.filter((line) => line !== undefined);
  throw new ConfigError(`invalid configuration:\n  ${problems.join('\n  ')}`);
}
