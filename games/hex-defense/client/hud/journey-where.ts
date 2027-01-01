// Where the things of journey.ts stand: the islands, the end of a level, a wave told in full, and a tip beside what it
// speaks of. Pure, like where.ts, and asked by the same test about every glass.
import type { Known } from './journey.ts';
import type { Thing } from './what.ts';
import {
  type Box,
  broken,
  FONTS,
  type Font,
  type Glass,
  type Kit,
  type Placed,
  type Placer,
  type Shape,
  type Sides,
  shapeOf,
} from './where.ts';

const GAP = 8;
const WIDE = 0.9;
/** A tile that is pressed, from its middle to a corner. */
const TILE = 25.5;
/** Someone who comes or got through: the picture's size, and how high the lines beside it are. */
export const KNOWN = { picture: 44, name: 20, line: 16, x: 12, y: 5 } as const;
/** A lamp of the end, from its middle to a corner, and what a line under it takes. */
export const LAMP = { radius: 29, line: 16 } as const;
export const ENDING = { x: 18, y: 16, title: 29, line: 19, about: 24 } as const;
/** The full coming wave: its head, the air under the line that tells of the last one or before it in the head, and what is
 * free at the right of the button that closes it. */
export const SCOUT = { head: 48, past: 7, beside: 14, close: 6 } as const;
export const HARBOUR = { x: 14, y: 14, name: 28, line: 18 } as const;
/** The strengths on that plate: how high they are at least, and what stands over and under the line about the chosen one. */
export const GRADE = { high: 42, over: 7, line: 16, under: 9 } as const;
/** An island's name, and its lamps under it. */
export const ISLE = { name: 21, lamps: 15, apart: 15 } as const;

/** Where the plate covers the near shore of an island, what one presses goes up so far from under it: farther up it would
 * be another's. By more than a little the name would lie over the land, so it is not seen there. */
const CREEPS = 150;
const LITTLE = 14;

const apart = (a: Box, b: Box): boolean => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
const inside = (a: Box, b: Box): boolean =>
  a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
const sum = (list: readonly number[]) => list.reduce((all, one) => all + one, 0);

/** How wide the plate of the chosen island is. On a low glass all of it is in one row. */
const PLATE: Readonly<Record<Shape, number>> = { upright: 430, wide: 340, low: 660 };

/** What of the glass the sea leaves to the HUD while one sails, in the page's points. */
export function seaRoom({ width, height, insets, measure }: Glass): Sides {
  const isLow = shapeOf(width / measure, height / measure) === 'low';
  return {
    top: insets.top + (isLow ? 20 : 58) * measure,
    right: insets.right,
    bottom: insets.bottom + (isLow ? 174 : 254) * measure,
    left: insets.left,
  };
}

/** The lines beside a picture. `isShort` leaves out what it is good at where it also tells what stops it. */
function linesOf({ good, stops }: Known, wide: number, isShort: boolean, { widthOf }: Kit) {
  const most = wide - KNOWN.picture - 8;
  const cut = (text: string) => broken(text, most, FONTS.about, widthOf);
  const lines = { good: isShort && stops ? [] : cut(good), stops: stops ? cut(stops) : [] };
  const high = KNOWN.name + (lines.good.length + lines.stops.length) * KNOWN.line + 2 * KNOWN.y;
  return { ...lines, high: Math.max(high, KNOWN.picture + 4) };
}

