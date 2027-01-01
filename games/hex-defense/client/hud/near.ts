// Where the buttons and the card of a chosen cell stand. Pure numbers in, boxes out: it knows no page and no camera, so
// the test asks it about every cell of every level (test/near.test.ts). The four ways of Q-049 are one word here. It also
// says how far the land must glide for all of it to fit; who asks moves the camera and asks again.
import type { Block } from '../scene/place.ts';
import type { ValueOf } from '../settings/list.ts';
import type { Box } from './where.ts';

export type Way = ValueOf<'where'>;
export type Side = 'above' | 'below' | 'left' | 'right';
export interface Size {
  readonly w: number;
  readonly h: number;
}
/** The part of the glass where they may stand. */
export interface Frame {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}
export interface Parts {
  /** What builds or raises, and the rest. */
  readonly above: readonly Size[];
  readonly below: readonly Size[];
  /**
   * The card, as large as it can become here, and then with less on it for a glass without room for that. Its room is
   * kept from the first touch on, whether it is seen yet or not, so nothing moves between the first and the second.
   */
  readonly cards: readonly Size[];
  /** Where the card stands already. */
  readonly side?: Side | undefined;
}
export interface Near {
  readonly above: readonly Box[];
  readonly below: readonly Box[];
  readonly card?: Box | undefined;
  readonly side?: Side | undefined;
  /** How far the block should be from where it is, for all of it to fit. */
  readonly shift: { readonly x: number; readonly y: number };
}

const GAP = 6;
/** Between the block, the buttons and the card. */
const AWAY = 8;
/** Less room than this in height, and the card stands beside the block. */
const LOW = 420;
/** The card goes where it is less at home only if that spares the land so much. */
const WORTH_IT = 24;
/** A card beside the block is no nearer to its middle, or it hides most of the road that the tower reaches. */
const CLEAR = 104;
/** In a line under the block, before it needs a second one. */
const MOST_IN_LINE = 4;

const clamp = (value: number, least: number, most: number) => Math.min(Math.max(value, least), Math.max(least, most));
const tallest = (list: readonly Size[]) => Math.max(0, ...list.map(({ h }) => h));
const widthOf = (list: readonly Size[], gap = GAP) => list.reduce((sum, { w }) => sum + w, 0) + gap * (list.length - 1);

type Boxes = (block: Block) => Box[];

/**
 * Side by side about x. At the edge of the glass a line slides along it, so that only its height ever moves the land. On
 * a very narrow glass they move together: the corners of hexagons leave room enough between them.
 */
function line(list: readonly Size[], x: number, y: number, frame: Frame, most = GAP): Box[] {
  const spare = frame.right - frame.left - widthOf(list, 0);
  const gap = clamp(spare / Math.max(1, list.length - 1), 0, most);
  const wide = widthOf(list, gap);
  let at = clamp(x - wide / 2, frame.left, frame.right - wide);
  return list.map(({ w, h }) => {
    const box = { x: at, y, w, h };
    at += w + gap;
    return box;
  });
}

/** Several lines, one under the other. */
function lines(lists: readonly (readonly Size[])[], x: number, top: number, frame: Frame, gap = GAP): Box[] {
  let y = top;
  return lists.flatMap((list) => {
    const placed = line(list, x, y, frame, gap);
    y += tallest(list) + GAP;
    return placed;
  });
}

/** Directions in degrees, clockwise from the right: those above the block, or their mirror below it. */
const RING: readonly (readonly number[])[] = [[], [-90], [-125, -55], [-150, -90, -30]];
function ring(list: readonly Size[], block: Block, isAbove: boolean): Box[] {
  const large = Math.max(...list.map(({ w, h }) => Math.max(w, h)));
  const far = Math.max(block.half, (block.low - block.top) / 2) + large / 2 + 4;
  return list.map(({ w, h }, i) => {
    const turn = (((RING[list.length] ?? [])[i] ?? -90) * (isAbove ? 1 : -1) * Math.PI) / 180;
    const [x, y] = [block.x + Math.cos(turn) * far, (block.top + block.low) / 2 + Math.sin(turn) * far];
    return { x: x - w / 2, y: y - h / 2, w, h };
  });
}

