// Where the tiles of a choice stand on their sheet, and how high it is. Pure, like where.ts, and asked by the same test
// about every glass. What it says of a form has its room whichever is looked at, so nothing moves from tile to tile.
import type { Thing } from './what.ts';
import { type Box, broken, FONTS, GAP, type Lay, type Part, type Placed } from './where.ts';

/** At the edges, and how high its parts are: the name, a line, what is under the tiles, the button and the least of it. */
export const CHOICE = {
  x: 14,
  head: 40,
  title: 20,
  line: 18,
  about: 20,
  strengths: 42,
  take: 48,
  least: 40,
  end: 10,
} as const;
/** A tile: the air in it, a line of its name, its price; and its picture, as it should be at least and as it likes to be. */
export const TILES = { y: 7, name: 15, price: 20, least: 46, most: 88, seen: 26, across: 8, aim: 40 } as const;

export interface FormSheet {
  readonly title: string;
  readonly lines: readonly string[];
  readonly note?: string;
  readonly strengths?: readonly unknown[] | undefined;
}

const linesOf = (sentences: readonly string[], wide: number, widthOf: Parameters<Lay>[0]['widthOf']) =>
  Math.max(...sentences.map((one) => broken(one, wide, FONTS.line, widthOf).length));
const nameOf = ({ face }: Thing): string => (face.as === 'lent' ? ((face.data as { name?: string }).name ?? '') : '');

/** Its name beside what closes it, in as many lines as it takes. */
function headOf(title: string, wide: number, corner: number, widthOf: Parameters<Lay>[0]['widthOf']) {
  const lines = broken(title, wide - corner + CHOICE.x, FONTS.card, widthOf);
  return { title: lines, high: CHOICE.head + (lines.length - 1) * CHOICE.title };
}

/** The tiles side by side, all as high as the one with the longest name. */
function across(tiles: readonly Thing[], wide: number, gap: number, widthOf: Parameters<Lay>[0]['widthOf']) {
  const each = (wide - gap * (tiles.length - 1)) / Math.max(1, tiles.length);
  const names = tiles.map((tile) => broken(nameOf(tile), each - 8, FONTS.name, widthOf));
  return { each, names, rows: Math.max(1, ...names.map(({ length }) => length)) };
}

/** On a tile: its name, and how far down that begins, under its picture. */
const named = (lines: readonly string[] = [], picture: number): Partial<Placed> => ({
  lines,
  parts: { line: TILES.y + picture },
});

export const layForms =
  ({ title, lines, strengths }: FormSheet): Lay =>
  ({ shape, finger, widthOf, of, put }, sheet, room, corner) => {
    const wide = room.w - 2 * CHOICE.x;
    const [tiles, take] = [of('choice').slice(0, -1), of('choice').at(-1)];
    const head = headOf(title, wide, corner, widthOf);
    // The tiles and the button, which are always there: what they leave for the rest, and for the pictures.
    const stands = (isTight: boolean) => {
      const from = isTight ? head.high : Math.max(head.high, corner + 3);
      const row = across(tiles, isTight ? wide - corner + CHOICE.x : wide, TILES.across, widthOf);
      const words = 2 * TILES.y + row.rows * TILES.name + TILES.price;
      const takeHigh = Math.max(isTight ? CHOICE.least : CHOICE.take, finger);
      const least = isTight ? 0 : TILES.least;
      return { ...row, from, words, takeHigh, spare: room.h - from - words - least - GAP - takeHigh - CHOICE.end };
    };
    const wished = stands(false);
    // On a very low glass they stand beside what closes the sheet, without a word more, and small or without a picture.
    const isTight = wished.spare < 0;
    const { each, names, words, takeHigh, ...rest } = isTight ? stands(true) : wished;
    let { spare } = rest;
    const parts: Partial<Record<Part, number>> = {};
    // By how much it is missed: what it does, that it stays, and what it is worth, which needs the most.
    // The frame of a tile one looks at stands out of it, so what is above keeps off a little.
    const high = { line: linesOf(lines, wide, widthOf) * CHOICE.line + 4, note: CHOICE.line + 4, about: CHOICE.about };
    const fits = (more: number) => {
      if (isTight || more > spare) return false;
      spare -= more;
      return true;
    };
    const has = { line: fits(high.line), note: fits(high.note), worth: false };
    has.worth = strengths !== undefined && fits(high.about + CHOICE.strengths);
    const least = isTight ? 0 : TILES.least;
    const picture = isTight && spare < TILES.seen ? 0 : least + Math.min(TILES.most - least, Math.max(0, spare));

    let at = head.high;
    const place = (part: Part, isThere: boolean, more: number) => {
      if (!isThere) return;
      parts[part] = at;
      at += more;
    };
    place('note', has.note, high.note);
    const from = Math.max(at, rest.from);
    at = from;
    at += picture + words + GAP;
    place('line', has.line, high.line);
    place('about', has.worth, high.about);
    place('strengths', has.worth, CHOICE.strengths);
    const tall = at + takeHigh + CHOICE.end;
    const y = shape === 'upright' ? room.y + room.h - tall : room.y;
    const box = put(sheet, { x: room.x, y, w: room.w, h: tall }, { title: head.title, parts });
    tiles.forEach((tile, i) => {
      const left = room.x + CHOICE.x + i * (each + TILES.across);
      put(tile, { x: left, y: y + from, w: each, h: picture + words }, named(names[i], picture));
    });
    if (take) put(take, { x: room.x + CHOICE.x, y: y + at, w: wide, h: takeHigh });
    return box;
  };

export const layAims =
  ({ title, lines, note = '' }: FormSheet): Lay =>
  ({ shape, finger, widthOf, of, put }, sheet, room, corner) => {
    const wide = room.w - 2 * CHOICE.x;
    const head = headOf(title, wide, corner, widthOf);
    const { each, names, rows } = across(of('choice'), wide, GAP, widthOf);
    const high = Math.max(finger, 2 * TILES.y + TILES.aim + rows * TILES.name);
    const from = Math.max(head.high, corner + 3);
    const told = linesOf(lines, wide, widthOf) * CHOICE.line;
    const more = broken(note, wide, FONTS.about, widthOf).length * CHOICE.line;
    const isTold = from + high + GAP + told + more + CHOICE.end <= room.h;
    const tall = from + high + (isTold ? GAP + told + more : 0) + CHOICE.end;
    const y = shape === 'upright' ? room.y + room.h - tall : room.y;
    const parts: Placed['parts'] = isTold ? { line: from + high + GAP, note: from + high + GAP + told } : {};
    const box: Box = put(sheet, { x: room.x, y, w: room.w, h: tall }, { title: head.title, parts });
    of('choice').forEach((tile, i) => {
      const left = room.x + CHOICE.x + i * (each + GAP);
      put(tile, { x: left, y: y + from, w: each, h: high }, named(names[i], TILES.aim));
    });
    return box;
  };
