// What must be true of everything the HUD puts on a glass, whoever asks: hud.test.ts for its lists, near.test.ts for what
// stands at a chosen cell.
import {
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
  ROW_PAD,
  type WidthOf,
} from '../client/hud/where.ts';

/** A little wider than the typeface is, so what fits here fits there. */
export const widthOf: WidthOf = (text, { size, isBold }) => text.length * size * (isBold ? 0.62 : 0.56);

export const apart = (a: Box, b: Box) =>
  a.x + a.w <= b.x + 0.01 || b.x + b.w <= a.x + 0.01 || a.y + a.h <= b.y + 0.01 || b.y + b.h <= a.y + 0.01;
export const inside = (a: Box, b: Box) =>
  a.x >= b.x - 0.01 && a.y >= b.y - 0.01 && a.x + a.w <= b.x + b.w + 0.01 && a.y + a.h <= b.y + b.h + 0.01;
/** Things that lie on another on purpose. */
const isGround = ({ id, place, face }: Placed) =>
  place === 'ground' || place === 'sheet' || place === 'head' || face.as === 'coming' || id === 'meter-sheet';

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
  for (const { id, face, lines = [], box, parts = {} } of things) {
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
    const { x, y, pitch, most } = row;
    const across = Math.min(face.foes.length, most) - 1;
    const end =
      x + across * pitch + COUNT + Math.max(...face.foes.map(({ count }) => widthOf(`×${count}`, FONTS.foes)));
    const rows = Math.ceil(face.foes.length / most);
    const who = { x: x - FOE / 2, y: y - FOE / 2, w: end - x + FOE / 2, h: FOE * rows };
    const button = things.find((thing) => thing.face.as === 'button');
    if (!inside(who, box)) found.push('those who come do not fit their plate');
    if (button && !apart(who, button.box)) found.push('those who come are under the button');
    if (row.past === undefined) continue;
    const line = { x: box.x + 18, y: row.past - 8, w: widthOf(face.past ?? '', FONTS.about), h: 16 };
    if (!inside(line, box)) found.push('the line of the last wave leaves the plate');
    if (!apart(line, who) || (button && !apart(line, button.box))) found.push('it runs into those who come');
  }
  return found;
}
