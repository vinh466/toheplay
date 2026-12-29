// Gives each level's file its name by content, after someone changed it: node tools/seal.ts. A file that does not read
// keeps its old name, and is reported.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { canonical, readLevel } from '../rules/level.ts';

// The levels of the game, and those only the tests play.
const folders = ['../content/levels/', '../test/levels/'].map((path) => fileURLToPath(new URL(path, import.meta.url)));
const files = folders.flatMap((folder) =>
  readdirSync(folder)
    .filter((file) => file.endsWith('.json'))
    .map((file) => folder + file),
);
for (const name of files) {
  const text = readFileSync(name, 'utf8');
  const file = JSON.parse(text) as { hash: string };
  const old = file.hash;
  file.hash = createHash('sha256')
    .update(canonical({ ...file }))
    .digest('hex');
  const { faults } = readLevel(file);
  if (faults) {
    console.error(`${name}: ${JSON.stringify(faults)}`);
    process.exitCode = 1;
  } else if (file.hash === old) console.log(`${name}: unchanged`);
  else {
    // Only the name changes in the text, so the file keeps the shape a person gave it.
    const sealed = text.replace(/("hash"\s*:\s*")[^"]*"/, `$1${file.hash}"`);
    if ((JSON.parse(sealed) as { hash?: unknown }).hash === file.hash) {
      writeFileSync(name, sealed);
      console.log(`${name}: ${file.hash}`);
    } else {
      console.error(`${name}: has no "hash": "" to write its name in`);
      process.exitCode = 1;
    }
  }
}
