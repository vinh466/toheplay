import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { composePostgresImage, postgresImageOf, startPostgres } from './support/postgres.ts';

describe('the PostgreSQL image of the integration tests', () => {
  it('is the one deploy/compose/compose.yaml pins, to its minor', () => {
    expect(composePostgresImage()).toMatch(/^postgres:\d+\.\d+(-[a-z0-9.]+)?$/);
  });

  // Prod runs PostgreSQL 18.7 on CloudNativePG's Debian image (Q-022, docs/questions.md): same major, and glibc, not
  // Alpine's musl, so collations sort the same.
  it("is prod's major on Debian", () => {
    expect(composePostgresImage()).toMatch(/^postgres:18\.\d+-(trixie|bookworm)$/);
  });

  it('is read from the one image line of postgres', () => {
    expect(postgresImageOf('services:\n  postgres:\n    image: postgres:19.0-alpine\n')).toBe('postgres:19.0-alpine');
    expect(postgresImageOf('    image: "postgres:19.0"\n  caddy:\n    image: caddy:2\n')).toBe('postgres:19.0');
    expect(() => postgresImageOf('    image: caddy:2\n')).toThrow(/found 0/);
    expect(() => postgresImageOf('    image: postgres:18\n    image: postgres:19\n')).toThrow(/found 2/);
  });
});

describe('startPostgres without Docker', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('fails with a message that says Docker is needed', async () => {
    vi.spyOn(PostgreSqlContainer.prototype, 'start').mockRejectedValue(
      new Error('Could not find a working container runtime strategy'),
    );
    await expect(startPostgres()).rejects.toThrow(
      /^Integration tests need Docker: could not start postgres:.*Cause: Could not find a working container runtime/s,
    );
  });
});
