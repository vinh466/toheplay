// The API's configuration, read once from the environment at start. `pnpm dev` and `pnpm db:migrate` load the root
// .env first when it exists (docs/guides/development.md, "API").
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
});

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
