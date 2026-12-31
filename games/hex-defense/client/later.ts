// The levels after the first, one file for all of them. It is asked for at once, beside the models: small as it is, it
// is mostly there before those are read, and who left a game on another island finds it as it was. Nobody waits for it:
// until it is here the game has its first level, and the title says that more is on its way (game.ts, `reach`).
import type { Level } from '../rules/level.ts';

let asked: Promise<readonly Level[] | undefined> | undefined;
/** All levels, the first among them; nothing if they did not come, and then the next one who wants them asks again. */
export function askLevels(): Promise<readonly Level[] | undefined> {
  asked ??= import('../content/levels.ts').then(
    ({ LEVELS }) => LEVELS,
    (error) => {
      asked = undefined;
      console.warn('Hex Defense has only its first level so far:', error);
      return undefined;
    },
  );
  return asked;
}
