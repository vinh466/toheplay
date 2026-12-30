// What can be opened: the levels of the game, the drafts of this browser, and lands to begin from.
import type { Trouble } from '../draft/document.ts';
import { isWonAsItIs } from '../draft/finished.ts';
import type { Drafts } from './drafts.ts';

export interface OnShelf {
  readonly id: string;
  /** Names this very text of the file. */
  readonly version: string;
  readonly file: unknown;
}
export interface Shelf {
  readonly levels: readonly OnShelf[];
  /** Sketches that are no levels yet. */
  readonly starts: readonly { readonly id: string; readonly draft: unknown }[];
}

/** A level of the game is kept under its id, everything else under a number. */
export const levelKey = (id: string): string => `level:${id}`;
export const isLevelKey = (key: string): boolean => key.startsWith('level:');
export const startKey = (id: string): string => `start:${id}`;

/** One that can be opened. */
export interface Listed {
  readonly key: string;
  readonly name: string;
  /** What is kept in this browser is not what is on the shelf. */
  readonly isChanged?: boolean;
  /** A level of the game that nobody has won as its file is now, under the rules of now. */
  readonly isUnwon?: boolean;
  /** Its draft cannot be read by this build, and why. */
  readonly trouble?: Trouble | undefined;
}
export interface Lists {
  readonly levels: readonly Listed[];
  /** Kept in this browser alone: levels that are not on this shelf. */
  readonly drafts: readonly Listed[];
  readonly starts: readonly Listed[];
}

/** `now`: the level that is open; a new one is in the list before it is kept. */
export function listsOf(shelf: Shelf, drafts: Drafts, now: { readonly key: string; readonly name: string }): Lists {
  const kept = drafts.all();
  const shelved = new Set(shelf.levels.map(({ id }) => levelKey(id)));
  const others = new Map<string, Listed>(
    [...kept].map(([key, { name, trouble }]) => [key, { key, name, ...(trouble ? { trouble } : {}) }]),
  );
  others.set(now.key, { key: now.key, name: now.name || now.key });
  return {
    levels: shelf.levels.map(({ id, file }) => {
      const key = levelKey(id);
      const trouble = kept.get(key)?.trouble;
      const isUnwon = !isWonAsItIs(file);
      return { key, name: id, isChanged: kept.has(key), isUnwon, ...(trouble ? { trouble } : {}) };
    }),
    drafts: [...others.values()].filter(({ key }) => !shelved.has(key)),
    starts: shelf.starts.map(({ id }) => ({ key: startKey(id), name: id })),
  };
}
