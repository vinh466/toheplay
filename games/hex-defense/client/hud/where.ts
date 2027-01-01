// Where each thing of the HUD stands: a list in, the same list with a box for each out. Pure: it is told how large the
// glass is and how wide words are, so a test asks it about every screen in every state (test/hud.test.ts).
//
// Lengths are in the HUD's own points. One of them is `measure` points of the page: on a phone set to show much on its
// glass everything grows, so that a thumb finds the same button (Q-067). The camera takes the same measure for its cells.

import type { Block } from '../scene/place.ts';
import type { ValueOf } from '../settings/list.ts';
import type { Copy } from '../ui/copy.ts';
import { type Frame, type Near, placeNear, type Side, type Size, type Way } from './near.ts';
import type { Face, Place, Thing } from './what.ts';

export interface Sides {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}
/** In the page's points. */
export interface Glass {
  readonly width: number;
  readonly height: number;
  /** What a notch or a bar of the phone takes. */
  readonly insets: Sides;
  readonly measure: number;
}
export interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}
export interface Placed extends Thing {
  readonly box: Box;
  /** What takes a touch, where that is more than one sees: 44 points of the page at least. */
  readonly hit: Box;
  /** A tile in a honeycomb takes touches within its six sides only, for its neighbours' corners are in its box. */
  readonly isHex?: boolean;
  /** Where a sign points, in degrees from the right, clockwise. */
  readonly turn?: number;
  /**
   * Those who come: the middle of each one's picture, and the wave's name, with how high it stands if it is in their row.
   */
  readonly row?: {
    readonly title: string;
    readonly at: readonly { readonly x: number; readonly y: number }[];
    readonly name?: number;
    /** The line about the last wave, where there is room for it. */
    readonly past?: number;
  };
  /** The name of a row, broken into lines. */
  readonly title?: readonly string[];
  /** Words broken into lines. */
  readonly lines?: readonly string[];
  /** And others, which stand where `parts` says. */
  readonly about?: readonly string[];
  /** What is at the chosen cell lies over it, so it steps back. */
  readonly isFaint?: boolean;
  /** It has no place of its own to be seen at: only who points at it or comes to it with the keys sees it. */
  readonly isQuiet?: boolean;
  /** How far down in the panel each of its parts begins. What there is no room for is not in it. */
  readonly parts?: Readonly<Partial<Record<Part, number>>>;
  /** Where the tail of a tip points to; a tip without room beside what it speaks of has none. */
  readonly tail?: { readonly x: number; readonly y: number };
  /** Each of those told of on a plate: the upper left corner of its picture's place, and the lines beside it. */
  readonly cells?: readonly {
    readonly x: number;
    readonly y: number;
    readonly good: readonly string[];
    readonly stops: readonly string[];
  }[];
  /** How far from its left edge a plate is parted in two, or the line beside its name begins. */
  readonly split?: number;
}
export type Part = 'note' | 'line' | 'about' | 'strengths' | 'rows' | 'did' | 'aheadIs' | 'ahead';

/** A round typeface at 600 and 800; the numbers and what is pressed are bold. */
export interface Font {
  readonly size: number;
  readonly isBold?: boolean;
}
export type WidthOf = (text: string, font: Font) => number;

/** What a list that places itself is told (`stand` of a lent face): the left edge, from the upper end to the lower. */
export interface Edge {
  readonly shape: Shape;
  readonly left: number;
  readonly from: number;
  readonly end: number;
  /** The small map, and where it ends or would. */
  readonly map: Box | undefined;
  readonly mapEnd: number;
  /** The least a finger needs. */
  readonly finger: number;
  /** Those who come next stand with the line of the last wave. */
  readonly isTold: boolean;
  /** Nothing else stands there. */
  isFree(box: Box): boolean;
  put(thing: Thing, box: Box): void;
  hex(x: number, y: number, radius: number): Box;
  /** So many of them, and a tile that turns to the others. */
  fold(rows: readonly Thing[], slots: number): Thing[];
}
/** Says where what is above it ends. */
export type Stand = (things: readonly Thing[], edge: Edge) => number;
/**
 * How a panel of its own takes its place, with what is on it (`lay` of a lent face): `room` is the most there is for it.
 * On a glass that stands it is at the lower end of that, else at the upper. What closes it takes its upper right corner,
 * `corner` far in from both edges. Says what it took.
 */
export type Lay = (kit: Kit, panel: Thing, room: Box, corner: number) => Box;

