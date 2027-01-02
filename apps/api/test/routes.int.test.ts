// Identity spec §10: T-92, the route table (ASVS V6.3.4: no undocumented way in). Built like the OpenAPI document,
// without a database: describing and listing routes connects to nothing.

import { DummyDriver, Kysely, PostgresAdapter, PostgresIntrospector, PostgresQueryCompiler } from 'kysely';
import { describe, expect, it } from 'vitest';
import { expectedOpenApiDocument } from '../scripts/openapi-document.ts';
import { buildApp } from '../src/app.ts';
import type { Database } from '../src/platform/db.ts';
import { testSettings } from './support/settings.ts';
import { silentLogger } from './support/silent-logger.ts';

// The M0 flows of identity §4.1 to §4.5 (packet K8b, B2) and §4.7.
const IDENTITY_ROUTES = [
  'GET /api/identity/me',
  'POST /api/identity/invites',
  'POST /api/identity/me/delete',
  'POST /api/identity/me/sign-out',
  'POST /api/identity/sign-in/finish',
  'POST /api/identity/sign-in/start',
  'POST /api/identity/usernames/check',
];

// Every other route of the API: the platform's health and the saves module's (save sync §3).
const OTHER_ROUTES = [
  'GET /api/health',
  'GET /api/health/ready',
  'GET /api/saves/:profileId',
  'GET /api/saves/:profileId/:gameId',
  'POST /api/saves/:profileId/:gameId',
];

function offlineDb(): Database {
  return new Kysely({
    dialect: {
      createAdapter: () => new PostgresAdapter(),
      createDriver: () => new DummyDriver(),
      createIntrospector: (db) => new PostgresIntrospector(db),
      createQueryCompiler: () => new PostgresQueryCompiler(),
    },
  });
}

describe('routes.int', () => {
  it('the identity route table equals the flows of §4.1 to §4.5; nothing else is mounted', () => {
    const { http } = buildApp({ db: offlineDb(), logger: silentLogger, settings: testSettings });
    const mounted = [
      ...new Set(http.routes.filter((r) => r.method !== 'ALL').map((r) => `${r.method} ${r.path}`)),
    ].sort();
    expect(mounted.filter((r) => r.includes('/api/identity'))).toEqual(IDENTITY_ROUTES);
    expect(mounted).toEqual([...IDENTITY_ROUTES, ...OTHER_ROUTES].sort());

    const document = expectedOpenApiDocument() as { paths: Record<string, Record<string, unknown>> };
    const documented = Object.entries(document.paths)
      .filter(([path]) => path.startsWith('/api/identity'))
      .flatMap(([path, methods]) => Object.keys(methods).map((m) => `${m.toUpperCase()} ${path}`))
      .sort();
    expect(documented).toEqual(IDENTITY_ROUTES);
  });
});
