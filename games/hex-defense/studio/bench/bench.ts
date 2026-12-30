// The bench: which level is open, all that is done to it, and where it is kept. No work is lost here, whatever else
// happens: another page, a draft of a newer Studio, a full storage, a file that cannot be read. It knows no page, so a test
// in Node works on it as a person does.
//
// - A level is open in one page at a time, and always has a key under which it is kept.
// - A page writes or throws away the draft only of a level that it changed itself.
// - What cannot be read, or belongs to another level, is never written over, unless a person says so.
// - Whoever leaves a level that could not be kept is asked first.
import {
  newDocument,
  type Opened,
  open as openLevel,
  openText,
  type SketchData,
  startFrom,
  strangersIn,
  type Trouble,
} from '../draft/document.ts';
import { readTried } from '../draft/finished.ts';
import type { Drafts, Work } from './drafts.ts';
import { isLevelKey, type Lists, levelKey, listsOf, type Shelf, startKey } from './lists.ts';
import { createPiece, type Piece } from './piece.ts';

/** What the shelf says to a level that is sent there: its new version, or why it is not taken. */
export type Put = { readonly version: string } | { readonly refused: string };

export interface BenchOf {
  readonly drafts: Drafts;
  readonly shelf: {
    /** Throws when nobody answers, and so does `write`. */
    read(): Promise<Shelf>;
    /** `opened`: the version the level was read in; nothing for a new one. */
    write(id: string, file: unknown, opened: string | undefined): Promise<Put>;
  };
  /** Takes a key for this page alone, and gives what lets it go; nothing if another page has it. */
  hold(key: string): Promise<(() => void) | undefined>;
  /** Which level was open last. */
  readonly last: { get(): string | undefined; set(key: string): void };
  /** What a person has to say yes to. */
  readonly asks: {
    /** The level could not be kept: may it be left? */
    leaves(): boolean;
    /** Another state of the level is kept already: may it go? */
    replaces(): boolean;
    forgets(): boolean;
  };
  /** The name of a new level. */
  readonly newId: string;
}

/** What is to be said of an opening. */
export type Note =
  | {
      readonly code:
        | 'elsewhere'
        /** The file on the shelf is not the one the draft began from. */
        | 'changed'
        /** The draft is of a level that this shelf does not have. */
        | 'not-here'
        | 'gone';
    }
  | { readonly code: 'no-shelf'; readonly error: unknown }
  /** The file a person chose, or that of the shelf, cannot be opened. */
  | { readonly code: 'bad-choice' | 'bad-file'; readonly trouble: Trouble }
  | { readonly code: 'bad-draft'; readonly name: string; readonly trouble: Trouble }
  /** Names in the file that are carried along without being known. */
  | { readonly code: 'strangers'; readonly names: readonly string[] };

export interface Answer {
  /** Another level is on the bench now, or the same one from its beginning. */
  readonly isOpened: boolean;
  readonly notes: readonly Note[];
}
export type Written =
  | { readonly written: string }
  /** The shelf's reason, or one of the bench: `taken`, `other-draft`, `elsewhere`. */
  | { readonly refused: string };

export interface Bench {
  readonly key: string;
  readonly piece: Piece;
  /** It is, or was, a level of the game: its name stays. */
  readonly isNamed: boolean;
  readonly lists: Lists;
  /** Puts the level away as it is now. False if the browser does not take it. */
  keep(): boolean;

  open(key: string): Promise<Answer>;
  create(): Promise<Answer>;
  openFile(text: string): Promise<Answer>;
  /** Throws a draft away. */
  forget(key: string): Promise<Answer>;
  /** Puts the finished level into the game. Throws when the shelf does not answer. */
  write(file: { readonly id: string }): Promise<Written>;
}

/** Where the level on the bench came from. */
interface Place {
  readonly key: string;
  /** What the shelf has, or what a new level begins as: while it is that, there is nothing to keep. */
  readonly began?: Work | undefined;
  /** The version of the file on the shelf it began from. */
  readonly from?: string | undefined;
  release(): void;
}

const isSame = (one: Work, other: Work) => sayOf(one) === sayOf(other);
const sayOf = ({ document, tried }: Work) => JSON.stringify([document, readTried(tried)]);