/** Sizes that the one who draws needs too. */
export const FONTS = {
  count: { size: 19, isBold: true },
  tile: { size: 17, isBold: true },
  /** Under a picture, in a tile. */
  name: { size: 13, isBold: true },
  first: { size: 15, isBold: true },
  small: { size: 13, isBold: true },
  foes: { size: 14, isBold: true },
  wave: { size: 14, isBold: true },
  button: { size: 16, isBold: true },
  note: { size: 13.5 },
  sign: { size: 14, isBold: true },
  title: { size: 24, isBold: true },
  line: { size: 14 },
  row: { size: 16, isBold: true },
  about: { size: 12.5 },
  value: { size: 14, isBold: true },
  gold: { size: 14.5, isBold: true },
  card: { size: 17, isBold: true },
  hint: { size: 13.5, isBold: true },
  strength: { size: 15, isBold: true },
  /** The large button of a screen, and a letter of the game's name, which grows with its tile. */
  go: { size: 19, isBold: true },
  letter: { size: 34, isBold: true },
} as const satisfies Readonly<Record<string, Font>>;

export const EDGE = 8;
export const GAP = 6;
/** A tile of the map as a button: from its middle to a corner. Its width is nine tenths of its height. */
export const TILE = 25.5;
const WIDE = 0.9;
/** The least a finger needs, in the page's points. */
export const FINGER = 44;
/** What the lower edge keeps free for what is next, whatever it is now: so the camera's buttons never move. */
const DOCK = 136;
/**
 * A line about the last wave, in what is next: how much higher it makes that, how much closer the rows may stand for it,
 * what it keeps free beside it, and how wide it may make a plate at the right.
 */
const PAST = { high: 14, closer: 8, beside: 30, most: 370 } as const;
/** On its side what is next stands at the right, so wide. */
const COLUMN = 300;
const PLATE = 214;
export const BEAD = 18;
/** How wide one kind of the next wave is, with its number. */
export const FOE = 44;
/** The count begins a little over the picture. */
export const COUNT = 16;
/** So much further from the picture of a boss, which is wider. */
export const WIDER = 5;
/** The sign after the wave's name that there is more to read: its middle after the name's end, and its size. */
export const ABOUT = { x: 11, size: 15 } as const;

/** A button at a chosen cell, from its middle to a corner: a tile a little larger than the rest, for a thumb. */
const ACT = 34;
/** The card: how wide it is, what it keeps free at its edges, and how high its parts are. */
export const CARD = {
  w: 236,
  x: 14,
  y: 11,
  head: 24,
  line: 17,
  about: 19,
  strengths: 42,
  /** As high as the strengths with the line over them: one kind has these where others have those. */
  numbers: 61,
  hint: 20,
} as const;
/** The panel of a tower. */
export const FACTS = { w: 330, x: 16, head: 50, line: 18, strength: 25, row: 23, about: 22, ahead: 76 } as const;
/**
 * The bar of a boss: on a phone held upright, or beside a tower's panel, it is no wider than one can read, for the land is
 * what one looks at. `beside`: what it needs beside its name.
 */
const BOSS = { upright: 240, wide: 380, h: 34, beside: 56 } as const;
/** Narrower than this its words do not fit. */
const LEAST_BOOK = 240;
/** The plain numbers on it stand side by side, but on a very narrow glass. */
export const factColumns = (wide: number): number => (wide < 325 ? 1 : 2);
/** Further from where they fit than this, for the player moved the land away, the buttons wait for it to come back. */
const MOST_OFF = 40;

export type Shape = 'upright' | 'wide' | 'low';
/** Lower than this, what stands above leaves too little for the rest. */
const LOW_GLASS = 480;
/** The glass stands, or is so nearly square that things are laid out as if it did. The sea is told so too. */
export const standsUpright = (w: number, h: number): boolean => w <= h * 1.15;
export const shapeOf = (w: number, h: number): Shape =>
  standsUpright(w, h) ? 'upright' : h < LOW_GLASS ? 'low' : 'wide';

const TIMES: Readonly<Record<ValueOf<'size'>, number>> = { small: 0.85, auto: 1, large: 1.2 };

/** The shorter side of a glass is never less than this in the HUD's own points: then six towers fit at a cell. */
const LEAST_SHORT = 290;

/** By the shorter side of a phone, a little larger on a tablet, by the height on a computer. */
export function measureOf(width: number, height: number, isTouch: boolean, size: ValueOf<'size'>): number {
  const short = Math.min(width, height);
  const between = (least: number, value: number, most: number) => Math.min(most, Math.max(least, value));
  const own = !isTouch ? between(1, short / 760, 1.25) : short >= 720 ? 1.25 : between(1, short / 400, 1.6);
  return Math.round(Math.min(own * TIMES[size], short / LEAST_SHORT) * 100) / 100;
}

/**
 * How much of each side the land leaves to the HUD when all of it is shown, in the page's points. It is the same for
 * everything one does on this glass, so the land never moves by itself.
 */
export function roomFor({ width, height, insets, measure }: Glass): Sides {
  const shape = shapeOf(width / measure, height / measure);
  const top = EDGE + 42 + GAP + (shape === 'upright' ? 26 + GAP : 0);
  const [right, bottom] = shape === 'upright' ? [0, DOCK + EDGE] : [PLATE + 2 * EDGE, EDGE];
  return {
    top: insets.top + top * measure,
    right: insets.right + right * measure,
    bottom: insets.bottom + bottom * measure,
    left: insets.left,
  };
}

