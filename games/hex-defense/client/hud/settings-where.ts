// Where the settings stand: rows under a title, side by side where the glass is low. Pure, like where.ts, and asked by the
// same test about every glass. In the late file, as the list itself (screens.ts).
import type { Face } from './what.ts';
import { broken, FONTS, fold, GAP, type Kit, MORE, type Placer, TILE } from './where.ts';

/** A row: beside its words, around its value, how high a line of its name and of what it does is, and how low it may be. */
export const ROW_PAD = { x: 14, value: 34, name: 20, line: 15, least: 44 } as const;

function sheet({ w, h, shape, left, right, top, bottom, finger, pages, more, widthOf, of, put, hex }: Kit): void {
  for (const thing of of('ground')) put(thing, { x: 0, y: 0, w, h });
  const head = 58;
  const columns = shape === 'upright' ? 1 : 2;
  const list = of('row');
  const slots = columns * Math.max(1, Math.floor((bottom - top - head - GAP) / Math.max(ROW_PAD.least, finger)));
  const sheets = Math.ceil(list.length / Math.max(1, slots - 1));
  const page = pages.get(`${MORE}row`) ?? 0;
  // On a low glass the last ones stand behind a row that turns to them.
  const turns: Face = { as: 'row', name: more, line: '', value: `${(page % sheets) + 1} / ${sheets}` };
  const rows = fold(list, slots, page, more, turns);
  const each = Math.ceil(rows.length / columns);
  const wide = Math.min(columns * 380, right - left);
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

export const PLACE_SETTINGS: Placer = {
  whole(kit) {
    if (kit.of('sheet').length === 0) return false;
    sheet(kit);
    return true;
  },
};
