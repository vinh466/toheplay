// The title: the name of the game over the last land, one large button that goes on, and three small ones. What is on it
// and where it stands; both are pure, as in what.ts and where.ts. It is the only screen of the way in that is part of the
// first file, for it is the first picture of who comes back.
import type { Copy } from '../ui/copy.ts';
import { TITLE_WORDS } from '../ui/title-words.ts';
import type { Icon } from './icons.ts';
import type { Thing } from './what.ts';
import { broken, EDGE, FINGER, FONTS, type Glass, type Kit, type Placer, shapeOf } from './where.ts';

export interface Titled {
  /** What the large button does: go on with the game, begin a level, or play one once more. */
  readonly does: 'on' | 'play' | 'again';
  /** What that land is called; nothing for one that is only tried. */
  readonly land: string;
  /** The wave that comes or is under way. */
  readonly wave: number;
  readonly waves: number;
  /** Something the player should know first. */
  readonly note: string;
}

export function title({ does, land, wave, waves, note }: Titled, copy: Copy): Thing[] {
  const words = TITLE_WORDS[copy.locale];
  const line = does === 'on' ? words.at(land, wave, waves) : land;
  const tile = (id: string, icon: Icon, name: string): Thing => ({
    id,
    place: 'around',
    face: { as: 'tile', tone: 'tile', icon, name },
    says: name,
    press: 'on',
  });
  return [
    { id: 'title', place: 'head', face: { as: 'letters', rows: words.rows }, says: words.name },
    ...(note ? [{ id: 'note', place: 'note', face: { as: 'note', text: note } } as const] : []),
    {
      id: 'go',
      place: 'next',
      face: { as: 'button', icon: does === 'again' ? 'again' : 'play', text: words[does], line },
      says: `${words[does]}. ${line}`,
      press: 'on',
    },
    tile('islands', 'islands', words.islands),
    tile('settings', 'gear', copy.settings.title),
    tile('invite', 'friend', copy.pause.invite),
    tile('leave', 'door', copy.pause.leave),
  ];
}

const GAP = 14;
/** How wide a tile is for its height. */
const WIDE = 0.9;

type Rows = readonly string[];
const longestOf = (rows: Rows) => Math.max(...rows.map((row) => [...row].length));
/** How large a letter is where the name has so much room: with air at both sides of the longest row. */
const letterIn = (room: number, rows: Rows, most = 33) =>
  Math.min(most, (room * 0.88) / (2 * WIDE * 1.03 * longestOf(rows)));
const highOf = (letter: number, rows: Rows) => letter * (2 + 1.62 * (rows.length - 1));
/** How wide the name may be upright. */
const NAME_WIDE = 400;
/** The longest name of a tile, that of the way out, is to stand in one line with air beside it. */
const radiusOf = (finger: number, least = 40) => Math.max(least, finger / 2 / WIDE);
/** Upright: where the name begins, of all that stands there, and where the buttons do, which take `below`. */
const upright = (top: number, bottom: number, all: number, below: number) => ({
  name: top + Math.max(0, (bottom - top - all) * 0.12),
  go: bottom - below - Math.min(28, (bottom - top) * 0.03),
});

/** Upright, what the name takes of the glass over the land and the buttons under it: the land is seen between them. */
export function wordsOfTitle({ width, height, insets, measure }: Glass): { top: number; bottom: number } | undefined {
  const [w, h] = [width / measure, height / measure];
  if (shapeOf(w, h) !== 'upright') return undefined;
  const { rows } = TITLE_WORDS.vi;
  const [top, bottom] = [insets.top / measure + EDGE, h - insets.bottom / measure - EDGE];
  const side = (insets.left + insets.right) / measure + 2 * EDGE;
  const name = highOf(letterIn(Math.min(NAME_WIDE, w - side), rows), rows);
  const finger = FINGER / measure;
  const below = Math.max(62, finger) + GAP + 2 * radiusOf(finger);
  const at = upright(top, bottom, name + GAP + below, below);
  return { top: (at.name + name) * measure, bottom: (h - at.go) * measure };
}

