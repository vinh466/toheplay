// The level one works on: what it is now and was before, what was tried of it, and the last cells that could be drawn. It
// does not know where it is kept (bench.ts); only whether a person did something to it since it was opened.
import type { Cells } from '../../sketch/draw.ts';
import { type Document, nameOfCells } from '../draft/document.ts';
import { nowTried, type Tried } from '../draft/finished.ts';
import { edit, everywhere, type History, historyOf, redo, settle, undo } from '../draft/history.ts';
import type { Work } from './drafts.ts';

export interface Piece extends Work {
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly isTouched: boolean;
  /** These three say whether the level is another now. */
  edit(make: (document: Document) => Document, run?: string): boolean;
  undo(): boolean;
  redo(): boolean;
  /** What was one step is over. */
  settle(): void;
  nowTried(hash: string, what: Parameters<typeof nowTried>[2]): void;
  /** The tool has drawn it. True if it is just opened and its file has other cells. */
  drawn(cells: Cells | undefined): boolean;

  /** Another level takes its place. `isWhole`: its cells are said to be those of its sketch. `isNews`: nobody has kept
   * it yet, as if a person had just made it. */
  start(work: Work & { readonly isWhole?: boolean }, isNews: boolean): void;
  /** It has this name from here on, and undoing does not bring back another. */
  name(id: string): void;
}

const isSame = (one: Document, other: Document) =>
  one.id === other.id && one.rules === other.rules && one.sketch === other.sketch && one.play === other.play;

export function createPiece(first: Document): Piece {
  let history: History<Document> = historyOf(first);
  let tried: Tried | undefined;
  let cells: Cells | undefined;
  /** The cells in the file that was opened, until the tool has drawn its sketch once. */
  let given: Cells | undefined;
  let isTouched = false;

  function change(next: History<Document>): boolean {
    const isAnother = next.now !== history.now;
    history = next;
    if (isAnother) isTouched = true;
    return isAnother;
  }
  return {
    get document() {
      return history.now;
    },
    get tried() {
      return tried;
    },
    get cells() {
      return cells;
    },
    get canUndo() {
      return history.past.length > 0;
    },
    get canRedo() {
      return history.future.length > 0;
    },
    get isTouched() {
      return isTouched;
    },
    edit: (make, run) => change(edit(history, make(history.now), run)),
    undo: () => change(undo(history)),
    redo: () => change(redo(history)),
    settle() {
      history = settle(history);
    },
    nowTried(hash, what) {
      tried = nowTried(tried, hash, what);
      isTouched = true;
    },
    drawn(next) {
      const isOther = given !== undefined && next !== undefined && nameOfCells(given) !== nameOfCells(next);
      given = undefined;
      cells = next ?? cells;
      return isOther;
    },
    start(work, isNews) {
      history = historyOf(work.document);
      ({ tried, cells } = work);
      given = work.isWhole ? cells : undefined;
      isTouched = isNews;
    },
    name(id) {
      history = everywhere(history, (document) => (document.id === id ? document : { ...document, id }), isSame);
    },
  };
}
