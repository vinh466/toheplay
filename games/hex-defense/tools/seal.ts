// Gives each level's file its name by content, after someone changed it, and lays it out as the repository does:
// node tools/seal.ts. A file that does not read keeps its old name, and is reported.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { canonical, readLevel } from '../rules/level.ts';
import { tidy } from './tidy.ts';

// The levels of the game, and those only the tests play.
for (const folder of ['content/levels/', 'test/levels/']) {
  const at = fileURLToPath(new URL(`../${folder}`, import.meta.url));
  for (const name of readdirSync(at).filter((file) => file.endsWith('.json'))) {
    const text = readFileSync(at + name, 'utf8');
    const file = JSON.parse(text) as { hash?: string };
    if (file.hash === undefined) {
      console.error(`${folder}${name}: has no "hash": "" to write its name in`);
      process.exitCode = 1;
      continue;
    }
    const old = file.hash;
    file.hash = createHash('sha256')
      .update(canonical({ ...file }))
      .digest('hex');
    const { faults } = readLevel(file);
    if (faults) {
      console.error(`${folder}${name}: ${JSON.stringify(faults)}`);
      process.exitCode = 1;
      continue;
    }
    const sealed = tidy(folder + name, JSON.stringify(file));
    if (sealed !== text) writeFileSync(at + name, sealed);
    console.log(`${folder}${name}: ${file.hash !== old ? file.hash : sealed === text ? 'unchanged' : 'laid out'}`);
  }
}