/** How far a stretch must move to lie within another. What is longer begins where that begins. */
function push(from: number, to: number, least: number, most: number): number {
  if (to - from > most - least || from < least) return least - from;
  return to > most ? most - to : 0;
}

/** All around a set of boxes and the block. */
function around(block: Block, boxes: readonly Box[]): Frame {
  return {
    left: Math.min(block.x - block.half, ...boxes.map(({ x }) => x)),
    top: Math.min(block.top, ...boxes.map(({ y }) => y)),
    right: Math.max(block.x + block.half, ...boxes.map(({ x, w }) => x + w)),
    bottom: Math.max(block.low, ...boxes.map(({ y, h }) => y + h)),
  };
}
const into = (all: Frame, frame: Frame) => ({
  x: push(all.left, all.right, frame.left, frame.right),
  y: push(all.top, all.bottom, frame.top, frame.bottom),
});

/**
 * At the lower edge, far from the block: the card over the buttons, or beside them where that is too high. It is on no side
 * of the block, so if that grows out of the room that is left, the card may go to any.
 */
function docked({ above, below, cards }: Parts, block: Block, frame: Frame): Near | undefined {
  const all = [...above, ...below];
  const room = frame.right - frame.left;
  const isWide = room > (frame.bottom - frame.top) * 1.3;
  const rows = widthOf(all, 0) > room ? [above, below] : [all];
  const high = rows.reduce((sum, row) => sum + tallest(row) + GAP, -GAP);
  const tries = (cards.length > 0 ? cards : [undefined]).flatMap((card) => {
    const wide = Math.max(...rows.map((row) => widthOf(row)), card?.w ?? 0);
    const middle = isWide ? frame.right - wide / 2 : (frame.left + frame.right) / 2;
    const boxes = lines(rows, middle, frame.bottom - high, frame);
    const places = card
      ? [
          { x: middle - card.w / 2, y: frame.bottom - high - AWAY - card.h, ...card },
          { x: (boxes[0]?.x ?? frame.right) - AWAY - card.w, y: frame.bottom - card.h, ...card },
        ]
      : [undefined];
    return places.map((own) => {
      const edge = { x: middle, top: frame.bottom, low: frame.bottom, half: 0 };
      const taken = around(edge, own ? [...boxes, own] : boxes);
      const free = isWide ? { ...frame, right: taken.left - AWAY } : { ...frame, bottom: taken.top - AWAY };
      const isFree = free.right - free.left >= 2 * block.half && free.bottom - free.top >= block.low - block.top;
      return { boxes, own, free, fits: isFree && taken.top >= frame.top && taken.left >= frame.left };
    });
  });
  const best = tries.find(({ fits }) => fits);
  if (!best) return undefined;
  return {
    above: best.boxes.slice(0, above.length),
    below: best.boxes.slice(above.length),
    card: best.own,
    shift: into(around(block, []), best.free),
  };
}

/** The buttons in lines over and under the block. */
const lined =
  (above: readonly Size[], below: readonly Size[], frame: Frame, gap = GAP): Boxes =>
  (block) => {
    const under = [below.slice(0, MOST_IN_LINE), below.slice(MOST_IN_LINE)].filter((list) => list.length > 0);
    return [
      ...line(above, block.x, block.top - AWAY - tallest(above), frame, gap),
      ...lines(under, block.x, block.low + AWAY, frame, gap),
    ];
  };

