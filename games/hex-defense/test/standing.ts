// What must be true of everything the HUD puts on a glass, whoever asks: hud.test.ts for its lists, near.test.ts for what
// stands at a chosen cell.

import { GRADE, HARBOUR, KNOWN, SCOUT } from '../client/hud/journey-where.ts';
import { ROW_PAD } from '../client/hud/settings-where.ts';
import type { Foes } from '../client/hud/what.ts';
import {
  ABOUT,
  type Box,
  CARD,
  COUNT,
  FACTS,
  FINGER,
  FOE,
  FONTS,
  type Font,
  factColumns,
  type Glass,
  type Placed,
  WIDER,
  type WidthOf,
} from '../client/hud/where.ts';

export const none = { top: 0, right: 0, bottom: 0, left: 0 };
export const notch = { top: 47, right: 0, bottom: 34, left: 0 };
const side = { top: 0, right: 47, bottom: 21, left: 47 };

/** Glasses that people have: phones, small and set to show much, held both ways; a tablet; computers. */
export const GLASSES = [
  [320, 568, true, none],
  [320, 568, true, notch],
  [360, 640, true, none],
  [360, 740, true, none],
  [412, 763, true, none],
  [412, 763, true, notch],
  [640, 1186, true, none],
  [390, 844, true, notch],
  [484, 1070, true, none],
  [568, 320, true, none],
  [667, 300, true, side],
  [740, 285, true, none],
  [740, 360, true, none],
  [844, 390, true, side],
  [500, 500, false, none],
  [700, 700, false, none],
  [768, 1024, true, none],
  [820, 1180, true, none],
  [1180, 820, true, none],
  [1024, 600, false, none],
  [1280, 760, false, none],
  [1366, 700, false, none],
  [1920, 1000, false, none],
] as const;

/** A little wider than the typeface is, so what fits here fits there. */
export const widthOf: WidthOf = (text, { size, isBold }) => text.length * size * (isBold ? 0.62 : 0.56);

export const apart = (a: Box, b: Box) =>
  a.x + a.w <= b.x + 0.01 || b.x + b.w <= a.x + 0.01 || a.y + a.h <= b.y + 0.01 || b.y + b.h <= a.y + 0.01;
export const inside = (a: Box, b: Box) =>
  a.x >= b.x - 0.01 && a.y >= b.y - 0.01 && a.x + a.w <= b.x + b.w + 0.01 && a.y + a.h <= b.y + b.h + 0.01;
/** Things that lie on another on purpose. */
const isGround = ({ id, place, face }: Placed) =>
  place === 'ground' ||
  place === 'sheet' ||
  place === 'head' ||
  face.as === 'coming' ||
  face.as === 'scout' ||
  // A panel of a choice, with its tiles.
  (place === 'facts' && face.as === 'lent') ||
  id === 'meter-sheet';

