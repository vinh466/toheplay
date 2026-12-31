// The title: the name of the game over the last land, one large button that goes on, and three small ones. What is on it
// and where it stands; both are pure, as in what.ts and where.ts. It is the only screen of the way in that is part of the
// first file, for it is the first picture of who comes back.
import type { Copy } from '../ui/copy.ts';
import { TITLE_WORDS } from '../ui/title-words.ts';
import type { Icon } from './icons.ts';
import type { Thing } from './what.ts';
import { broken, FONTS, type Kit, type Placer } from './where.ts';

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
    tile('leave', 'door', copy.pause.leave),
  ];
}

const GAP = 14;
/** How wide a tile is for its height. */
const WIDE = 0.9;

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
  const wide = Math.min(isUpright ? 400 : 330, spaceW);

  const { rows } = name.face;
  const longest = Math.max(...rows.map((row) => [...row].length));
  // The second row stands half a tile to the right, as cells do.
  const letterIn = (room: number) => Math.min(isLow ? 25 : 33, room / (2 * WIDE * 1.03 * (longest + 0.5)));
  const highOf = (letter: number) => letter * (2 + 1.62 * (rows.length - 1));

  // The longest name, that of the way out, is to stand in one line with air beside it.
  const radius = Math.max(isLow ? 37 : 40, finger / 2 / WIDE);
  const pitch = 2 * radius * WIDE + 9;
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

  const column = highOf(letterIn(wide)) + GAP + noteHigh(told(wide)) + below;
  const isTwo = !isUpright && column > spaceH;
  // Its middle, and how wide the name's side is.
  const own = isTwo ? spaceW - Math.max(goWide, 3 * pitch) - 2 * GAP : wide;
  const [letter, lines] = [letterIn(own), told(own)];
  const all = isTwo ? highOf(letter) + GAP + noteHigh(lines) : column;
  // As far to the left as its widest part lets it, for the keep is in the middle of the land.
  const noteWide = lines.length > 0 ? Math.max(...lines.map((line) => widthOf(line, FONTS.note))) + 28 : 0;
  const nameWide = 2 * WIDE * 1.03 * letter * (longest + 0.5);
  const widest = isTwo ? own : Math.max(nameWide, noteWide, goWide, 3 * pitch);
  const middle = isUpright ? (left + right) / 2 : left + widest / 2 + (shape === 'wide' ? 40 : isTwo ? 0 : 12);
  const from = top + Math.max(0, (spaceH - all) * (isUpright ? 0.12 : 0.5));
  put(name, { x: middle - nameWide / 2, y: from, w: nameWide, h: highOf(letter) });
  if (note) {
    const box = { x: middle - noteWide / 2, y: from + highOf(letter) + GAP, w: noteWide, h: lines.length * 18 + 10 };
    put(note, box, { lines });
  }

  const at = isTwo ? right - Math.max(goWide, 3 * pitch) / 2 : middle;
  let goFrom = from + all - below;
  if (isUpright) goFrom = bottom - below - Math.min(28, spaceH * 0.03);
  else if (isTwo) goFrom = top + Math.max(0, (spaceH - below) / 2);
  if (go) put(go, { x: at - goWide / 2, y: goFrom, w: goWide, h: high }, { lines: where });
  const tiles = of('around');
  tiles.forEach((tile, i) => {
    const x = at + (i - (tiles.length - 1) / 2) * pitch;
    const { face } = tile;
    const said = face.as === 'tile' && face.name ? broken(face.name, radius * 1.6, FONTS.name, widthOf) : [];
    put(tile, hex(x, goFrom + high + GAP + radius, radius), { isHex: true, lines: said });
  });
  return true;
}

export const PLACE_TITLE: Placer = { whole };
