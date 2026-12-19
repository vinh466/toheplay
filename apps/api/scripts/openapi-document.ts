// The API's OpenAPI document, built from the routes without a database. Written to openapi.json by
// scripts/openapi.ts; test/openapi-file.test.ts fails when the checked-in file is out of date.
import { DEFAULT_SAVE_BYTES } from '@toheplay/contract';
import { DummyDriver, Kysely, PostgresAdapter, PostgresIntrospector, PostgresQueryCompiler } from 'kysely';
import { pino } from 'pino';
import { buildApp } from '../src/app.ts';
import type { Database } from '../src/platform/db.ts';

export const openApiFile = new URL('../openapi.json', import.meta.url);

// Compiles queries but never connects: building the routes needs a Kysely, describing them needs no database.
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

export function expectedOpenApiDocument(): unknown {
  const { http } = buildApp({
    db: offlineDb(),
    logger: pino({ level: 'silent' }),
    settings: {
      playersOrigin: 'https://toheplay.localhost:8443',
      // Describing the routes signs nothing: any 32 bytes do.
      identityCodeKey: Buffer.alloc(32),
      knownGames: [{ id: 'hello', saveBytes: DEFAULT_SAVE_BYTES }],
      // The provider is discovered on the first sign-in only, so describing the routes never reaches it.
      oidc: { issuer: new URL('http://localhost:7500/tohe'), clientId: 'toheplay', clientSecret: 'unused' },
    },
  });
  return http.getOpenAPI31Document({
    openapi: '3.1.0',
    info: { title: 'Tò He API', version: '0.0.0' },
  });
}