/**
 * Upright the name stands high, what to press low, and the land between them; else both share a column at the left. On a
 * glass too low for that they stand beside each other.
 */
function whole(kit: Kit): boolean {
  const [name] = kit.of('head');
  if (name?.face.as !== 'letters') return false;
  const { shape, left, right, top, bottom, finger, widthOf, of, put, hex } = kit;
  const isUpright = shape === 'upright';
  const isLow = shape === 'low';
  const [spaceW, spaceH] = [right - left, bottom - top];
  const wide = Math.min(isUpright ? NAME_WIDE : 330, spaceW);

  const { rows } = name.face;
  const letterFor = (room: number) => letterIn(room, rows, isLow ? 25 : 33);
  const radius = radiusOf(finger, isLow ? 37 : 40);
  const tiles = of('around');
  // Closer together on a glass too narrow for all of them.
  const pitch = Math.min(2 * radius * WIDE + 9, spaceW / tiles.length);
  const [go] = of('next');
  const button = go?.face.as === 'button' ? go.face : undefined;
  // A long name of a land goes on in a second line.
  const where = broken(button?.line ?? '', Math.min(wide, 300) - 78, FONTS.about, widthOf);
  const high = Math.max(isLow ? 54 : 62, finger) + 15 * (where.length - 1);
  const words = Math.max(widthOf(button?.text ?? '', FONTS.go), ...where.map((line) => widthOf(line, FONTS.about)));
  const goWide = Math.min(wide, Math.max(224, 78 + words));
  const below = high + GAP + 2 * radius;

  const [note] = of('note');
  const told = (room: number) =>
    note?.face.as === 'note' ? broken(note.face.text, room - 28, FONTS.note, widthOf) : [];
  const noteHigh = (lines: readonly string[]) => (lines.length > 0 ? lines.length * 18 + 10 + GAP : 0);

  const column = highOf(letterFor(wide), rows) + GAP + noteHigh(told(wide)) + below;
  const isTwo = !isUpright && column > spaceH;
  // Its middle, and how wide the name's side is.
  const own = isTwo ? spaceW - Math.max(goWide, tiles.length * pitch) - 2 * GAP : wide;
  const [letter, lines] = [letterFor(own), told(own)];
  const nameHigh = highOf(letter, rows);
  const all = isTwo ? nameHigh + GAP + noteHigh(lines) : column;
  // As far to the left as its widest part lets it, for the keep is in the middle of the land.
  const noteWide = lines.length > 0 ? Math.max(...lines.map((line) => widthOf(line, FONTS.note))) + 28 : 0;
  const nameWide = 2 * WIDE * 1.03 * letter * longestOf(rows);
  const widest = isTwo ? own : Math.max(nameWide, noteWide, goWide, tiles.length * pitch);
  const middle = isUpright ? (left + right) / 2 : left + widest / 2 + (shape === 'wide' ? 40 : isTwo ? 0 : 12);
  const standing = upright(top, bottom, all, below);
  const from = isUpright ? standing.name : top + Math.max(0, (spaceH - all) / 2);
  put(name, { x: middle - nameWide / 2, y: from, w: nameWide, h: nameHigh });
  if (note) {
    const box = { x: middle - noteWide / 2, y: from + nameHigh + GAP, w: noteWide, h: lines.length * 18 + 10 };
    put(note, box, { lines });
  }

  const at = isTwo ? right - Math.max(goWide, tiles.length * pitch) / 2 : middle;
  let goFrom = from + all - below;
  if (isUpright) goFrom = standing.go;
  else if (isTwo) goFrom = top + Math.max(0, (spaceH - below) / 2);
  if (go) put(go, { x: at - goWide / 2, y: goFrom, w: goWide, h: high }, { lines: where });
  tiles.forEach((tile, i) => {
    const x = at + (i - (tiles.length - 1) / 2) * pitch;
    const { face } = tile;
    const said = face.as === 'tile' && face.name ? broken(face.name, radius * 1.6, FONTS.name, widthOf) : [];
    put(tile, hex(x, goFrom + high + GAP + radius, radius), { isHex: true, lines: said });
  });
  return true;
}

export const PLACE_TITLE: Placer = { whole };
