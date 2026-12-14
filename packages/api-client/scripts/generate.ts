// Regenerates src/generated.ts from apps/api/openapi.json (ADR-0006; packet K5b, B3):
//   pnpm --filter @toheplay/api-client generate
// Run it after `pnpm --filter @toheplay/api openapi`. test/generated-file.test.ts fails while the file is stale.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GENERATED_URL, generatedModule } from './openapi-types.ts';

writeFileSync(GENERATED_URL, generatedModule());
console.log(`wrote ${fileURLToPath(GENERATED_URL)}`);
