// Whether the game still goes on from a scene (packet dev-form, V9): prints why not, or nothing. `pnpm agent` asks it for
// every scene it opens.
//
//   node games/hex-defense/scenes/taken.ts <file>
import { readFileSync } from 'node:fs';
import { readSave } from '../client/save.ts';
import { LEVELS } from '../content/levels.ts';

/** `save`: a scene as it lies in its file. By the very reader the game has. */
export function whyNot(save: unknown): string | undefined {
  if (readSave(save, LEVELS).game) return undefined;
  return 'it has no game under way, or one of other rules or of a level that changed. Make the scenes anew: node games/hex-defense/scenes/make.ts';
}

if (import.meta.main) {
  const [file] = process.argv.slice(2);
  if (!file) throw new Error('usage: node taken.ts <file>');
  const why = whyNot(JSON.parse(readFileSync(file, 'utf8')));
  if (why) console.log(why);
}
