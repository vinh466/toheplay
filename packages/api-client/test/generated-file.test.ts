import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GENERATED_URL, generatedModule } from '../scripts/openapi-types.ts';

describe('src/generated.ts', () => {
  it('is current with apps/api/openapi.json; regenerate with "pnpm --filter @toheplay/api-client generate"', () => {
    expect(readFileSync(GENERATED_URL, 'utf8')).toBe(generatedModule());
  });
});
