// What this browser keeps of levels one works on, so that closing the page loses nothing. Each is kept as the file of an
// unfinished level and read back with the same care as one from elsewhere. Other pages write here too, and so do the
// Studios of other branches, which share these drafts: so the storage is asked each time, and a draft that this build
// cannot read is told with its reason and stays as it is.
import { isRecord } from '../../rules/read.ts';
import type { Cells } from '../../sketch/draw.ts';
import { type Document, type Opened, open, type Trouble, unfinishedOf } from '../draft/document.ts';
import type { Tried } from '../draft/finished.ts';

const PREFIX = 'thu-thanh-studio/';

/** What of the browser's storage is used here. */
export interface Store {
  readonly length: number;
  key(index: number): string | null;
  getItem(name: string): string | null;
  setItem(name: string, value: string): void;
  removeItem(name: string): void;
}

/** What one works on: a level, what was tried of it, and the last good cells. */
export interface Work {
  readonly document: Document;
  readonly tried?: Tried | undefined;
  readonly cells?: Cells | undefined;
}

export interface Kept extends Opened {
  readonly name: string;
  readonly trouble?: undefined;
  /** The version of the file on the shelf it began from. */
  readonly from: string | undefined;
}
/** One that this build cannot read. */
export interface Unreadable {
  readonly name: string;
  readonly trouble: Trouble;
  /** Its file as it is. */
  readonly text: string;
}
export type Draft = Kept | Unreadable;

export interface Drafts {
  /** Every draft by its key, the keys in order. */
  all(): ReadonlyMap<string, Draft>;
  has(key: string): boolean;
  read(key: string): Draft | undefined;
  /** False if the browser does not take it; then what was kept before is still there. */
  keep(key: string, work: Work, from: string | undefined): boolean;
  forget(key: string): void;
}

export function draftsIn(store: Store): Drafts {
  /** What each text says. The list is shown after every change, and only one of them is another then. */
  const known = new Map<string, { readonly text: string; readonly draft: Draft }>();

  function read(key: string): Draft | undefined {
    const text = store.getItem(PREFIX + key);
    if (text === null) return undefined;
    const last = known.get(key);
    if (last?.text === text) return last.draft;
    const draft = draftOf(key, text);
    known.set(key, { text, draft });
    return draft;
  }
  return {
    all() {
      const keys = Array.from({ length: store.length }, (_, i) => store.key(i) ?? '')
        .filter((name) => name.startsWith(PREFIX))
        .map((name) => name.slice(PREFIX.length));
      return new Map(keys.sort().map((key) => [key, read(key) as Draft]));
    },
    has: (key) => store.getItem(PREFIX + key) !== null,
    read,
    keep(key, { document, cells, tried }, from) {
      try {
        const file = unfinishedOf(document, cells, tried);
        store.setItem(PREFIX + key, JSON.stringify({ from: from ?? null, file }));
        return true;
      } catch {
        return false;
      }
    },
    forget: (key) => store.removeItem(PREFIX + key),
  };
}

function draftOf(key: string, text: string): Draft {
  let kept: unknown;
  try {
    kept = JSON.parse(text);
  } catch {
    return { name: key, trouble: 'no-json', text };
  }
  const { from, file } = isRecord(kept) ? kept : {};
  const opened = open(file);
  if (!('trouble' in opened)) {
    return { ...opened, name: opened.document.id || key, from: typeof from === 'string' ? from : undefined };
  }
  const name = isRecord(file) && typeof file.id === 'string' && file.id !== '' ? file.id : key;
  return { name, trouble: opened.trouble, text: file === undefined ? text : `${JSON.stringify(file, null, 2)}\n` };
}
