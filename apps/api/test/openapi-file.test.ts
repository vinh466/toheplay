import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { expectedOpenApiDocument, openApiFile } from '../scripts/openapi-document.ts';

describe('openapi.json', () => {
  it('is current; regenerate with "pnpm --filter @toheplay/api openapi"', () => {
    const checkedIn: unknown = JSON.parse(readFileSync(openApiFile, 'utf8'));
    expect(checkedIn).toEqual(expectedOpenApiDocument());
  });
});
