// The shelf of the Studio: the levels of the game as files, read and written with care. What comes from the page is
// checked again here by the game's own code, for a file on the shelf goes into the game. It is given a level's id and
// never a path, writes beside the file and puts it in its place at once, and refuses when somebody else changed the file
// since it was opened.
import { createHash, randomUUID } from 'node:crypto';
import {
  closeSync,
  existsSync,
  lstatSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { canonical, readLevel } from '../rules/level.ts';
import { cellsOf, drawSketch, withoutCells } from '../sketch/draw.ts';
import { finishedAs, isFinished, readTried } from '../studio/draft/finished.ts';
import { LONGEST_ID } from '../studio/draft/limits.ts';
import { listOf, readOrder } from './list.ts';
import { tidy } from './tidy.ts';

export interface OnShelf {
  readonly id: string;
  /** Names this very text of the file; whoever writes says which one was opened. */
  readonly version: string;
  /** Nothing if it is no JSON: one broken file must not hide the others. */
  readonly file: unknown;
}
/** Why a level is not taken. */
export type Refusal =
  | 'bad-id'
  /** It is not whole, or not the level it says it is. */
  | 'not-sound'
  | 'other-cells'
  | 'other-hash'
  | 'not-finished'
  /** The file is another than the one that was opened. */
  | 'changed';
export type Put = { readonly version: string } | { readonly refused: Refusal };

export interface Shelf {
  /** The game's levels in their order. */
  levels(): OnShelf[];
  /** `opened`: the version it was read in; nothing for a new level. */
  put(id: string, file: unknown, opened: string | undefined): Put;
}

const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const versionOf = (text: string): string => createHash('sha256').update(text).digest('hex');

/** `content` is the folder with `levels/`, `order.json` and `files.ts`. */
export function shelfAt(content: string): Shelf {
  const levels = join(content, 'levels');
  const orderFile = join(content, 'order.json');
  const pathOf = (id: string) => join(levels, `${id}.json`);

  /** A file of our own there, and not a link that leads out of the folder. */
  const textOf = (id: string): string | undefined => {
    const path = pathOf(id);
    const found = lstatSync(path, { throwIfNoEntry: false });
    if (!found) return undefined;
    if (!found.isFile()) throw new Error(`${path} is no plain file`);
    return readFileSync(path, 'utf8');
  };

  return {
    levels() {
      const order = readOrder(readFileSync(orderFile, 'utf8'));
      const there = readdirSync(levels)
        .filter((name) => name.endsWith('.json'))
        .map((name) => name.slice(0, -'.json'.length));
      // One that is in no order yet is shown too, or nobody would know why it is not in the game.
      const ids = [...order.filter((id) => there.includes(id)), ...there.filter((id) => !order.includes(id)).sort()];
      return ids.map((id) => {
        const text = textOf(id) ?? '';
        return { id, version: versionOf(text), file: parsed(text) };
      });
    },
    put(id, file, opened) {
      const refused = refusalOf(id, file);
      if (refused) return { refused };
      const before = textOf(id);
      if ((before === undefined ? undefined : versionOf(before)) !== opened) return { refused: 'changed' };
      // Read before anything is written: with an order that is broken a level would lie there and be in no game.
      const order = readOrder(readFileSync(orderFile, 'utf8'));
      const text = tidy(`content/levels/${id}.json`, JSON.stringify(file));
      if (text !== before) replace(pathOf(id), text);
      if (!order.includes(id)) {
        const longer = [...order, id];
        // The list last: until it is there the game has the levels it had.
        replace(orderFile, tidy('content/order.json', JSON.stringify(longer)));
        replace(join(content, 'files.ts'), listOf(longer));
      }
      return { version: versionOf(text) };
    },
  };
}

function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** Everything the page has checked, again. */
function refusalOf(id: string, file: unknown): Refusal | undefined {
  if (!ID.test(id) || id.length > LONGEST_ID) return 'bad-id';
  const { level } = readLevel(file);
  if (!level) return 'not-sound';
  if (level.id !== id) return 'bad-id';
  const { play, draft, hash } = file as {
    play: Record<string, unknown>;
    draft?: Record<string, unknown>;
    hash: string;
  };
  const { drawn } = drawSketch(draft);
  if (!drawn || !isDeepStrictEqual({ ...cellsOf(drawn), ...withoutCells(play) }, play)) return 'other-cells';
  const name = createHash('sha256')
    .update(canonical(file as Record<string, unknown>))
    .digest('hex');
  if (hash !== name) return 'other-hash';
  return isFinished(finishedAs(hash, readTried(draft?.tried))) ? undefined : 'not-finished';
}

/** Puts a text in the place of a file at once: whoever reads it finds the old one or the new one, never half of one. */
function replace(path: string, text: string): void {
  const beside = `${path}.${randomUUID()}.tmp`;
  // `wx`: it must not be there yet.
  const target = openSync(beside, 'wx');
  try {
    writeFileSync(target, text);
    closeSync(target);
    renameSync(beside, path);
  } finally {
    if (existsSync(beside)) rmSync(beside);
  }
}