function standEnding(kit: Kit, head: Thing): void {
  if (head.face.as !== 'ending') return;
  const { left, right, top, bottom, shape, finger, widthOf, of, put } = kit;
  // On a low glass what happened stands at the left, and what to do at the right.
  const isTwo = shape === 'low';
  const wide = Math.min(isTwo ? 640 : shape === 'upright' ? 430 : 400, right - left);
  const room = wide - 2 * ENDING.x;
  const [main, ...others] = of('next');
  const longest = main?.face.as === 'button' ? 60 + widthOf(main.face.text, FONTS.go) : 0;
  const hand = isTwo ? Math.max(room * 0.4, longest) : room;
  const text = isTwo ? room - ENDING.x - hand : room;
  const title = broken(head.face.title, text, FONTS.title, widthOf);
  const lines = head.face.lines.flatMap((line) => broken(line, text, FONTS.line, widthOf));
  const { about } = head.face;
  const from = ENDING.y + title.length * ENDING.title + lines.length * ENDING.line + (about ? ENDING.about : 0) + 6;

  const lamps = of('middle').map((thing, _, { length }) => {
    const words = thing.face.as === 'lamp' ? broken(thing.face.text, text / length - 8, FONTS.about, widthOf) : [];
    return { thing, words };
  });
  const lampsIn = (room: number): { readonly high: number; readonly isNamed: boolean } => {
    const bare = lamps.length > 0 ? 2 * LAMP.radius + 16 : 0;
    const named = bare + Math.max(0, ...lamps.map(({ words }) => words.length)) * LAMP.line;
    // On the smallest glasses their words are only read aloud.
    return named <= room ? { high: named, isNamed: true } : { high: bare, isNamed: false };
  };
  // What is too narrow to be read is not told.
  const more = of('more').flatMap((thing) => {
    const high = Math.max(thing.height ?? 40, thing.press ? finger : 0);
    const least = thing.least ?? { w: 0, h: high };
    return least.w <= text ? [{ thing, high, least }] : [];
  });

  // The name of the next island may need a second line.
  const mainLines =
    main?.face.as === 'button' && main.face.line ? broken(main.face.line, hand - 78, FONTS.about, widthOf) : [];
  const mainHigh = Math.max(56, finger) + 15 * Math.max(0, mainLines.length - 1);
  const otherHigh = Math.max(46, finger);
  const least = Math.max(
    0,
    ...others.map(({ face }) => (face.as === 'button' ? 52 + widthOf(face.text, FONTS.button) : 0)),
  );
  const isRow = !isTwo && others.length > 1 && (hand - GAP * (others.length - 1)) / others.length >= least;
  const rows = isRow ? 1 : others.length;
  const doHigh = mainHigh + rows * (otherHigh + GAP);
  // On a low glass there is more room over the buttons than under the words: the last to tell stands there.
  const last = more.at(-1);
  const roomOver = bottom - top - 2 * ENDING.y - GAP - doHigh;
  const isOver = isTwo && more.length > 1 && last && last.least.h <= roomOver && last.least.w <= hand;
  const over = isOver ? more.pop() : undefined;
  const overHigh = over ? Math.min(over.high, roomOver) : 0;
  const handHigh = doHigh + (over ? overHigh + GAP : 0);

  const all = bottom - top - ENDING.y - from - (isTwo ? 0 : handHigh + GAP);
  const { high: lampsHigh, isNamed } = lampsIn(all);
  const spare = all - lampsHigh;
  // First what it is good at goes, then who cost least, and what somebody else counts before all of it.
  const known = (isShort: boolean) =>
    of('around').flatMap((thing) =>
      thing.face.as === 'known' ? [{ thing, ...linesOf(thing.face.who, text, isShort, kit) }] : [],
    );
  let who = known(false);
  if (sum(who.map(({ high }) => high)) > spare) who = known(true);
  while (who.length > 1 && sum(who.map(({ high }) => high)) > spare) who.pop();
  const whoHigh = sum(who.map(({ high }) => high));
  while (more.length > 0 && sum(more.map(({ least }) => least.h + 4)) + whoHigh > spare) more.pop();
  // Where not all can be as high as they would like, the last gives way first.
  let tooHigh = Math.max(0, sum(more.map(({ high }) => high + 4)) + whoHigh - spare);
  const further = more
    .toReversed()
    .map(({ thing, high, least }) => {
      const cut = Math.min(high - least.h, tooHigh);
      tooHigh -= cut;
      return { thing, high: high - cut };
    })
    .toReversed();
  const moreHigh = sum(further.map(({ high }) => high + 4));

  const told = from + lampsHigh + whoHigh + moreHigh;
  const high = (isTwo ? Math.max(told, ENDING.y + handHigh) : told + GAP + handHigh) + ENDING.y;
  const x = shape === 'wide' ? right - wide : (left + right - wide) / 2;
  const y = shape === 'upright' ? bottom - high : (top + bottom - high) / 2;
  put(head, { x, y, w: wide, h: high }, { title, lines, ...(isTwo && { split: text + 1.5 * ENDING.x }) });

  let at = y + from;
  lamps.forEach(({ thing, words }, i) => {
    const each = text / lamps.length;
    put(thing, { x: x + ENDING.x + i * each, y: at, w: each, h: lampsHigh - 8 }, { lines: isNamed ? words : [] });
  });
  at += lampsHigh;
  for (const { thing, high, good, stops } of who) {
    put(thing, { x: x + ENDING.x, y: at, w: text, h: high }, { cells: [{ x: x + ENDING.x, y: at, good, stops }] });
    at += high;
  }
  for (const { thing, high } of further) {
    put(thing, { x: x + ENDING.x, y: at, w: text, h: high });
    at += high + 4;
  }
  const handX = isTwo ? x + wide - ENDING.x - hand : x + ENDING.x;
  let down = isTwo ? y + (high - handHigh) / 2 : at + GAP;
  if (over) {
    put(over.thing, { x: handX, y: down, w: hand, h: overHigh });
    down += overHigh + GAP;
  }
  if (main) put(main, { x: handX, y: down, w: hand, h: mainHigh }, { lines: mainLines });
  down += mainHigh + GAP;
  const each = isRow ? (hand - GAP * (others.length - 1)) / others.length : hand;
  others.forEach((thing, i) => {
    const box = isRow ? { x: handX + i * (each + GAP), y: down } : { x: handX, y: down + i * (otherHigh + GAP) };
    put(thing, { ...box, w: each, h: otherHigh });
  });
}