/** The tile behind which stand those there is no room for. */
export const MORE = 'more-';

/**
 * What of a place is shown where only so many fit: the first ones, and a tile that turns to the next. `page` counts how
 * often it was pressed.
 */
export function fold(
  list: readonly Thing[],
  slots: number,
  page: number,
  says: string,
  face: Face = { as: 'tile', tone: 'tile', icon: 'more' },
): Thing[] {
  if (list.length <= slots) return [...list];
  const [first] = list;
  if (!first || slots < 1) return [];
  const each = Math.max(1, slots - 1);
  const from = (page % Math.ceil(list.length / each)) * each;
  const more: Thing = {
    id: `${MORE}${first.place}`,
    place: first.place,
    face,
    says,
    press: 'on',
  };
  return [...list.slice(from, from + each), more];
}

const apart = (a: Box, b: Box): boolean => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;

/** The nearest place to a wished one that lies in `room` and on none of the others. */
function clear(wish: Box, room: Box, others: readonly Box[]): Box {
  const { w, h } = wish;
  const [right, low] = [Math.max(room.x, room.x + room.w - w), Math.max(room.y, room.y + room.h - h)];
  const held = (value: number, least: number, most: number) => Math.min(most, Math.max(least, value));
  const xs = [wish.x, ...others.flatMap((o) => [o.x - w - GAP, o.x + o.w + GAP])].map((x) => held(x, room.x, right));
  const ys = [wish.y, ...others.flatMap((o) => [o.y - h - GAP, o.y + o.h + GAP])].map((y) => held(y, room.y, low));
  const off = ({ x, y }: Box) => Math.hypot(x - wish.x, y - wish.y);
  const free = xs
    .flatMap((x) => ys.map((y) => ({ x, y, w, h })))
    .filter((box) => others.every((other) => apart(box, other)));
  const best = free.reduce<Box | undefined>((a, b) => (a && off(a) <= off(b) ? a : b), undefined);
  return best ?? { x: held(wish.x, room.x, right), y: held(wish.y, room.y, low), w, h };
}

/** Breaks at spaces. */
export function broken(text: string, most: number, font: Font, widthOf: WidthOf): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && widthOf(next, font) > most) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  return line ? [...lines, line] : lines;
}

/** What a screen in a file of its own needs to place its things: the glass, in the HUD's points, and how to put one. */
export interface Kit {
  readonly w: number;
  readonly h: number;
  readonly shape: Shape;
  readonly measure: number;
  /** Within the notch and a small edge. */
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
  /** The least a finger needs. */
  readonly finger: number;
  readonly widthOf: WidthOf;
  /** What stands there already. */
  readonly placed: readonly Placed[];
  /** How often the tile that shows more was pressed, by its id, and what it says. */
  readonly pages: StandOf['pages'];
  readonly more: string;
  of(place: Place): Thing[];
  put(thing: Thing, box: Box, more?: Partial<Placed>): Box;
  hex(x: number, y: number, r: number): Box;
  /** The nearest place to a wished one on which nothing else stands, nor any of `also`. */
  clear(wish: Box, room: Box, also?: readonly Box[]): Box;
  /** Takes away what stands in a place, on a glass that has no room for both. */
  drop(place: Place): void;
}
/** Places what is in a file of its own: the title, and what comes later. */
export interface Placer {
  /** A screen that is all there is; false if it is another one's. */
  whole?(kit: Kit): boolean;
  /** What stands on the land beside all else. */
  beside?(kit: Kit): void;
}

export interface StandOf {
  readonly glass: Glass;
  readonly widthOf: WidthOf;
  readonly copy: Pick<Copy, 'more'>;
  /** How often the tile that shows more was pressed, by its id. */
  readonly pages: ReadonlyMap<string, number>;
  /** The chosen block, in the page's points from the picture's upper left corner, and how its buttons stand. */
  readonly near?: { readonly block: Block; readonly way: Way; readonly side?: Side | undefined } | undefined;
  readonly placers?: readonly Placer[];
}

export const stand = (things: readonly Thing[], of: StandOf): Placed[] => lay(things, of).placed;

/** How far the land must glide, in the page's points, so that all that belongs to the chosen block is on the glass. */
export function glideFor(things: readonly Thing[], of: StandOf) {
  const { shift, side } = lay(things, of);
  return { x: shift.x * of.glass.measure, y: shift.y * of.glass.measure, side };
}

/** How many lines the longest of some sentences takes on a card. */
const longest = (sentences: readonly string[], widthOf: WidthOf): number =>
  Math.max(...sentences.map((one) => broken(one, CARD.w - 2 * CARD.x, FONTS.line, widthOf).length));

