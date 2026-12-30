// Where each thing of the HUD stands: a list in, the same list with a box for each out. Pure: it is told how large the
// glass is and how wide words are, so a test asks it about every screen in every state (test/hud.test.ts).
//
// Lengths are in the HUD's own points. One of them is `measure` points of the page: on a phone set to show much on its
// glass everything grows, so that a thumb finds the same button (Q-067). The camera takes the same measure for its cells.
import type { ValueOf } from '../settings/list.ts';
import type { Copy } from '../ui/copy.ts';
import type { Place, Thing } from './what.ts';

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
   * Those who come: the middle of the first, how far to the next, how many
   * fit beside each other, and whether the wave's name is in their row.
   */
  readonly row?: {
    readonly x: number;
    readonly y: number;
    readonly pitch: number;
    readonly most: number;
    readonly isBeside: boolean;
  };
  /** The name of a row, broken into lines. */
  readonly title?: readonly string[];
  /** Words broken into lines. */
  readonly lines?: readonly string[];
}

/** A round typeface at 600 and 800; the numbers and what is pressed are bold. */
export interface Font {
  readonly size: number;
  readonly isBold?: boolean;
}
export type WidthOf = (text: string, font: Font) => number;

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
} as const satisfies Readonly<Record<string, Font>>;

const EDGE = 8;
const GAP = 6;
/** A tile of the map as a button: from its middle to a corner. Its width is nine tenths of its height. */
const TILE = 25.5;
const WIDE = 0.9;
/** The least a finger needs, in the page's points. */
export const FINGER = 44;
/** What the lower edge keeps free for what is next, whatever it is now: so the camera's buttons never move. */
const DOCK = 136;
/** On its side what is next stands at the right, so wide. */
const COLUMN = 300;
const PLATE = 214;
export const BEAD = 18;
/** How wide one kind of the next wave is, with its number. */
export const FOE = 44;
/** The count begins a little over the picture. */
export const COUNT = 16;
/** A row of the settings: beside its words, around its value, and how high a line of its name and of what it does is. */
export const ROW_PAD = { x: 14, value: 34, name: 20, line: 15 } as const;

type Shape = 'upright' | 'wide' | 'low';
const shapeOf = (w: number, h: number): Shape => (w <= h * 1.15 ? 'upright' : h < 480 ? 'low' : 'wide');

const TIMES: Readonly<Record<ValueOf<'size'>, number>> = { small: 0.85, auto: 1, large: 1.2 };