function standIslands(kit: Kit, harbour: Thing): void {
  if (harbour.face.as !== 'harbour') return;
  const { w, h, left, right, top, bottom, shape, measure, finger, widthOf, of, put, hex } = kit;
  const inward = Math.max(TILE * WIDE, finger / 2);
  const corner = (id: string) => of('corner').find((thing) => thing.id === id);
  for (const thing of of('ground')) put(thing, { x: 0, y: 0, w, h });

  const wide = Math.min(PLATE[shape], right - left);
  const back = corner('back');
  if (back) put(back, hex(left + inward, top + TILE, TILE));
  const isRow = shape === 'low';
  const lit = corner('sum');
  const litWide = lit?.face.as === 'sum' ? widthOf(lit.face.text, FONTS.first) + 48 : 0;
  if (lit) put(lit, { x: right - litWide, y: top + 7, w: litWide, h: 36 });
  const [note] = of('note');
  if (note?.face.as === 'note') {
    // Under the two corners; on a low glass, which the plate needs, between them.
    const ends = isRow
      ? [left + Math.max(2 * inward, litWide) + GAP, right - Math.max(2 * inward, litWide) - GAP]
      : [left, right];
    const [from = left, to = right] = ends;
    const lines = broken(note.face.text, Math.min(430, to - from) - 28, FONTS.note, widthOf);
    const long = Math.max(...lines.map((line) => widthOf(line, FONTS.note))) + 28;
    const y = isRow ? top : top + 2 * TILE + GAP;
    put(note, { x: (from + to - long) / 2, y, w: long, h: lines.length * 18 + 10 }, { lines });
  }

  // The plate of the chosen one: its name between the two that lead to its neighbours, and under it what to do; in one
  // row on a low glass, where the islands need the height.
  const [before, after] = [corner('before'), corner('after')];
  const [sail] = of('next');
  // It has one size for all islands, and so what one presses stays under the finger from one to the next: it reckons with
  // the longest of all that can stand there, whichever is chosen.
  const { name, hint, about, ashore } = harbour.face;
  const deckWide = isRow ? Math.min(240, wide * 0.45) : wide - 2 * HARBOUR.x;
  const beside = isRow ? deckWide + GAP : 0;
  const inner = wide - 2 * HARBOUR.x - (before || after ? 4 * inward + 2 * GAP : 0) - beside;
  const meant = isRow ? inner : deckWide;
  /** So many lines the longest of them takes. */
  const most = (texts: readonly string[], wide: number, font: Font) =>
    Math.max(0, ...texts.map((text) => broken(text, wide, font, widthOf).length));
  const sailHigh = Math.max(56, finger) + 15 * Math.max(0, most(ashore.lines, deckWide - 60, FONTS.about) - 1);
  // The strengths stand over the button; what the chosen one means between the two, or in one row with the words.
  const gradeHigh = Math.max(GRADE.high, finger);
  const aboutOf = (count: number) => (count > 0 ? GRADE.over + count * GRADE.line : 0);
  const called = most(ashore.names, inner, FONTS.title);
  const sizes = (hints: number, abouts: number) => {
    const deckHigh = gradeHigh + (isRow ? 0 : aboutOf(abouts)) + GRADE.under + sailHigh;
    const words = called * HARBOUR.name + hints * HARBOUR.line + (isRow ? aboutOf(abouts) : 0);
    const headHigh = Math.max(words, 2 * TILE, isRow ? deckHigh : 0);
    const high = isRow ? headHigh + 2 * 10 : 2 * HARBOUR.y + headHigh + 10 + deckHigh;
    // The sea keeps its room, and the corners and a note of three lines theirs.
    const isGood = isRow ? words <= Math.max(deckHigh, 2 * TILE) : high + 2 * TILE + 74 <= bottom - top;
    return { hints, abouts, headHigh, deckHigh, high, isGood };
  };
  // Where there is no room for all its words, the hint and then the meaning are only read aloud.
  const [hints, abouts] = [most(ashore.hints, inner, FONTS.line), most(ashore.abouts, meant, FONTS.about)];
  const ways = [sizes(hints, abouts), sizes(0, abouts), sizes(0, 0)] as const;
  const size = ways.find(({ isGood }) => isGood) ?? ways[2];
  const { headHigh, deckHigh, high } = size;
  const plate = { x: shape === 'wide' ? right - wide : (left + right - wide) / 2, y: bottom - high, w: wide, h: high };
  const { x, y } = plate;
  const middle = isRow ? y + high / 2 : y + HARBOUR.y + headHigh / 2;
  const deck = isRow
    ? { x: x + wide - 10 - deckWide, y: middle - deckHigh / 2 }
    : { x: x + HARBOUR.x, y: y + high - HARBOUR.y - deckHigh };
  // The words of this one, in the middle of the room that they have.
  const title = broken(name, inner, FONTS.title, widthOf);
  const lines = size.hints > 0 ? balanced(hint, inner, FONTS.line, widthOf) : [];
  const meaning = size.abouts > 0 ? balanced(about, meant, FONTS.about, widthOf) : [];
  const words = title.length * HARBOUR.name + lines.length * HARBOUR.line + (isRow ? aboutOf(meaning.length) : 0);
  const from = middle - words / 2;
  put(harbour, plate, {
    ...{ title, lines, about: meaning, split: wide - beside },
    parts: {
      line: from - y,
      about: isRow
        ? from - y + words - meaning.length * GRADE.line
        : deck.y - y + gradeHigh + GRADE.over + ((size.abouts - meaning.length) * GRADE.line) / 2,
    },
  });
  if (before) put(before, hex(x + HARBOUR.x + inward - 2, middle, TILE));
  if (after) put(after, hex(x + wide - beside - HARBOUR.x - inward + 2, middle, TILE));
  of('grade').forEach((thing, i, row) => {
    const { face } = thing;
    const each = deckWide / row.length;
    const opens = face.as === 'shut' ? balanced(face.text, deckWide, FONTS.line, widthOf) : undefined;
    // What opens a closed one has the room of the meaning too.
    const tall = gradeHigh + (opens && !isRow ? aboutOf(size.abouts) : 0);
    put(thing, { x: deck.x + i * each, y: deck.y, w: each, h: tall }, { ...(opens && { lines: opens }) });
  });
  if (sail?.face.as === 'button') {
    const under = broken(sail.face.line ?? '', deckWide - 60, FONTS.about, widthOf);
    put(sail, { x: deck.x, y: deck.y + deckHigh - sailHigh, w: deckWide, h: sailHigh }, { lines: under });
  }

  // The names out on the sea, where there is room: the chosen one's first, which the plate has too.
  const free: Box = { x: left, y: top, w: right - left, h: bottom - top };
  const taken = kit.placed.filter(({ place }) => place !== 'ground').map(({ hit }) => hit);
  const isPicked = ({ face }: Thing) => face.as === 'isle' && face.isPicked;
  const names = new Map<Thing, { readonly box: Box; readonly isQuiet: boolean }>();
  for (const thing of of('isle').toSorted((a, b) => Number(isPicked(b)) - Number(isPicked(a)))) {
    const { face, at } = thing;
    if (!at || face.as !== 'isle') continue;
    const long = Math.max(widthOf(face.name, face.isPicked ? FONTS.card : FONTS.first), 2 * ISLE.apart) + 16;
    const tall = ISLE.name + ISLE.lamps;
    // A finger needs more than one sees, above and below.
    const more = thing.press ? Math.max(0, finger - tall) / 2 : 0;
    const middle = at.x / measure;
    // By the edge it moves in as long as its island is in sight.
    const isIn = middle > left && middle < right;
    const wished = middle - long / 2;
    const x = isIn ? Math.min(Math.max(wished, left), right - long) : wished;
    const isOver = x < plate.x + plate.w && x + long > plate.x;
    const lowest = plate.y - GAP - tall - more;
    const under = at.y / measure;
    const y = isOver && under < lowest + CREEPS ? Math.min(under, lowest) : under;
    const wish = { x, y: y - more, w: long, h: tall + 2 * more };
    const isFree = (box: Box) => inside(box, free) && taken.every((other) => apart(box, other));
    // Under it, or over the sea beside it when the plate is in the way. One that the plate pushes up to another's name
    // stands beside that.
    const sides = y < under ? taken.flatMap((other) => [other.x - long, other.x + other.w]) : [];
    const box = isPicked(thing)
      ? [wish, kit.clear(wish, free)].find(isFree)
      : [x, ...sides.toSorted((a, b) => Math.abs(a - x) - Math.abs(b - x))]
          .map((left) => ({ ...wish, x: left }))
          .find(isFree);
    if (!box) continue;
    taken.push(box);
    names.set(thing, { box: { ...box, y: box.y + more, h: tall }, isQuiet: box.y + more < under - LITTLE });
  }
  // In the order of the way, for the keys.
  for (const thing of of('isle')) {
    const name = names.get(thing);
    if (name) put(thing, name.box, { isQuiet: name.isQuiet });
  }
}

