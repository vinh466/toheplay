// Every game the site lists, in the order of the list on `/`. Add a game: one file here, keyed by its id.
import type { GameEntry } from '../../lib/games.ts';
import { hello } from './hello.ts';

export const gameEntries: readonly GameEntry[] = [hello];
