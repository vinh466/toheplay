import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { expectedManifestSchema, manifestSchemaFile } from '../scripts/manifest-schema.ts';

describe('schema/game-manifest.schema.json', () => {
  it('is current; regenerate with "pnpm --filter @toheplay/contract generate:schema"', () => {
    const checkedIn: unknown = JSON.parse(readFileSync(manifestSchemaFile, 'utf8'));
    expect(checkedIn).toEqual(expectedManifestSchema());
  });
});