/** What makes room for a wave told in full on a glass too small for both, one after the other. */
const LESS = ['waves', 'keep', 'time', 'next'] as const;

/** A wave told in full, over the horn; on its side beside it. */
function standScout(kit: Kit): void {
  const [scout, close] = kit.of('scout');
  if (scout?.face.as !== 'scout') return;
  const { left, right, bottom, top, shape, finger, widthOf, put, hex } = kit;
  const { title, foes, past = '' } = scout.face;
  const inward = Math.max(TILE * 0.9 * WIDE, finger / 2);
  const afterName = KNOWN.x + 6 + widthOf(title, FONTS.card) + SCOUT.beside;
  const isLow = shape === 'low';

  function find(isShort: boolean) {
    const horn = kit.placed.find(({ place }) => place === 'next')?.hit;
    const others = kit.placed.filter(({ place }) => place !== 'next').map(({ hit }) => hit);
    // Lying low it stands beside the horn, two and two if there is room for it.
    const end = isLow && horn ? horn.x - GAP : right;
    const most = Math.min(isLow ? 640 : shape === 'upright' ? 430 : 340, end - left);
    const named = foes.map(({ name, count }) => widthOf(name, FONTS.first) + widthOf(`×${count}`, FONTS.foes));
    const least = KNOWN.picture + 16 + Math.max(...named);
    const isPaired = isLow && foes.length > 1 && (most - 2 * KNOWN.x - GAP) / 2 >= least;
    const columns = isPaired ? 2 : 1;
    const wide = isPaired ? most : Math.min(most, shape === 'upright' ? 430 : 340);
    const each = (wide - 2 * KNOWN.x - (columns - 1) * GAP) / columns;
    const x = shape === 'upright' ? (left + right - wide) / 2 : end - wide;
    const over = others.filter((box) => box.x < x + wide && box.x + box.w > x);
    const upper = Math.max(top, ...over.map((box) => box.y + box.h + GAP));
    const lowest = isLow || !horn ? bottom : horn.y - GAP;
    const cells = foes.map((who) => linesOf(who, each, isShort, kit));
    const rows = Array.from({ length: Math.ceil(cells.length / columns) }, (_, row) =>
      Math.max(...cells.slice(row * columns, (row + 1) * columns).map(({ high }) => high)),
    );
    // Beside the wave's name the line about the last one takes no room from those who come. Lying low it may break there.
    const told = (most: number) => (past ? broken(past, most, FONTS.about, widthOf) : []);
    const inHead = told(wide - afterName - GAP - 2 * inward - SCOUT.close);
    const isHeaded = past !== '' && inHead.length <= (isLow ? 2 : 1);
    const lines = isHeaded ? inHead : told(wide - 2 * KNOWN.x - 12);
    const under = isHeaded || !past ? 0 : lines.length * KNOWN.line + SCOUT.past;
    const high = SCOUT.head + sum(rows) + KNOWN.y + under;
    return {
      x,
      y: Math.max(upper, lowest - high),
      wide,
      high,
      columns,
      each,
      cells,
      rows,
      lines,
      isHeaded,
      fits: high <= lowest - upper,
    };
  }
  let found = find(false);
  if (!found.fits) found = find(true);
  for (const place of LESS) {
    if (found.fits) break;
    kit.drop(place);
    found = find(true);
  }
  const { x, y, wide, high, columns, each, cells, rows, lines, isHeaded } = found;
  const places = cells.map(({ good, stops }, i) => ({
    x: x + KNOWN.x + (i % columns) * (each + GAP),
    y: y + SCOUT.head + sum(rows.slice(0, Math.floor(i / columns))),
    ...{ good, stops },
  }));
  put(scout, { x, y, w: wide, h: high }, { cells: places, lines, ...(isHeaded && { split: afterName }) });
  if (close) put(close, hex(x + wide - inward - SCOUT.close, y + 4 + inward / WIDE, TILE * 0.9));
}