/** The ways to put the buttons, the wished one first and then those that need less of the glass. */
function waysFor(way: Way, { above, below, cards }: Parts, frame: Frame): Boxes[] {
  const all = [...above, ...below];
  const around: Boxes = (block) => [...ring(above, block, true), ...ring(below, block, false)];
  // More than four in a line are too wide for some: then a ring. It is lower than two lines, for the corners of hexagons
  // go into each other.
  const isLow = frame.right - frame.left > frame.bottom - frame.top;
  const wide = widthOf(all, 0) + (isLow ? AWAY + (cards[0]?.w ?? 0) : 0);
  const isNarrow = all.length > MOST_IN_LINE && wide > frame.right - frame.left;
  const over = [lined(all, [], frame), lined(all, [], frame, 0), ...(isNarrow ? [around] : [])];
  if (way === 'below') return [lined([], all, frame), ...over];
  const apart = lined(above, below, frame);
  return way === 'ring' ? [around, apart, ...over] : [apart, ...over];
}

function cardAt(side: Side, { w, h }: Size, block: Block, boxes: readonly Box[], frame: Frame): Box {
  const all = around(block, boxes);
  const x = clamp(block.x - w / 2, frame.left, frame.right - w);
  const [least, most] = [Math.min(all.top, frame.top), Math.max(all.bottom, frame.bottom) - h];
  const y = clamp((block.top + block.low - h) / 2, least, most);
  if (side === 'above') return { x, y: all.top - AWAY - h, w, h };
  if (side === 'below') return { x, y: all.bottom + AWAY, w, h };
  const [left, right] = [Math.min(all.left, block.x - CLEAR), Math.max(all.right, block.x + CLEAR)];
  return { x: side === 'right' ? right + AWAY : left - AWAY - w, y, w, h };
}

export function placeNear(way: Way, parts: Parts, block: Block, frame: Frame): Near {
  const dock = way === 'dock' ? docked(parts, block, frame) : undefined;
  if (dock) return dock;
  const [wide, room] = [frame.right - frame.left, frame.bottom - frame.top];
  // Whether it fits must not hang on where the block is now, for the land is about to move: asked in the middle.
  const middle = { ...block, x: (frame.left + frame.right) / 2 };
  const fits = (boxes: readonly Box[]) => {
    const all = around(middle, boxes);
    return all.right - all.left <= wide && all.bottom - all.top <= room;
  };
  const near = (boxes: readonly Box[], card?: Box, side?: Side): Near => ({
    above: boxes.slice(0, parts.above.length),
    below: boxes.slice(parts.above.length),
    ...{ card, side },
    shift: into(around(block, card ? [...boxes, card] : boxes), frame),
  });
  const ways = waysFor(way, parts, frame);
  const [least] = ways.slice(-1) as [Boxes];
  if (parts.cards.length === 0) return near((ways.find((put) => fits(put(middle))) ?? least)(block));

  // Above, where no hand covers it, and at the right; on the other side if that spares the land a long way.
  const [upright, beside]: (readonly Side[])[] = [
    ['above', 'below'],
    ['right', 'left'],
  ];
  const pairs = parts.side ? [[parts.side]] : room < LOW ? [beside, upright] : [upright, beside];
  const tries = ways.flatMap((put) =>
    parts.cards.flatMap((card) => pairs.map((pair) => ({ put, card, sides: pair ?? [] }))),
  );
  for (const { put, card, sides } of tries) {
    const own = sides.filter((side) => {
      const boxes = put(middle);
      return fits([...boxes, cardAt(side, card, middle, boxes, frame)]);
    });
    const boxes = put(block);
    const [home, other] = own.map((side) => near(boxes, cardAt(side, card, block, boxes, frame), side));
    const far = ({ shift }: Near) => Math.hypot(shift.x, shift.y);
    if (home) return other && far(other) < far(home) - WORTH_IT ? other : home;
  }
  const boxes = least(block);
  const side = parts.side ?? (room < LOW ? 'right' : 'above');
  return near(boxes, cardAt(side, parts.cards.at(-1) as Size, block, boxes, frame), side);
}
