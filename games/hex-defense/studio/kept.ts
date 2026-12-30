// What this browser keeps of levels one works on, so that closing the page loses nothing. Each is kept as the file of an
// unfinished level: it is read back with the same care as one from elsewhere.
import type { Cells } from '../sketch/draw.ts';
import { type Document, type Opened, open, unfinishedOf } from './draft/document.ts';
import type { Tried } from './draft/finished.ts';

const PREFIX = 'thu-thanh-studio/';
/** Which one was open last. */
const LAST = 'thu-thanh-studio';

export interface Kept extends Opened {
  /** The version of the file on the shelf it began from. */
  readonly from: string | undefined;
}

export function kept(key: string): Kept | undefined {
  try {
    const { from, file } = JSON.parse(localStorage.getItem(PREFIX + key) ?? '') as { from: unknown; file: unknown };
    const opened = open(file);
    return 'trouble' in opened ? undefined : { ...opened, from: typeof from === 'string' ? from : undefined };
  } catch {
    return undefined;
  }
}

/** The level's name for each key. Read once: the list is shown after every change. */
const names = new Map(
  Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? '')
    .filter((name) => name.startsWith(PREFIX))
    .map((name) => name.slice(PREFIX.length))
    .sort()
    .flatMap((key) => {
      const its = kept(key);
      return its ? [[key, its.document.id] as const] : [];
    }),
);
export const keptNames: ReadonlyMap<string, string> = names;

/** False if the browser does not take it. */
export function keep(
  key: string,
  document: Document,
  cells: Cells | undefined,
  tried: Tried | undefined,
  from: string | undefined,
): boolean {
  try {
    const file = unfinishedOf(document, cells, tried);
    localStorage.setItem(PREFIX + key, JSON.stringify({ from: from ?? null, file }));
    names.set(key, document.id);
    return true;
  } catch {
    return false;
  }
}

export function forget(key: string): void {
  localStorage.removeItem(PREFIX + key);
  names.delete(key);
}

export const lastKey = (): string | undefined => localStorage.getItem(LAST) ?? undefined;
export function rememberLast(key: string): void {
  try {
    localStorage.setItem(LAST, key);
  } catch {
    // Then the page begins with a new level the next time.
  }
}