/** By the shorter side of a phone, a little larger on a tablet, by the height on a computer. */
export function measureOf(width: number, height: number, isTouch: boolean, size: ValueOf<'size'>): number {
  const short = Math.min(width, height);
  const between = (least: number, value: number, most: number) => Math.min(most, Math.max(least, value));
  const own = !isTouch ? between(1, short / 760, 1.25) : short >= 720 ? 1.25 : between(1, short / 400, 1.6);
  return Math.round(own * TIMES[size] * 100) / 100;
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
export function fold(list: readonly Thing[], slots: number, page: number, says: string): Thing[] {
  if (list.length <= slots) return [...list];
  const [first] = list;
  if (!first || slots < 1) return [];
  const each = Math.max(1, slots - 1);
  const from = (page % Math.ceil(list.length / each)) * each;
  const more: Thing = {
    id: `${MORE}${first.place}`,
    place: first.place,
    face: { as: 'tile', tone: 'tile', icon: 'more' },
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

export interface StandOf {
  readonly glass: Glass;
  readonly widthOf: WidthOf;
  readonly copy: Pick<Copy, 'more'>;
  /** How often the tile that shows more was pressed, by its id. */
  readonly pages: ReadonlyMap<string, number>;
}

export function stand(things: readonly Thing[], { glass, widthOf, copy, pages }: StandOf): Placed[] {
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

  /** Puts a thing there. A box smaller than a finger takes touches beyond what one sees. */
  function put(thing: Thing, box: Box, more: Partial<Placed> = {}): Box {
    const [wide, high] = thing.press ? [Math.max(box.w, finger), Math.max(box.h, finger)] : [box.w, box.h];
    const hit = { x: box.x - (wide - box.w) / 2, y: box.y - (high - box.h) / 2, w: wide, h: high };
    placed.push({ ...thing, box, hit, ...more });
    return box;
  }
  const hex = (x: number, y: number, r: number): Box => ({ x: x - r * WIDE, y: y - r, w: 2 * r * WIDE, h: 2 * r });
  /** The middle of a tile that ends at an edge, also when a finger needs more than one sees. */
  const inward = Math.max(TILE * WIDE, finger / 2);

  if (of('ground').length > 0) {
    for (const thing of of('ground')) put(thing, { x: 0, y: 0, w, h });
    if (of('sheet').length > 0) sheet();
    else comb();
    return placed;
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
      if (!thing.isGone) put(thing, hex(timeFrom - pitch + inward - i * pitch, top + TILE, TILE));
    });
    timeFrom -= shown.length * pitch;
  }

  // What tells of the game stands in the middle: below the keep's and time, or between them on a low glass. Where that is
  // too narrow, it stands at the left under the waves.
  const wavesEnd = top + 42 + GAP + 26 + GAP;
  const between = { from: Math.max(keep, left + 200), to: timeFrom };
  const isBetween = shape === 'low' && between.to - between.from > 212;
  const middle = isBetween ? between : { from: left, to: shape === 'low' ? right - COLUMN - GAP : right };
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
  const most = Math.min(430, middle.to - middle.from - (isBetween ? 2 * GAP : 0));
  for (const thing of of('boss')) put(thing, centred(shape === 'upright' ? most : Math.min(380, most), 34));
  for (const thing of of('note')) {
    if (thing.face.as !== 'note') continue;
    const lines = broken(thing.face.text, most - 28, FONTS.note, widthOf);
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
    const { foes, title } = coming.face;
    const pitch = Math.max(...foes.map(({ count }) => widthOf(`×${count}`, FONTS.foes))) + FOE / 2 + COUNT + 4;
    const who = 10 + foes.length * pitch;
    const wide = shape === 'upright' ? Math.min(430, dock.w) : Math.min(Math.max(PLATE, who + 8), dock.w);
    const isRow = shape === 'upright' && who + buttonWide(button) + 20 <= wide;
    // Many of them: the button goes below, and the wave's name beside them, or the plate would hide too much.
    const beside = 26 + widthOf(title, FONTS.wave);
    const isNamed = shape === 'upright' && !isRow && beside + who <= wide;
    const most = Math.max(1, Math.floor((wide - 10) / pitch));
    const more = (Math.ceil(foes.length / most) - 1) * FOE;
    const tall = isRow ? Math.max(74, high + 24) : (isNamed ? 52 : 68) + more + high + 10;
    const x = shape === 'upright' ? (w - wide) / 2 : right - wide;
    const y = bottom - tall;
    const row = {
      x: x + (isNamed ? beside : 10) + FOE / 2,
      y: y + (isNamed ? 28 : 45),
      pitch,
      most,
      isBeside: isNamed,
    };
    put(coming, { x, y, w: wide, h: tall }, { row });
    const span = isRow ? buttonWide(button) : wide - 24;
    put(button, { x: x + wide - span - 12, y: isRow ? y + (tall - high) / 2 : bottom - high - 11, w: span, h: high });
  } else if (button) {
    const wide = Math.max(196, buttonWide(button));
    const x = shape === 'upright' ? (w - wide) / 2 : right - wide;
    put(button, { x, y: bottom - high, w: wide, h: high });
  }
  for (const thing of next) {
    if (thing.face.as !== 'page') continue;
    const wide = Math.min(430, dock.w);
    const x = shape === 'upright' ? (w - wide) / 2 : dock.x;
    put(thing, { x, y: bottom - (thing.height ?? 0), w: wide, h: thing.height ?? 0 });
  }

  // The edges: the camera at the right, people and the small map at the left. What is next grows below them, never into
  // them. On a low glass there is no room for one above the other, so the camera's stand two by two.
  const free = Math.max(shape === 'low' ? 0 : under, timeEnd + GAP);
  function stack(place: Place, end: number, from: number, isRight: boolean, isPaired: boolean): void {
    const list = of(place);
    const rows = Math.max(1, Math.floor((end - from) / pitch));
    const deep = isPaired ? Math.min(rows, 2) : rows;
    const columns = isPaired ? Math.ceil(list.length / deep) : 1;
    const shown = fold(list, deep * columns, pages.get(`${MORE}${place}`) ?? 0, copy.more);
    const used = Math.ceil(shown.length / columns);
    shown.forEach((thing, i) => {
      const across = isRight ? columns - 1 - (i % columns) : i % columns;
      const x = isRight ? right - inward - across * pitch : left + inward + across * pitch;
      const y = end - pitch / 2 - (used - 1 - Math.floor(i / columns)) * pitch;
      if (!thing.isGone) put(thing, hex(x, y, TILE));
    });
  }
  // Room for two at least, if need be from what is kept free for what is next and it does not use.
  const nextFrom = Math.min(bottom, ...placed.filter(({ place }) => place === 'next').map(({ hit }) => hit.y)) - GAP;
  const cameraEnd = Math.max(bottom - DOCK, Math.min(free + (shape === 'low' ? 1 : 2) * pitch, nextFrom));
  if (!isBeside) stack('camera', cameraEnd, free, true, shape === 'low');
  const mapEnd = shape === 'upright' ? bottom - DOCK : bottom;
  const peopleFrom = isBetween || shape === 'wide' ? wavesEnd : under;
  let peopleEnd = mapEnd;
  for (const thing of of('map')) {
    const ratio = thing.ratio ?? 1;
    const tall = Math.min(120, h * 0.3, mapEnd - peopleFrom);
    // Smaller than that it tells nothing.
    if (tall < 40) continue;
    const wide = Math.min(108, w * 0.3, tall * ratio);
    peopleEnd = put(thing, { x: left, y: mapEnd - wide / ratio, w: wide, h: wide / ratio }).y - GAP;
  }
  stack('people', peopleEnd, peopleFrom, false, false);

  // What points out of the screen, as near to that way as there is room.
  for (const thing of of('edge')) {
    if (thing.face.as !== 'sign' || !thing.at) continue;
    const [wide, tall] = [widthOf(thing.face.text, FONTS.sign) + 58, Math.max(44, finger)];
    const to = { x: thing.at.x / measure, y: thing.at.y / measure };
    const room = { x: left, y: under, w: right - left, h: bottom - under };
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
  return placed;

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

  /** The settings: rows under a title, side by side where the glass is low. */
  function sheet(): void {
    const rows = of('row');
    const columns = shape === 'upright' ? 1 : 2;
    const each = Math.ceil(rows.length / columns);
    const wide = Math.min(columns * 380, right - left);
    const head = 58;
    const tall = Math.min(66, (bottom - top - head - GAP) / each);
    const all = head + each * tall + GAP;
    const [x, y] = [(left + right - wide) / 2, Math.max(top, (top + bottom - all) / 2)];
    for (const thing of of('sheet')) put(thing, { x, y, w: wide, h: all });
    for (const thing of of('corner')) put(thing, hex(x + 32, y + 32, TILE * 0.94));
    const cell = (wide - 2 * GAP) / columns;
    rows.forEach((thing, i) => {
      if (thing.face.as !== 'row') return;
      const at = { x: x + GAP + Math.floor(i / each) * cell, y: y + head + (i % each) * tall, w: cell, h: tall };
      const value = widthOf(thing.face.value, FONTS.value) + ROW_PAD.value;
      const most = cell - value - 3 * ROW_PAD.x;
      const title = broken(thing.face.name, most, FONTS.row, widthOf);
      const lines = broken(thing.face.line, most, FONTS.about, widthOf);
      // Where not all of it has room, the name is what counts.
      const isAll = title.length * ROW_PAD.name + lines.length * ROW_PAD.line + 4 <= tall;
      put(thing, at, { title, lines: isAll ? lines : [] });
    });
  }
}