/** What is wrong with where the things of the HUD stand. */
export function faults(placed: readonly Placed[], glass: Glass): string[] {
  const { width, height, insets, measure } = glass;
  const safe = {
    x: insets.left / measure,
    y: insets.top / measure,
    w: (width - insets.left - insets.right) / measure,
    h: (height - insets.top - insets.bottom) / measure,
  };
  const found: string[] = [];
  const things = placed.filter(({ place }) => place !== 'ground');
  for (const { id, box, hit, press } of things) {
    if (!inside(box, safe)) found.push(`${id} is off the glass`);
    if (press && Math.min(hit.w, hit.h) * measure < FINGER - 0.01) found.push(`${id} is too small for a finger`);
  }
  const tops = things.filter((thing) => !isGround(thing));
  tops.forEach((a, i) => {
    for (const b of tops.slice(i + 1)) {
      if (a.isHex && b.isHex) continue;
      if (!apart(a.press ? a.hit : a.box, b.press ? b.hit : b.box)) found.push(`${a.id} lies on ${b.id}`);
    }
  });
  // Who comes next is a ground for its button alone.
  const coming = things.find(({ face }) => face.as === 'coming');
  for (const { id, place, box } of coming ? tops : [])
    if (place !== 'next' && coming && !apart(box, coming.box)) found.push(`${id} lies on who comes next`);
  // A row's words end before its value, and before the next row.
  for (const { id, face, title = [], lines = [], box } of things) {
    if (face.as !== 'row') continue;
    const value = widthOf(face.value, FONTS.value) + ROW_PAD.value;
    const name = Math.max(...title.map((line) => widthOf(line, FONTS.row)));
    if (name + value + 2 * ROW_PAD.x > box.w) found.push(`${id}: its name runs under its value`);
    if (title.length * ROW_PAD.name + lines.length * ROW_PAD.line > box.h) found.push(`${id}: more words than room`);
  }
  // What stands on a button, a card and a panel ends within it, and beside what else is on the line.
  const runs = (id: string, parts: readonly (readonly [string, Font])[], room: number) => {
    const wide = parts.reduce((sum, [text, font]) => sum + widthOf(text, font), 0) + 6 * (parts.length - 1);
    if (wide > room) found.push(`${id}: "${parts.map(([text]) => text).join(' ')}" is too long`);
  };
  for (const { id, face, lines = [], title = [], about = [], cells = [], split, box, parts = {} } of things) {
    if (face.as === 'button') {
      const isLarge = face.line !== undefined;
      // The picture before the words, and the round ends.
      const room = box.w - (isLarge ? 38 : 33) - 20;
      runs(id, [[face.text, isLarge ? FONTS.go : FONTS.button]], room);
      for (const line of isLarge ? lines : []) runs(id, [[line, FONTS.about]], room);
    }
    if (face.as === 'tip' || face.as === 'note') for (const line of lines) runs(id, [[line, FONTS.note]], box.w - 16);
    if (face.as === 'ending' || face.as === 'harbour') {
      // Beside the name of the chosen island stand the two that lead to its neighbours.
      const sides = face.as === 'harbour' && things.some((one) => one.id === 'before') ? 4 * 23 : 0;
      const room = (split ?? box.w) - 24 - sides;
      for (const line of title) runs(id, [[line, FONTS.title]], room);
      for (const line of lines) runs(id, [[line, FONTS.line]], room);
      for (const line of about) runs(id, [[line, FONTS.about]], split === box.w ? box.w - 24 : room);
      // Its words stand one under the other, and over what one presses.
      if (face.as === 'harbour') {
        const [from = 0, meant = 0] = [parts.line, parts.about];
        const ends = from + title.length * HARBOUR.name + lines.length * HARBOUR.line;
        if (from < 0 || (about.length > 0 && ends > meant + 0.01)) found.push(`${id}: its words lie on each other`);
        const under = things.find((one) => one.id === 'sail')?.box.y ?? 0;
        const end = box.y + (about.length > 0 ? meant + about.length * GRADE.line : ends);
        if (end > (split === box.w ? under : box.y + box.h) + 0.01) found.push(`${id}: more words than room`);
      }
    }
    if (face.as === 'grade') runs(id, [[face.text, FONTS.first]], box.w - 12);
    if (face.as === 'shut') {
      for (const line of lines) runs(id, [[line, FONTS.line]], box.w);
      if (lines.length * HARBOUR.line > box.h) found.push(`${id}: more words than room`);
    }
    if (face.as === 'lamp') for (const line of lines) runs(id, [[line, FONTS.about]], box.w);
    // Those told of one by one: name and count, then their lines, within their column and above the next.
    const told = face.as === 'known' ? [face.who] : face.as === 'scout' ? face.foes : [];
    told.forEach(({ name, count }, i) => {
      const cell = cells[i];
      if (!cell) {
        found.push(`${id}: ${name} has no place`);
        return;
      }
      const next = cells.find(({ x, y }) => y === cell.y && x > cell.x)?.x ?? box.x + box.w;
      const room = next - cell.x - KNOWN.picture - 8;
      runs(
        id,
        [
          [name, FONTS.first],
          [`×${count}`, FONTS.foes],
        ],
        room,
      );
      for (const line of [...cell.good, ...cell.stops]) runs(id, [[line, FONTS.about]], room);
      const end = cell.y + KNOWN.name + (cell.good.length + cell.stops.length) * KNOWN.line + 2 * KNOWN.y;
      const below = Math.min(
        box.y + box.h,
        ...cells.filter(({ x, y }) => x === cell.x && y > cell.y).map(({ y }) => y),
      );
      if (end > below + 0.01) found.push(`${id}: ${name} has more words than room`);
    });
    // Under them the line about the wave before.
    if (face.as === 'scout') {
      const close = things.find((thing) => thing.id === 'seen')?.hit;
      const under = split === undefined ? lines : [];
      for (const line of lines)
        runs(id, [[line, FONTS.about]], split === undefined ? box.w - 2 * KNOWN.x : (close?.x ?? 0) - box.x - split);
      if (split !== undefined && KNOWN.x + 6 + widthOf(face.title, FONTS.card) > split)
        found.push(`${id}: the line about the last wave lies on the name`);
      const ends = cells.map(({ y, good, stops }) => y + KNOWN.name + (good.length + stops.length) * KNOWN.line);
      if (Math.max(...ends) > box.y + box.h - under.length * KNOWN.line - (under.length > 0 ? SCOUT.past : 0))
        found.push(`${id}: the line about the last wave runs into those who come`);
    }
    if (face.as === 'act') for (const line of lines) runs(id, [[line, FONTS.name]], box.w);
    if (face.as === 'card') {
      const room = box.w - 2 * CARD.x;
      for (const line of lines) runs(id, [[line, FONTS.line]], room);
      runs(id, [[face.hint, FONTS.hint]], room);
      if (face.about) runs(id, [[face.about, FONTS.about]], room);
      for (const row of face.numbers ?? [])
        runs(
          id,
          [
            [row[0], FONTS.about],
            [row[1], FONTS.value],
          ],
          room,
        );
      const high =
        lines.length * CARD.line +
        (face.strengths ? CARD.about + CARD.strengths : 0) +
        (face.numbers ? CARD.numbers : 0);
      if (2 * CARD.y + CARD.head + high + (face.hint ? CARD.hint : 4) > box.h + 0.01)
        found.push(`${id}: more than room`);
    }
    if (face.as === 'facts') {
      const room = box.w - 2 * FACTS.x;
      runs(id, [[face.title, FONTS.card]], room - 40);
      runs(id, [[face.about, FONTS.about]], room);
      if (parts.did !== undefined && face.did) runs(id, [[face.did.about, FONTS.about]], room);
      if (parts.rows !== undefined)
        for (const row of [...face.rows, ...(face.did?.rows ?? [])])
          runs(
            id,
            [
              [row[0], FONTS.about],
              [row[1], FONTS.value],
            ],
            (room + 18) / factColumns(box.w) - 18,
          );
    }
  }
  // Those who come next, with their counts, end before the plate does, and before the button beside them.
  for (const { face, row, box } of things) {
    if (face.as !== 'coming' || !row) continue;
    const wide = ({ count, leads }: Foes) => FOE / 2 + COUNT + (leads ? WIDER : 0) + widthOf(`×${count}`, FONTS.foes);
    const each = face.foes.map((foes, i) => {
      const { x, y } = row.at[i] as Pick<Box, 'x' | 'y'>;
      return { x: x - FOE / 2, y: y - FOE / 2, w: wide(foes), h: FOE };
    });
    if (each.some((a, i) => each.slice(i + 1).some((b) => !apart(a, b))))
      found.push('those who come lie on each other');
    const [x, y] = [Math.min(...each.map((one) => one.x)), Math.min(...each.map((one) => one.y))];
    const [end, low] = [Math.max(...each.map((one) => one.x + one.w)), Math.max(...each.map((one) => one.y + one.h))];
    const who = { x, y, w: end - x, h: low - y };
    const button = things.find((thing) => thing.face.as === 'button');
    if (!inside(who, box)) found.push('those who come do not fit their plate');
    if (button && !apart(who, button.box)) found.push('those who come are under the button');
    const named = 18 + widthOf(row.title, FONTS.wave) + ABOUT.x + ABOUT.size / 2;
    if (row.name !== undefined && box.x + named > who.x) found.push('those who come lie on the name of their wave');
    const name = { x: box.x + 18, y: (row.name ?? box.y + 17) - 9, w: named - 18, h: 18 };
    if (!inside(name, box)) found.push('the name of the wave leaves the plate');
    if (button && !apart(name, button.box)) found.push('the name of the wave is under the button');
    if (row.past === undefined) continue;
    const line = { x: box.x + 18, y: row.past - 8, w: widthOf(face.past ?? '', FONTS.about), h: 16 };
    if (!inside(line, box)) found.push('the line of the last wave leaves the plate');
    if (!apart(line, who) || (button && !apart(line, button.box))) found.push('it runs into those who come');
  }
  return found;
}
