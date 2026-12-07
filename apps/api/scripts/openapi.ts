// Regenerates openapi.json from the routes, then formats it with the repository's Biome:
//   pnpm --filter @toheplay/api openapi
// test/openapi-file.test.ts fails when the checked-in file is out of date.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expectedOpenApiDocument, openApiFile } from './openapi-document.ts';

const file = fileURLToPath(openApiFile);
const biome = fileURLToPath(new URL('../../../node_modules/.bin/biome', import.meta.url));

writeFileSync(file, `${JSON.stringify(expectedOpenApiDocument(), null, 2)}\n`);
execFileSync(biome, ['format', '--write', file], { stdio: 'inherit' });
console.log(`wrote ${file}`);
