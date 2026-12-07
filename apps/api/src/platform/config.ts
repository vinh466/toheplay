// The API's configuration, read once from the environment at start. `pnpm dev` and `pnpm db:migrate` load the root
// .env first when it exists (docs/guides/development.md, "API").
import { z } from 'zod';

export const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;

const environmentSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/, error: 'must be a postgres:// or postgresql:// URL' }),
  TOHE_API_HOST: z.string().min(1).default('127.0.0.1'),
  TOHE_API_PORT: z.coerce.number().int().min(1).max(65_535).default(7100),
  LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
});

export type LogLevel = (typeof LOG_LEVELS)[number];

export interface Config {
  readonly databaseUrl: string;
  readonly host: string;
  readonly port: number;
  readonly logLevel: LogLevel;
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
  };
}