/** What makes room for a tip on a glass too small for both. */
const SPARE = ['waves', 'camera', 'keep'] as const;

/** Broken so that no line is much shorter than another: a word alone in the last one reads badly. */
function balanced(text: string, most: number, font: Font, widthOf: Kit['widthOf']): string[] {
  let lines = broken(text, most, font, widthOf);
  for (let wide = most - 8; wide > most / 2; wide -= 8) {
    const next = broken(text, wide, font, widthOf);
    if (next.length > lines.length) break;
    lines = next;
  }
  return lines;
}

/** How long its lines may be. With the shorter ones it has room between other things on a small phone. */
const TIP_LINES = [218, 150] as const;

/**
 * Beside what it speaks of, with a tail that points there; where there is no room, as near as there is. The keep is what
 * all of it is about, so it stands over that only where there is no other room.
 */
function standTip(kit: Kit): void {
  const [tip] = kit.of('tip');
  if (tip?.face.as !== 'tip') return;
  const { left, right, top, bottom, measure, widthOf, placed, put } = kit;
  const { face, at, by, off } = tip;
  const of = placed.find(({ id }) => id === by)?.hit;
  // A block of the land is about so large where one can build.
  const it: Box | undefined = of ?? (at && { x: at.x / measure - 27, y: at.y / measure - 24, w: 54, h: 48 });
  if (!it) return;
  // A button on a plate is spoken of from beyond the plate.
  const plate = placed.find(({ id, box }) => id !== by && inside(it, box))?.box ?? it;
  const [upper, lower] = [Math.min(it.y, plate.y), Math.max(it.y + it.h, plate.y + plate.h)];
  const middle = { x: it.x + it.w / 2, y: it.y + it.h / 2 };
  const held = (value: number, least: number, most: number) => Math.min(Math.max(least, most), Math.max(least, value));
  const shapes = TIP_LINES.map((most) => {
    const lines = balanced(face.text, most, FONTS.note, widthOf);
    const w = Math.max(...lines.map((line) => widthOf(line, FONTS.note))) + 28;
    const h = lines.length * 18 + 14;
    const along = held(middle.x - w / 2, left, right - w);
    const beside = held(middle.y - h / 2, top, bottom - h);
    const [across, down] = [held(middle.x, along + 18, along + w - 18), held(middle.y, beside + 14, beside + h - 14)];
    const tail = 9;
    const above: Box = { x: along, y: upper - h - tail, w, h };
    const sides = [
      { box: above, tail: { x: across, y: upper - tail } },
      { box: { ...above, y: lower + tail }, tail: { x: across, y: lower + tail } },
      { box: { x: it.x - w - tail, y: beside, w, h }, tail: { x: it.x - tail, y: down } },
      { box: { x: it.x + it.w + tail, y: beside, w, h }, tail: { x: it.x + it.w + tail, y: down } },
    ];
    return { lines, above, sides };
  });
  const free: Box = { x: left, y: top, w: right - left, h: bottom - top };
  const keep: Box | undefined = off && {
    ...{ x: (off.x - off.half) / measure, y: off.top / measure },
    ...{ w: (2 * off.half) / measure, h: (off.low - off.top) / measure },
  };
  /** As near as it gets without lying on anything, nor on any of `also`. */
  function clearOf(also: readonly Box[]): Pick<Placed, 'box' | 'lines' | 'tail'> | undefined {
    const isFree = (box: Box) =>
      inside(box, free) && placed.every(({ hit }) => apart(box, hit)) && also.every((other) => apart(box, other));
    for (const { lines, sides } of shapes) {
      const side = sides.find(({ box }) => isFree(box));
      if (side) return { lines, ...side };
    }
    const near = shapes.map(({ lines, above }) => {
      const box = kit.clear(above, free, also);
      return { lines, box, far: Math.hypot(box.x - above.x, box.y - above.y) };
    });
    const [best] = near.filter(({ box }) => isFree(box)).toSorted((a, b) => a.far - b.far);
    return best && { lines: best.lines, box: best.box };
  }
  const find = () => (keep && clearOf([keep])) ?? clearOf([]);
  let found = find();
  for (const place of SPARE) {
    if (found) break;
    kit.drop(place);
    found = find();
  }
  const [{ lines, above }] = shapes as [(typeof shapes)[number]];
  const { box, ...more } = found ?? { box: kit.clear(above, free), lines };
  put(tip, box, more);
}

export const PLACE_JOURNEY: Placer = {
  whole(kit) {
    const [head] = kit.of('head');
    if (head?.face.as === 'ending') standEnding(kit, head);
    else if (head?.face.as === 'harbour') standIslands(kit, head);
    else return false;
    return true;
  },
  beside(kit) {
    standScout(kit);
    standTip(kit);
  },
};
