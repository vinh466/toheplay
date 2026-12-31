// The levels after the first, one file for all of them. It is asked for at once, beside the models: small as it is, it is
// there before them, and who left a game on another island finds it as it was. Nobody waits for it: until it is here
// the game has its first level.
import type { Level } from '../rules/level.ts';

let asked: Promise<readonly Level[]> | undefined;
/** All levels, the first among them. Asked for once at a time; after a failure the next one who wants them asks again. */
export function askLevels(): Promise<readonly Level[]> {
  asked ??= import('../content/levels.ts').then(
    ({ LEVELS }) => LEVELS,
    (error) => {
      asked = undefined;
      throw error;
    },
  );
  return asked;
}
