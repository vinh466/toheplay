// Which levels of the game nobody has won as their files are now, under the rules of now. That is no fault of a commit: a
// new strength or new rules bring it about, and then a person has to play again (docs/architecture/packs-and-studio.md,
// The Studio). So no test asks for it; the lab says it at its end, and the Studio in its list.
import { isWonAsItIs } from '../studio/draft/finished.ts';
import { shelfAt } from './shelf.ts';

/** `content` is the folder with `levels/`; the names are in the order of the game. */
export const unwonIn = (content: string): string[] =>
  shelfAt(content)
    .levels()
    .filter(({ file }) => !isWonAsItIs(file))
    .map(({ id }) => id);
