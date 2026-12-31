// The first level, alone. It is in the script a phone waits for, so who comes for the first time waits for no other file.
// All that starts with the page takes it from here and not from levels.ts, which brings every other level along
// (test/borders.test.ts looks after that).
import { type Level, readLevel } from '../rules/level.ts';
import first from './levels/first.json' with { type: 'json' };

/** A level out of a file that is built into the game. */
export function built(file: { readonly id: string }): Level {
  const { level, faults } = readLevel(file);
  // Never on a player's phone: the tests read every file.
  if (!level) throw new Error(`level ${file.id}: ${JSON.stringify(faults)}`);
  return level;
}

export const FIRST_LEVEL = built(first);
