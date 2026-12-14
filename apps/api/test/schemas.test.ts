// schemaName, the one way to name a schema (ADR-0011; platform/schemas.ts).
import { describe, expect, it } from 'vitest';
import { JOBS_SCHEMA } from '../src/platform/jobs.ts';
import { SCHEMA_PREFIX, schemaName } from '../src/platform/schemas.ts';

describe('schemaName', () => {
  it('puts every schema under tohe_', () => {
    expect(SCHEMA_PREFIX).toBe('tohe_');
    expect(schemaName('identity')).toBe('tohe_identity');
    expect(schemaName('saves')).toBe('tohe_saves');
    expect(JOBS_SCHEMA).toBe('tohe_pgboss');
    expect(schemaName(`a${'b'.repeat(57)}`)).toHaveLength(63);
  });

  it.each([
    ['an upper-case name', 'Identity'],
    ['a hyphen', 'link-codes'],
    ['a dot', 'tohe.identity'],
    ['a leading digit', '1identity'],
    ['an empty name', ''],
    ['a name PostgreSQL would cut', `a${'b'.repeat(58)}`],
  ])('refuses %s', (_, name) => {
    expect(() => schemaName(name)).toThrow(/schema:/);
  });
});