/** How large a card can become, with the longest of its sentences and what the next touch does; then without the first. */
function sizesOf({ lines, strengths, numbers }: Extract<Face, { as: 'card' }>, widthOf: WidthOf): Size[] {
  const most = longest(lines, widthOf);
  const rows = (strengths ? CARD.about + CARD.strengths : 0) + (numbers ? CARD.numbers : 0);
  const least = { w: CARD.w, h: 2 * CARD.y + CARD.head + rows + CARD.hint };
  const all = { w: CARD.w, h: least.h + most * CARD.line };
  return rows > 0 ? [all, least] : [all];
}

function lay(things: readonly Thing[], { glass, widthOf, copy, pages, near, placers = [] }: StandOf) {
  let shift: Near['shift'] = { x: 0, y: 0 };
  let cardSide: Side | undefined;
  const { insets, measure } = glass;
  const [w, h] = [glass.width / measure, glass.height / measure];
  const shape = shapeOf(w, h);
  const left = insets.left / measure + EDGE;
  const right = w - insets.right / measure - EDGE;
  const top = insets.top / measure + EDGE;
  const bottom = h - insets.bottom / measure - EDGE;
  const finger = FINGER / measure;
  const pitch = Math.max(2 * TILE + 1, finger);
  const placed: Placed[] = [];
  const of = (place: Place) => things.filter((thing) => thing.place === place);

  /**
   * Puts a thing there. A box smaller than a finger takes touches beyond what one sees. What is gone, or still to come,
   * only has its room.
   */
  function put(thing: Thing, box: Box, more: Partial<Placed> = {}): Box {
    if (thing.isGone) return box;
    const [wide, high] = thing.press ? [Math.max(box.w, finger), Math.max(box.h, finger)] : [box.w, box.h];
    const hit = { x: box.x - (wide - box.w) / 2, y: box.y - (high - box.h) / 2, w: wide, h: high };
    placed.push({ ...thing, box, hit, ...more });
    return box;
  }
  const hex = (x: number, y: number, r: number): Box => ({ x: x - r * WIDE, y: y - r, w: 2 * r * WIDE, h: 2 * r });
  /** The middle of a tile that ends at an edge, also when a finger needs more than one sees. */
  const inward = Math.max(TILE * WIDE, finger / 2);

  const kit: Kit = {
    ...{ w, h, shape, measure, left, right, top, bottom, finger, widthOf, placed, of, put, hex, pages },
    more: copy.more,
    clear: (wish, room, also = []) => clear(wish, room, [...placed.map(({ hit }) => hit), ...also]),
    drop(place) {
      placed.splice(0, placed.length, ...placed.filter((thing) => thing.place !== place));
    },
  };
  if (placers.some((placer) => placer.whole?.(kit))) return { placed, shift, side: cardSide };
  if (of('ground').length > 0) {
    for (const thing of of('ground')) put(thing, { x: 0, y: 0, w, h });
    comb();
    return { placed, shift, side: cardSide };
  }

  // The upper edge: what the keep has and time, then the waves, the boss and what is told, one below the other.
  let keep = left;
  for (const thing of of('keep')) {
    if (thing.face.as !== 'counts') continue;
    const { lives, gold } = thing.face;
    const wide = 92 + widthOf(String(lives), FONTS.count) + widthOf(String(gold), FONTS.count);
    keep = put(thing, { x: left, y: top, w: wide, h: 42 }).w + left;
  }
  // Side by side; one below the other where a rich keep leaves no room for that.
  const time = of('time');
  const isStacked = keep + GAP > right - 2 * inward - (time.length - 1) * pitch;
  time.forEach((thing, i) => {
    const [x, y] = isStacked ? [0, i * pitch] : [i * pitch, 0];
    put(thing, hex(right - inward - x, top + TILE + y, TILE));
  });
  const [timeWide, timeHigh] = isStacked ? [1, time.length] : [time.length, 1];
  let timeFrom = right - 2 * inward - (timeWide - 1) * pitch;
  const timeEnd = top + TILE + Math.max(TILE, finger / 2) + (timeHigh - 1) * pitch;

  // On a very low glass the camera's have no row between time and what is next: they go on beside time.
  const isBeside = shape === 'low' && bottom - DOCK - timeEnd - GAP < pitch;
  if (isBeside) {
    const slots = Math.floor((timeFrom - keep - GAP) / pitch);
    const shown = fold(of('camera'), slots, pages.get(`${MORE}camera`) ?? 0, copy.more);
    shown.forEach((thing, i) => {
      put(thing, hex(timeFrom - pitch + inward - i * pitch, top + TILE, TILE));
    });
    timeFrom -= shown.length * pitch;
  }

  // What tells of the game stands in the middle: below the keep's and time, or between them on a low glass. Where that is
  // too narrow, it stands at the left under the waves.
  const wavesEnd = top + 42 + GAP + 26 + GAP;
  const [boss] = of('boss');
  /** What its bar needs at least. */
  const least = boss?.face.as === 'boss' ? BOSS.beside + widthOf(boss.face.name, FONTS.small) : 0;
  /** The panel of a tower where it is no sheet: a column at the right, on a low glass beside the bar of a boss. */
  let column: Omit<Box, 'h'> | undefined;
  if (of('facts').length > 0 && shape !== 'upright') {
    // Beside time's tiles where the glass is too low for one below the other, if there is room between them and the counts.
    const room = timeFrom - 2 * GAP - keep;
    const isBetween = shape === 'low' && room >= LEAST_BOOK;
    const end = isBetween ? timeFrom - GAP : right;
    const wide = Math.min(FACTS.w, isBetween ? room : right - left, end - left - GAP - least);
    column = { x: end - wide, y: isBetween ? top : timeEnd + GAP, w: wide };
  }
  const between = { from: Math.max(keep, left + 200), to: timeFrom };
  const isBetween = shape === 'low' && between.to - between.from > 212;
  const beside = { from: left, to: shape === 'low' ? right - COLUMN - GAP : right };
  let middle = isBetween ? between : beside;
  let under = isBetween ? top : shape === 'low' ? wavesEnd : top + 42 + GAP;
  const centred = (wide: number, high: number): Box => {
    const x = (middle.from + middle.to - wide) / 2;
    const box = { x, y: under, w: wide, h: high };
    under += high + GAP;
    return box;
  };
  for (const thing of of('waves')) {
    if (thing.face.as !== 'waves') continue;
    const { beads, text } = thing.face;
    const wide = beads.length * BEAD + 14 + (text ? widthOf(text, FONTS.small) + 10 : 0);
    if (shape === 'wide') {
      put(thing, { x: (w - wide) / 2, y: top + 8, w: wide, h: 26 });
      continue;
    }
    // A long string runs under time's tiles, which are higher than what the keep has.
    const y = (left + wide > timeFrom ? timeEnd : top + 42) + GAP;
    put(thing, { x: left, y, w: wide, h: 26 });
    if (shape === 'upright') under = Math.max(y + 26, isStacked ? timeEnd : 0) + GAP;
  }
  const most = () => Math.min(430, middle.to - middle.from - (middle === between ? 2 * GAP : 0));
  let bossEnd = 0;
  if (boss) {
    // Being no higher than the counts, it needs less room between them and time than what is told does. Each line that
    // is spared on such a glass is needed by the card of a tower.
    const slot = timeFrom - keep - 2 * GAP;
    let box: Box = { x: keep + GAP, y: top, w: Math.min(BOSS.wide, slot), h: BOSS.h };
    // Beside the panel it is under the counts, where the waves were.
    if (column && shape === 'low')
      box = { ...box, x: left, y: top + 42 + GAP, w: Math.min(BOSS.upright, column.x - GAP - left) };
    else if (h >= LOW_GLASS || isBetween || slot < least) {
      const isUpright = shape === 'upright';
      box = centred(Math.min(isUpright ? BOSS.upright : BOSS.wide, most()), BOSS.h);
      if (isUpright) box = { ...box, x: left };
    }
    bossEnd = box.y + box.h + GAP;
    // Where there is height enough the panel begins below it, as the cards do.
    if (column && box.x + box.w + GAP > column.x) column = { ...column, y: Math.max(column.y, bossEnd) };
    // Its place is free before it comes, and when it has gone.
    put(boss, box);
    // On a low glass there is no room for a second one between the keep's and time.
    if (isBetween) [middle, under] = [beside, wavesEnd];
    if (box.x === left) under = bossEnd;
  }
  for (const thing of of('note')) {
    if (thing.face.as !== 'note') continue;
    const lines = broken(thing.face.text, most() - 28, FONTS.note, widthOf);
    const wide = Math.max(...lines.map((line) => widthOf(line, FONTS.note))) + 28;
    put(thing, centred(wide, lines.length * 18 + 10), { lines });
  }

  // The lower edge: what is next.
  const dock =
    shape === 'upright' ? { x: left, w: right - left } : { x: right - COLUMN, w: Math.min(COLUMN, right - left) };
  const high = Math.max(48, finger);
  const next = of('next');
  const button = next.find(({ face }) => face.as === 'button');
  const buttonWide = (thing: Thing) => 58 + (thing.face.as === 'button' ? widthOf(thing.face.text, FONTS.button) : 0);
  const coming = next.find(({ face }) => face.as === 'coming');
  if (coming?.face.as === 'coming' && button) {
    const { foes, past = '' } = coming.face;
    const wides = foes.map(
      ({ count, leads }) => FOE / 2 + COUNT + (leads ? WIDER : 0) + widthOf(`×${count}`, FONTS.foes) + 4,
    );
    const who = 10 + wides.reduce((sum, each) => sum + each, 0);
    const told = past === '' ? 0 : widthOf(past, FONTS.about) + PAST.beside;
    // On its side it is as wide as what it tells, and for the line a little wider than its column. Not on a low glass
    // where the towers' numbers stand beside it.
    const endOf = (name: string) => 18 + widthOf(name, FONTS.wave) + ABOUT.x + ABOUT.size / 2 + 2;
    // Large letters on the smallest phone: then it is the wave's number, without its gates.
    const title =
      endOf(coming.face.title) <= dock.w ? coming.face.title : (coming.face.title.split(' · ')[0] as string);
    const beside = endOf(title);
    // On a low glass all stand in one row, or the plate would reach the camera's.
    const column = Math.min(Math.max(PLATE, who + 8, beside + 10), shape === 'low' ? PAST.most : dock.w);
    const isShared = shape === 'low' && of('meter').length > 0;
    const canWiden = told <= (isShared ? dock.w : Math.min(PAST.most, right - left));
    const wide = shape === 'upright' ? Math.min(430, dock.w) : Math.max(column, canWiden ? told : 0);
    const isRow = shape === 'upright' && Math.max(who, beside) + buttonWide(button) + 20 <= wide;
    // Many of them: the button goes below, and the wave's name beside them, or the plate would hide too much.
    const isNamed = shape === 'upright' && !isRow && beside + who <= wide;
    // Each as wide as it is where all stand in one row, otherwise one below the other.
    const pitch = Math.max(...wides);
    const isOne = who <= wide;
    const most = isOne ? foes.length : Math.max(1, Math.floor((wide - 10) / pitch));
    const more = (Math.ceil(foes.length / most) - 1) * FOE;
    const tall = isRow ? Math.max(74, high + 24) : (isNamed ? 52 : 68) + more + high + 10;
    // It is worth its place only within what is kept free anyway.
    const over = Math.max(0, tall + PAST.high - DOCK);
    const hasPast = past !== '' && over <= PAST.closer && told <= wide;
    const closer = hasPast ? over / 2 : 0;
    const x = shape === 'upright' ? (w - wide) / 2 : right - wide;
    const low = hasPast ? bottom - PAST.high : bottom;
    const y = low - tall + 2 * closer;
    const first = { x: x + (isNamed ? beside : 10) + FOE / 2, y: y + (isNamed ? 28 : 45) - closer };
    let along = 0;
    const row = {
      title,
      ...(hasPast && { past: low + 2 }),
      ...(isNamed && { name: first.y }),
      at: wides.map((each, i) => {
        const at = { x: first.x + (isOne ? along : (i % most) * pitch), y: first.y + Math.floor(i / most) * FOE };
        along += each;
        return at;
      }),
    };
    put(coming, { x, y, w: wide, h: bottom - y }, { row });
    const span = isRow ? buttonWide(button) : wide - 24;
    put(button, {
      x: x + wide - span - 12,
      y: isRow ? y + (tall - high) / 2 : low - high - 11 + closer,
      w: span,
      h: high,
    });
  } else if (button) {
    const wide = Math.max(196, buttonWide(button));
    const x = shape === 'upright' ? (w - wide) / 2 : right - wide;
    put(button, { x, y: bottom - high, w: wide, h: high });
  }

  // The edges: the camera at the right, people and the small map at the left. What is next grows below them; only where
  // it has more rows than that do they make room. On a low glass there is no room for one above the other, so the
  // camera's stand two by two.
  const free = Math.max(shape === 'low' ? 0 : under, timeEnd + GAP);
  function stack(place: Place, end: number, from: number, isRight: boolean, isPaired: boolean): void {
    const list = of(place);
    const rows = Math.max(1, Math.floor((end - from) / pitch));
    const deep = isPaired ? Math.min(rows, 2) : rows;
    // Where there is no height for two, two stand side by side.
    const columns = isPaired ? Math.ceil(list.length / deep) : isRight && rows < 2 ? 2 : 1;
    const shown = fold(list, deep * columns, pages.get(`${MORE}${place}`) ?? 0, copy.more);
    const used = Math.ceil(shown.length / columns);
    shown.forEach((thing, i) => {
      const across = isRight ? columns - 1 - (i % columns) : i % columns;
      const x = isRight ? right - inward - across * pitch : left + inward + across * pitch;
      const y = end - pitch / 2 - (used - 1 - Math.floor(i / columns)) * pitch;
      put(thing, hex(x, y, TILE));
    });
  }
  // Room for two at least, if need be from what is kept free for what is next and it does not use.
  const ahead = placed.filter(({ place }) => place === 'next').map(({ hit }) => hit);
  const nextFrom = Math.min(bottom, ...ahead.map(({ y }) => y));
  const usual = Math.min(bottom - DOCK, nextFrom);
  const cameraEnd = Math.max(usual, Math.min(free + (shape === 'low' ? 1 : 2) * pitch, nextFrom - GAP));
  if (!isBeside) stack('camera', cameraEnd, free, true, shape === 'low');
  const mapEnd = shape === 'upright' ? usual : bottom;
  const peopleFrom = shape === 'wide' ? wavesEnd : isBetween ? Math.max(wavesEnd, under) : under;
  let peopleEnd = mapEnd;
  let map: Box | undefined;
  for (const thing of of('map')) {
    const ratio = thing.ratio ?? 1;
    const tall = Math.min(120, h * 0.3, mapEnd - peopleFrom);
    // Smaller than that it tells nothing.
    if (tall < 40) continue;
    const beside = shape === 'upright' ? right : Math.min(right, ...ahead.map(({ x }) => x)) - GAP;
    const wide = Math.min(108, w * 0.3, tall * ratio, beside - left);
    map = { x: left, y: mapEnd - wide / ratio, w: wide, h: wide / ratio };
    // Before it has come its corner is kept, so that nothing moves when it does.
    put(thing, map);
    peopleEnd = map.y - GAP;
  }
  const meter = of('meter');
  if (meter[0]?.face.as === 'lent')
    peopleEnd =
      meter[0].face.stand?.(meter, {
        ...{ shape, left, finger, put, hex, mapEnd, from: peopleFrom, end: peopleEnd },
        map,
        isTold: placed.some(({ row }) => row?.past !== undefined),
        isFree: (box) => placed.every(({ hit }) => apart(hit, box)),
        fold: (rows, slots) => fold(rows, slots, pages.get(`${MORE}meter`) ?? 0, copy.more),
      }) ?? peopleEnd;
  stack('people', peopleEnd, peopleFrom, false, false);

  atBlock();
  for (const placer of placers) placer.beside?.(kit);

  // What points out of the screen, as near to that way as there is room.
  for (const thing of of('edge')) {
    if (thing.face.as !== 'sign' || !thing.at) continue;
    const [wide, tall] = [widthOf(thing.face.text, FONTS.sign) + 58, Math.max(44, finger)];
    const to = { x: thing.at.x / measure, y: thing.at.y / measure };
    // Under all that is above, unless the glass is so low that nothing is left there.
    const upper = Math.max(top, bottom - under < tall ? top : under);
    const room = { x: left, y: upper, w: right - left, h: bottom - upper };
    const from = { x: room.x + room.w / 2, y: room.y + room.h / 2 };
    const [goX, goY] = [to.x - from.x, to.y - from.y];
    const share = Math.min(
      1,
      (room.w - wide) / 2 / Math.max(1, Math.abs(goX)),
      Math.max(0, room.h - tall) / 2 / Math.max(1, Math.abs(goY)),
    );
    const wish = { x: from.x + goX * share - wide / 2, y: from.y + goY * share - tall / 2, w: wide, h: tall };
    const box = clear(
      wish,
      room,
      placed.map(({ hit }) => hit),
    );
    const turn = (Math.atan2(to.y - box.y - tall / 2, to.x - box.x - wide / 2) * 180) / Math.PI;
    // Whole steps, or it would be another picture for every breath of the camera.
    put(thing, { ...box, x: Math.round(box.x), y: Math.round(box.y) }, { turn: Math.round(turn / 5) * 5 });
  }
  return { placed, shift, side: cardSide };

  /** What belongs to the chosen cell: its buttons and its card, or the panel. */
  function atBlock(): void {
    if (!near) return;
    const { block: seen, way, side } = near;
    const block: Block = {
      x: seen.x / measure,
      top: seen.top / measure,
      low: seen.low / measure,
      half: seen.half / measure,
    };
    const upper = Math.max(
      shape === 'wide' ? top + 42 + GAP : timeEnd + GAP,
      shape === 'upright' ? wavesEnd : 0,
      bossEnd,
    );
    const frame: Frame = { left, top: upper, right, bottom };
    const [panel] = of('facts');
    if (panel) {
      const box = book(panel);
      const free = shape === 'upright' ? { ...frame, bottom: box.y - GAP } : { ...frame, right: box.x - GAP };
      shift = placeNear('updown', { above: [], below: [], cards: [] }, block, free).shift;
      return;
    }
    const [above, below, [card]] = [of('above'), of('below'), of('card')];
    // On a very low glass two lines of them and the block need every point there is, or four in a line and the card.
    const r = Math.max(shape === 'low' ? ACT * 0.86 : ACT, finger / 2 / WIDE);
    const size = () => ({ w: 2 * r * WIDE, h: 2 * r });
    const cards = card?.face.as === 'card' ? sizesOf(card.face, widthOf) : [];
    const found = placeNear(way, { above: above.map(size), below: below.map(size), cards, side }, block, frame);
    shift = found.shift;
    cardSide = found.side;
    if (Math.hypot(shift.x, shift.y) > MOST_OFF) return;
    const others = placed.length;
    const own = [...above, ...below].map((thing, i) => {
      const box = [...found.above, ...found.below][i] as Box;
      // In a ring they come nearer to each other than their boxes do.
      const lines = thing.face.as === 'act' ? broken(thing.face.name, r * 1.6, FONTS.name, widthOf) : [];
      return put(thing, box, { isHex: true, lines });
    });
    if (card?.face.as === 'card' && found.card) {
      // Without room for the sentence the numbers stay: they are what one looks for.
      const isCut = found.card.h < (cards[0]?.h ?? 0);
      const lines = isCut ? [] : broken(card.face.line, CARD.w - 2 * CARD.x, FONTS.line, widthOf);
      // With fewer words it is smaller, on the side of the block; what it could become stays free.
      const { x, y, w: wide, h: most } = found.card;
      const less =
        (isCut ? 0 : longest(card.face.lines, widthOf) - lines.length) * CARD.line +
        (card.face.hint ? 0 : CARD.hint - 4);
      const tall = most - less;
      const down = found.side === 'above' || way === 'dock' ? less : found.side === 'below' ? 0 : less / 2;
      if (!card.isGone) own.push(put(card, { x, y: y + down, w: wide, h: tall }, { lines }));
    }
    placed.forEach((thing, i) => {
      if (i < others && own.some((box) => !apart(box, thing.box))) placed[i] = { ...thing, isFaint: true };
    });
  }

  /** The panel of a tower: a sheet at the lower edge, or a column at the right. What has no room is left out. */
  function book(thing: Thing): Box {
    const isUpright = shape === 'upright';
    const sheet = Math.min(430, right - left);
    const { x, y: from, w: wide } = column ?? { x: (w - sheet) / 2, y: timeEnd + GAP, w: sheet };
    const most = isUpright ? (bottom - top) * 0.62 : bottom - from;
    const parts: Partial<Record<Part, number>> = {};
    let tall: number = FACTS.head;
    let lines: string[] = [];
    if (thing.face.as === 'facts') {
      const { line, about, strengths, rows, ahead, aheadIs, did } = thing.face;
      lines = broken(line, wide - 2 * FACTS.x, FONTS.line, widthOf);
      const high: Readonly<Record<Exclude<Part, 'note'>, number>> = {
        line: lines.length * FACTS.line + 4,
        about: about ? FACTS.about : 0,
        strengths: strengths.length * FACTS.strength,
        rows: Math.ceil(rows.length / factColumns(wide)) * FACTS.row + 8,
        did: did ? FACTS.about + Math.ceil(did.rows.length / factColumns(wide)) * FACTS.row + 2 : 0,
        aheadIs: aheadIs ? FACTS.about : 0,
        ahead: ahead.length > 0 ? FACTS.ahead : 0,
      };
      // By how much it is missed: the plain numbers are what one opened it for. What comes next, the buttons say too.
      const order: readonly (readonly (keyof typeof high)[])[] = [
        ['rows'],
        ['about', 'strengths'],
        ['line'],
        ['did'],
        ['aheadIs', 'ahead'],
      ];
      const kept = new Set<Part>();
      let sum = tall + GAP;
      for (const group of order) {
        const more = group.reduce((all, part) => all + high[part], 0);
        if (more === 0 || sum + more > most) continue;
        sum += more;
        for (const part of group) kept.add(part);
      }
      for (const part of Object.keys(high) as (keyof typeof high)[]) {
        if (!kept.has(part)) continue;
        parts[part] = tall;
        tall += high[part];
      }
      tall += GAP;
    }
    const own = thing.face.as === 'lent' ? thing.face.lay : undefined;
    const box =
      own?.(kit, thing, { x, y: isUpright ? bottom - most : from, w: wide, h: most }, 6 + inward / WIDE + inward) ??
      put(thing, { x, y: isUpright ? bottom - tall : from, w: wide, h: tall }, { lines, parts });
    const { y } = box;
    for (const close of of('close')) put(close, hex(x + wide - inward - 8, y + 6 + inward / WIDE, TILE * 0.9));
    return box;
  }

  /** The pause: a honeycomb around what one wants most. */
  function comb(): void {
    const [spaceW, spaceH] = [right - left, bottom - top];
    const head = shape === 'upright' ? 84 : 52;
    const r = Math.min(56, spaceW / 5.8, (spaceH - head) / 5.4);
    const [x, y] = [(left + right) / 2, top + head + (spaceH - head) / 2];
    for (const thing of of('head')) {
      const lines =
        thing.face.as === 'words' ? broken(thing.face.line, Math.min(430, spaceW), FONTS.line, widthOf) : [];
      const tall = 32 + lines.length * 18;
      put(thing, { x: left, y: Math.max(top, y - r * 2.65 - tall - GAP), w: spaceW, h: tall }, { lines });
    }
    const [across, down] = [r * 1.83, r * 1.6];
    const corners = [
      [-across / 2, -down],
      [across / 2, -down],
      [across / 2, down],
      [-across / 2, down],
      [across, 0],
      [-across, 0],
    ] as const;
    /** A name of two words stands in two lines, where the tile is narrow. */
    const named = ({ face }: Thing) => ({
      isHex: true,
      lines: face.as === 'tile' && face.name ? broken(face.name, r * 1.5, FONTS.name, widthOf) : [],
    });
    for (const thing of of('middle')) put(thing, hex(x, y, r), named(thing));
    of('around').forEach((thing, i) => {
      const [byX, byY] = corners[i] ?? [0, 0];
      put(thing, hex(x + byX, y + byY, r * 0.97), named(thing));
    });
  }
}
