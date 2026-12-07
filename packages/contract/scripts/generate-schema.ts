// Regenerates schema/game-manifest.schema.json from the Zod schema, then formats it with the repository's Biome:
//   pnpm --filter @toheplay/contract generate:schema
// test/manifest-schema-file.test.ts fails when the checked-in file is out of date.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expectedManifestSchema, manifestSchemaFile } from './manifest-schema.ts';

const file = fileURLToPath(manifestSchemaFile);
const biome = fileURLToPath(new URL('../../../node_modules/.bin/biome', import.meta.url));

writeFileSync(file, `${JSON.stringify(expectedManifestSchema(), null, 2)}\n`);
execFileSync(biome, ['format', '--write', file], { stdio: 'inherit' });
console.log(`wrote ${file}`);