/** Opens the level that was open last, or a new one. */
export async function startBench(of: BenchOf): Promise<{ readonly bench: Bench; readonly notes: readonly Note[] }> {
  const { drafts, asks, last } = of;
  let shelf: Shelf = { levels: [], starts: [] };
  let place: Place = { key: '', release: () => {} };
  const piece = createPiece(newDocument(of.newId));
  /** A person threw away what is on the bench: it is not kept on its way out. */
  let isGone = false;
  /** Names that a person has heard of. */
  const told = new Set<string>();

  const stay = (...notes: Note[]): Answer => ({ isOpened: false, notes });

  /** The shelf as it is now: another page or git may have changed it. Without an answer it stays as it was. */
  async function look(): Promise<Note[]> {
    try {
      shelf = await of.shelf.read();
      return [];
    } catch (error) {
      return [{ code: 'no-shelf', error }];
    }
  }
  /** What the shelf has under a key. */
  function onShelf(key: string) {
    const found = shelf.levels.find(({ id }) => levelKey(id) === key);
    if (!found) return undefined;
    const file = openLevel(found.file);
    return 'trouble' in file
      ? { version: found.version, trouble: file.trouble, file: undefined }
      : { version: found.version, trouble: undefined, file };
  }

  // ---- keeping

  function keep(): boolean {
    if (isGone || !piece.isTouched) return true;
    const { key, began, from } = place;
    if (!began || !isSame(piece, began)) return drafts.keep(key, piece, from);
    drafts.forget(key);
    return true;
  }
  const mayLeave = () => keep() || asks.leaves();

  // ---- opening

  function put(next: Place, work: Work & { readonly isWhole?: boolean }, isNews: boolean, notes: Note[]): Answer {
    if (next.release !== place.release) place.release();
    place = next;
    piece.start(work, isNews);
    isGone = false;
    last.set(place.key);
    keep();
    const names = strangersIn(work.document).filter((name) => !told.has(name));
    for (const name of names) told.add(name);
    return { isOpened: true, notes: names.length > 0 ? [...notes, { code: 'strangers', names }] : notes };
  }

  /** A key that nothing is kept under and no other page has: asked now, for another page may have taken one since. */
  async function freshKey(): Promise<Pick<Place, 'key' | 'release'>> {
    for (let i = 1; ; i++) {
      const key = `new:${i}`;
      if (drafts.has(key)) continue;
      const release = await of.hold(key);
      if (release && !drafts.has(key)) return { key, release };
      release?.();
    }
  }
  function freshId(base: string): string {
    const kept = [...drafts.all().values()].map(({ name }) => name);
    const taken = new Set([piece.isTouched ? piece.document.id : '', ...shelf.levels.map(({ id }) => id), ...kept]);
    for (let i = 1; ; i++) {
      const id = i === 1 ? base : `${base}-${i}`;
      if (!taken.has(id)) return id;
    }
  }
  /** A level that is on no shelf. A file from elsewhere is news to this browser, a fresh beginning is not. */
  async function begin(work: Work, isNews: boolean, notes: Note[] = []): Promise<Answer> {
    const fresh = await freshKey();
    if (mayLeave()) return put({ ...fresh, ...(isNews ? {} : { began: work }) }, work, isNews, notes);
    fresh.release();
    return stay(...notes);
  }
  const beginNew = (notes: Note[] = []) => begin({ document: newDocument(freshId(of.newId)) }, false, notes);

  /** The level of the game that a draft is the same as: it was written, and its page went before it heard so. */
  function writtenAs(key: string): string | undefined {
    const draft = drafts.read(key);
    if (!draft || draft.trouble) return undefined;
    const target = levelKey(draft.document.id);
    const file = onShelf(target)?.file;
    return file && isSame(file, draft) ? target : undefined;
  }

  async function openKey(key: string, notes: Note[]): Promise<Answer> {
    if (key === place.key) return stay(...notes);
    const release = await of.hold(key);
    if (!release) return stay(...notes, { code: 'elsewhere' });
    // Asked only now that no other page can write it.
    const written = writtenAs(key);
    if (written !== undefined) drafts.forget(key);
    if (written !== undefined && written !== key) {
      release();
      return openKey(written, notes);
    }
    const found = find(key);
    if (found.work && mayLeave()) {
      return put({ key, release, began: found.began, from: found.from }, found.work, false, [...notes, ...found.notes]);
    }
    release();
    return stay(...notes, ...(found.work ? [] : found.notes));
  }

  /** What there is under a key: the draft of this browser before the file of the shelf. */
  function find(key: string): Pick<Place, 'began' | 'from'> & { readonly work?: Opened; readonly notes: Note[] } {
    const draft = drafts.read(key);
    const level = onShelf(key);
    const notes: Note[] = level?.trouble ? [{ code: 'bad-file', trouble: level.trouble }] : [];
    if (draft?.trouble) return { notes: [{ code: 'bad-draft', name: draft.name, trouble: draft.trouble }] };
    if (draft) {
      if (!level && isLevelKey(key)) notes.push({ code: 'not-here' });
      // Better said now than after another hour of work on it.
      if (level?.file && level.version !== draft.from) notes.push({ code: 'changed' });
      return { work: draft, began: level?.file, from: draft.from, notes };
    }
    if (level?.file) return { work: level.file, began: level.file, from: level.version, notes };
    return { notes: level ? notes : [{ code: 'gone' }] };
  }

  async function open(key: string): Promise<Answer> {
    const notes = await look();
    const start = shelf.starts.find(({ id }) => startKey(id) === key);
    if (!start) return openKey(key, notes);
    return begin({ document: startFrom(freshId(start.id), start.draft as SketchData) }, false, notes);
  }

  async function openFile(text: string): Promise<Answer> {
    const file = openText(text);
    if ('trouble' in file) return stay({ code: 'bad-choice', trouble: file.trouble });
    const notes = await look();
    const key = levelKey(file.document.id);
    const level = onShelf(key);
    if (!level) return begin(file, true, notes);
    // It is another state of a level of the game, so it goes to that level.
    const release = key === place.key ? place.release : await of.hold(key);
    if (!release) return stay(...notes, { code: 'elsewhere' });
    if (mayLeave() && (!drafts.has(key) || asks.replaces())) {
      return put({ key, release, began: level.file, from: level.version }, file, true, notes);
    }
    if (key !== place.key) release();
    return stay(...notes);
  }

  async function forget(key: string): Promise<Answer> {
    if (!asks.forgets()) return stay();
    if (key !== place.key) {
      const release = await of.hold(key);
      if (!release) return stay({ code: 'elsewhere' });
      drafts.forget(key);
      release();
      return stay();
    }
    drafts.forget(key);
    isGone = true;
    const notes = await look();
    const file = onShelf(key);
    if (file?.file) return put({ ...place, began: file.file, from: file.version }, file.file, false, notes);
    const [first] = shelf.levels;
    const answer = first && (await openKey(levelKey(first.id), notes));
    return answer?.isOpened ? answer : beginNew(notes);
  }

  // ---- writing

  async function write(file: { readonly id: string }): Promise<Written> {
    const target = levelKey(file.id);
    const isMoving = target !== place.key;
    if (isMoving && onShelf(target)) return { refused: 'taken' };
    // A draft of another branch, or one that cannot be read: it would come under this level.
    if (isMoving && drafts.has(target)) return { refused: 'other-draft' };
    const release = isMoving ? await of.hold(target) : place.release;
    if (!release) return { refused: 'elsewhere' };
    const letGo = () => {
      if (isMoving) release();
    };
    // A draft of a level that this shelf does not have is a new level here.
    const opened = onShelf(target) ? place.from : undefined;
    const put = await of.shelf.write(file.id, file, opened).catch((error: unknown) => {
      letGo();
      throw error;
    });
    if ('refused' in put) {
      letGo();
      return put;
    }
    const { version } = put;
    const level = { id: file.id, version, file };
    const isThere = shelf.levels.some(({ id }) => id === file.id);
    const levels = isThere ? shelf.levels.map((one) => (one.id === file.id ? level : one)) : [...shelf.levels, level];
    shelf = { ...shelf, levels };
    // From here on it is a level of the game: undoing still goes back beyond this, but its name stays.
    if (isMoving) {
      drafts.forget(place.key);
      place.release();
      piece.name(file.id);
    }
    place = { key: target, began: onShelf(target)?.file, from: version, release };
    last.set(target);
    // What was changed while it was written is kept; else there is nothing to keep any more.
    keep();
    return { written: file.id };
  }

  /** One after the other, so that nobody finds the bench half changed. */
  let turn: Promise<unknown> = Promise.resolve();
  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const mine = turn.then(work);
    turn = mine.catch(() => {});
    return mine;
  }
  const bench: Bench = {
    get key() {
      return place.key;
    },
    piece,
    get isNamed() {
      return isLevelKey(place.key);
    },
    get lists() {
      return listsOf(shelf, drafts, { key: place.key, name: piece.document.id });
    },
    keep,
    open: (key) => inTurn(() => open(key)),
    create: () => inTurn(async () => beginNew(await look())),
    openFile: (text) => inTurn(() => openFile(text)),
    forget: (key) => inTurn(() => forget(key)),
    write: (file) => inTurn(() => write(file)),
  };

  const notes = await look();
  const before = last.get();
  const isThere = before !== undefined && (drafts.has(before) || onShelf(before) !== undefined);
  const answer = isThere ? await openKey(before, notes) : undefined;
  return { bench, notes: answer?.isOpened ? answer.notes : (await beginNew([...(answer?.notes ?? notes)])).notes };
}
