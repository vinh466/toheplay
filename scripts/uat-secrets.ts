// What the public uat takes from outside this machine (ADR-0021): prod's sign-in client and identity code key, from
// Infisical. They are kept in the stack's keys.json too, so it starts again while Infisical cannot be reached. No value
// is ever printed. Tests: scripts/uat-secrets.test.ts.
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

/** What this machine must know first, one line each in a file outside git: `pnpm uat public setup` asks for it. */
export const SETTINGS = {
  INFISICAL_URL: "Infisical's address, https://…",
  INFISICAL_CLIENT_ID: 'Client ID of an identity that may read the project `tohe`',
  INFISICAL_CLIENT_SECRET: 'Its client secret',
  UAT_LISTEN: "This machine's own address, on which the gateway finds uat",
} as const;
export type Outside = Readonly<Record<keyof typeof SETTINGS, string>>;

export const outsideFile = (env: NodeJS.ProcessEnv, home: string): string =>
  join(env.XDG_CONFIG_HOME || join(home, '.config'), 'toheplay/uat.env');

export function readOutside(file: string): Partial<Outside> {
  if (!existsSync(file)) return {};
  const lines = readFileSync(file, 'utf8').split('\n');
  const pairs = lines.map((line) => /^([A-Z_]+)=(.+)$/.exec(line.trim())).filter((match) => match !== null);
  return Object.fromEntries(pairs.map(([, name, value]) => [name, value]));
}

export const missing = (outside: Partial<Outside>): (keyof Outside)[] =>
  (Object.keys(SETTINGS) as (keyof Outside)[]).filter((name) => !outside[name]);

export function keepOutside(file: string, outside: Outside): void {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const lines = Object.entries(outside).map(([name, value]) => `${name}=${value}\n`);
  // A file that is there keeps its mode when it is written.
  if (existsSync(file)) chmodSync(file, 0o600);
  writeFileSync(file, lines.join(''), { mode: 0o600 });
}

/** The names in Infisical: project `tohe`, environment `prod`, path `/`. The first two are the chart's Secret keys. */
const NAMES = { codeKey: 'identity-code-key', clientSecret: 'oidc-client-secret', clientId: 'oidc-client-id' } as const;
export type Shared = Readonly<Record<keyof typeof NAMES, string>>;

/** Prod's values, or uat's own where there is one: `uat-oidc-client-id` goes before `oidc-client-id`. */
export function pick(values: ReadonlyMap<string, string>): Shared {
  const found = (name: string) => (values.get(`uat-${name}`) || values.get(name) || '').trim();
  const shared = Object.fromEntries(Object.entries(NAMES).map(([key, name]) => [key, found(name)]));
  const gone = Object.entries(NAMES).filter(([key]) => !shared[key]);
  if (gone.length > 0) {
    const names = gone.map(([, name]) => name).join(', ');
    throw new Error(`Infisical has no ${names} (project tohe, environment prod, path /); nothing was changed`);
  }
  const { codeKey = '' } = shared;
  // As the API reads it (apps/api/src/platform/config.ts): it would not start with another.
  const bytes = Buffer.from(codeKey, 'base64url');
  if (bytes.length !== 32 || bytes.toString('base64url') !== codeKey) {
    throw new Error('identity-code-key in Infisical is not 32 bytes as base64url (43 characters); nothing was changed');
  }
  return shared as unknown as Shared;
}

async function ask<T>(url: string, init: RequestInit): Promise<T> {
  let answer: Response;
  try {
    answer = await fetch(url, { ...init, signal: AbortSignal.timeout(15_000) });
  } catch {
    throw new Error(`Infisical does not answer at ${new URL(url).origin}; nothing was changed`);
  }
  if (answer.ok) return (await answer.json()) as T;
  throw new Error(`Infisical refuses ${new URL(url).pathname} with ${answer.status}; nothing was changed`);
}

/** Signs in as this machine and reads the values. */
export async function readShared(outside: Outside): Promise<Shared> {
  const at = outside.INFISICAL_URL.replace(/\/+$/, '');
  const { accessToken } = await ask<{ accessToken: string }>(`${at}/api/v1/auth/universal-auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ clientId: outside.INFISICAL_CLIENT_ID, clientSecret: outside.INFISICAL_CLIENT_SECRET }),
  });
  const headers = { authorization: `Bearer ${accessToken}` };
  interface Project {
    readonly id: string;
    readonly name: string;
    readonly slug: string;
  }
  const { projects } = await ask<{ projects: readonly Project[] }>(`${at}/api/v1/projects`, { headers });
  const project = projects.find(({ name, slug }) => name.toLowerCase() === 'tohe' || slug === 'tohe');
  if (!project) throw new Error('this identity may not read the project `tohe` in Infisical; nothing was changed');
  const query = new URLSearchParams({ projectId: project.id, environment: 'prod', secretPath: '/' });
  const { secrets } = await ask<{ secrets: readonly { secretKey: string; secretValue: string }[] }>(
    `${at}/api/v4/secrets?${query}`,
    { headers },
  );
  return pick(new Map(secrets.map(({ secretKey, secretValue }) => [secretKey, secretValue])));
}
