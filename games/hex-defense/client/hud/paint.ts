// Draws the list of things, each where it was placed. A new way to look (`Face` in what.ts) is a function here. It is
// drawn when the list or the glass is another one, or while something moves: between two waves and during most of one,
// the HUD costs nothing.
import type { WebGLRenderer } from 'three';
import type { Pieces } from '../scene/pieces.ts';
import type { Copy } from '../ui/copy.ts';
import { told } from './actions.ts';
import { type Brush, createBrush, type Fill, mixed, type Shape } from './brush.ts';
import type { Icon } from './icons.ts';
import type { JourneyFace } from './journey.ts';
import type { Motion } from './motion.ts';
import { createStudio } from './portraits.ts';
import { BARS, BEADS, COIN, HEART, LEFT, READY, type Skin, type Stuff, type Tone, VEIL } from './skins.ts';
import type { Face, Place, Strength } from './what.ts';
import { ABOUT, BEAD, type Box, CARD, COUNT, FACTS, FOE, FONTS, factColumns, type Placed, WIDER } from './where.ts';

/** What a finger, a mouse or a key does to a thing. */
export interface Touch {
  readonly isDown: boolean;
  readonly isOver: boolean;
  /** The keys are on it. */
  readonly isHeld: boolean;
}

type FaceOf<As extends Face['as']> = Extract<Face, { as: As }>;
export type Faces<As extends Face['as']> = {
  readonly [One in As]: (face: FaceOf<One>, thing: Placed, touch: Touch) => void;
};
/** The looks that are not in the first file. */
export type LateFaces = Faces<JourneyFace['as'] | 'sheet' | 'row'>;
export interface Painter {
  /** Takes in the looks that came after the first picture. */
  learn(more: (kit: Kit) => LateFaces): void;
  readonly widthOf: Brush['widthOf'];
  /** Something is still on its way. */
  readonly moving: boolean;
  wear(skin: Skin): void;
  /** The models to take the pictures of the towers from. */
  dress(pieces: Pieces): void;
  /** Takes the picture of one of these that has none yet; false if all have. The layer must be drawn anew then. */
  meet(keys: readonly string[]): boolean;
  /** What there is from now on; what is no longer there goes softly. */
  show(placed: readonly Placed[]): void;
  /** `width` and `height` in the HUD's points; `dots` of the glass in one of them. */
  draw(now: number, width: number, height: number, dots: number, touchOf: (id: string) => Touch): void;
  /** Another typeface came, or the pictures are lost. */
  forget(): void;
  dispose(): void;
}

/** What the painter lends to who draws a thing of its own (`lent` in what.ts), or a look in a file of its own. */
export interface Kit {
  readonly brush: Brush;
  readonly motion: Motion;
  readonly skin: Skin;
  slab(shape: Shape, fill: Fill, high: number): void;
  ring(shape: Shape): void;
  portrait(key: string, x: number, y: number, size: number): void;
  coin(x: number, y: number, radius: number): void;
  pressed(
    thing: Placed,
    shape: Shape,
    tone: Tone,
    touch: Touch,
    how: { readonly high: number; readonly gives: number },
    inside: (ink: string) => void,
  ): void;
  plateIn(box: Box, round: number): Shape;
  barIn(box: Box): Shape;
}
export type Lent = (kit: Kit, thing: Placed, touch: Touch) => void;

const COMES_MS = 170;
/** What was there is out of the way before what comes is all there. */
const GOES_MS = 90;
/** So little of a thing is seen no more. */
const GONE = 0.03;
/** How long bad news is red. */
const ALARM_MS = 600;
/** Where a thing comes from: so many points to the right and down. */
const FROM: Readonly<Partial<Record<Place, readonly [number, number]>>> = {
  head: [0, -40],
  keep: [0, -30],
  time: [0, -30],
  waves: [0, -30],
  boss: [0, -30],
  note: [0, -16],
  next: [0, 50],
  people: [-40, 0],
  camera: [40, 0],
  sheet: [0, 30],
  row: [0, 30],
  corner: [0, 30],
  above: [0, 16],
  below: [0, -16],
  card: [0, 12],
  facts: [0, 50],
  choice: [0, 50],
  close: [0, 50],
  scout: [0, 50],
  tip: [0, 10],
  isle: [0, 10],
  meter: [-40, 0],
};
/** What steps back is still seen, but not in the way. */
const FAINT = 0.25;
const ASIDE = 0.45;

export const middleOf = ({ x, y, w, h }: Box) => ({ x: x + w / 2, y: y + h / 2 });
/** A tile of the map, its corners worn round. */
export const tileAt = (x: number, y: number, radius: number): Shape => ({
  x,
  y,
  w: radius * 0.9,
  h: radius,
  round: radius * 0.34,
  isHex: true,
});
export const plateIn = (box: Box, round: number): Shape => ({
  ...middleOf(box),
  w: box.w / 2,
  h: box.h / 2,
  round: Math.min(round, box.w / 2, box.h / 2),
});
export const barIn = (box: Box): Shape => plateIn(box, box.h);

export function createPainter(renderer: WebGLRenderer, motion: Motion, copy: Pick<Copy, 'point'>): Painter {
  const brush = createBrush(renderer);
  let skin: Skin;
  const studio = createStudio(renderer);
  /** What is on the screen, and what is just going. */
  let here: readonly Placed[] = [];
  const going = new Map<string, Placed>();
  const alarms = new Map<string, { value: number; since: number }>();
  let now = 0;

  const stuffOf = (tone: Tone): Stuff => skin.stuffs[tone];

  /** A face with two shadows: a wide one for how high it lies, a close one for its weight. */
  function slab(shape: Shape, fill: Fill & { glow?: string }, high: number): void {
    if (high > 0) {
      const { glow } = fill;
      brush.shadow(shape, glow ?? skin.shadow, glow ? 0.5 : skin.dark, high * 1.9 + 4, high * 1.1);
      brush.shadow(shape, skin.shadow, 0.2, 2.5, 1.6);
    }
    brush.shape(shape, fill);
  }

  /** Where the keys are: a clear line, light within dark, so it is seen on snow and at night. */
  function ring(shape: Shape): void {
    const around = { ...shape, w: shape.w + 4, h: shape.h + 4, round: shape.round + 3 };
    brush.outline(around, '#2a1748', 5.5);
    brush.outline(around, '#ffffff', 2.6);
  }

  /** One soft thing under a finger: it gives way, its shadow draws in, and it swings back. Nothing is laid over it. */
  function pressed(
    { id, press, box }: Placed,
    shape: Shape,
    tone: Tone,
    touch: Touch,
    { high, gives }: { high: number; gives: number },
    inside: (ink: string) => void,
  ): void {
    const isOn = press === 'on';
    const down = motion.spring(`${id}/down`, isOn && touch.isDown ? 1 : 0);
    const over = motion.ease(`${id}/over`, isOn && touch.isOver && !touch.isDown ? 1 : 0, 110, 0);
    const stuff = stuffOf(isOn ? tone : 'off');
    // With less motion the shadow alone draws in.
    const size = motion.calm ? 1 : 1 - gives * down + 0.025 * over;
    const change = { size, about: middleOf(box), y: motion.calm ? 0 : high * 0.3 * down };
    brush.within(change, () => {
      if (touch.isHeld) ring(shape);
      slab(shape, stuff, isOn ? Math.max(1.5, high * (1 - 0.7 * down) + 2 * over) : 0);
      inside(stuff.ink);
    });
  }

  function coin(x: number, y: number, radius: number): void {
    COIN.forEach(([face, low], i) => {
      brush.shape(tileAt(x, y, i === 0 ? radius : radius * 0.56), { face, low });
    });
  }

  function portrait(key: string, x: number, y: number, size: number): void {
    const picture = studio.of(key);
    if (picture) brush.picture(key, picture, x, y, size);
  }

  /** So many it is good for, against the most there is here: as it is, and what more it would be. */
  function strengthBar({ now, next, most }: Strength, x: number, y: number, wide: number): void {
    const high = 7;
    const bar = (from: number, to: number, [face, low]: readonly [string, string]) => {
      if (to - from > 0.004)
        brush.shape(barIn({ x: x + wide * from, y, w: wide * (to - from), h: high }), { face, low });
    };
    const share = (value: number) => (most > 0 ? Math.max(0.035, Math.min(1, value / most)) : 0);
    brush.shape(barIn({ x, y, w: wide, h: high }), { face: skin.track });
    if (now !== undefined && next > now) bar(0, share(next), BARS.more);
    bar(0, share(now ?? next), BARS.now);
  }
  const strengthInk = ({ now, next }: Strength) => (now !== undefined && next > now ? skin.good : stuffOf('plate').ink);

  function badge(icon: 'check' | 'lock', x: number, y: number): void {
    const { face, low, ink } = icon === 'check' ? READY : { ...stuffOf('plate'), ink: skin.bad };
    slab(tileAt(x, y, 11.5), { face, low, edge: 0.4 }, 2);
    brush.icon(icon, x, y, 13, ink);
  }

  const kit: Kit = {
    ...{ brush, motion, slab, ring, portrait, coin, pressed, plateIn, barIn },
    get skin() {
      return skin;
    },
  };

  const faces: Faces<Exclude<Face['as'], keyof LateFaces>> = {
    tile(face, thing, touch) {
      const { x, y } = middleOf(thing.box);
      const radius = thing.box.h / 2;
      const { icon, text, name, tone } = face;
      const hold = { high: name ? 8 : 6, gives: 0.09 };
      pressed(thing, tileAt(x, y, radius), tone, touch, hold, (ink) => {
        if (icon && !name) brush.icon(icon, x, y, radius * 0.86, ink);
        if (icon && name) brush.icon(icon, x, y - radius * 0.24, radius * 0.56, ink);
        if (text) brush.text(text, x, y, FONTS.tile, ink, 'center');
        const lines = thing.lines ?? [];
        lines.forEach((line, i) => {
          const at = y + radius * 0.36 + (i - (lines.length - 1) / 2) * 15;
          brush.text(line, x, at, FONTS.name, ink, 'center');
        });
      });
    },

    counts({ lives, gold }, { id, box }) {
      const { since = Number.NEGATIVE_INFINITY } = alarms.get(id) ?? {};
      // It may have begun after the picture did.
      const left = Math.min(1, Math.max(0, 1 - (now - since) / ALARM_MS));
      if (left > 0) isAlarmed = true;
      const { face, low, ...rest } = stuffOf('plate');
      slab(barIn(box), { ...rest, face: mixed(face, HEART, left), low: mixed(low, HEART, left) }, 5);
      const y = box.y + box.h / 2;
      const [livesAt, livesWide] = [box.x + 37, brush.widthOf(String(lives), FONTS.count)];
      brush.icon('heart', box.x + 22, y, 20, left > 0.5 ? '#ffffff' : HEART);
      brush.text(String(lives), livesAt, y, FONTS.count, rest.ink);
      coin(livesAt + livesWide + 22, y, 9.5);
      brush.text(String(gold), livesAt + livesWide + 37, y, FONTS.count, skin.gold);
    },

    waves({ beads, text }, { box }) {
      slab(barIn(box), stuffOf('plate'), 3);
      const y = box.y + box.h / 2;
      if (text) brush.text(text, box.x + box.w - 13, y, FONTS.small, skin.gold, 'right');
      beads.forEach(({ hour, is }, i) => {
        const x = box.x + 16 + i * BEAD;
        const isHere = is === 'now' || is === 'next';
        if (isHere) brush.shape(tileAt(x, y, 11), { face: BEADS.ring[0], low: BEADS.ring[1], edge: 0.6 });
        const [face, low] = is === 'done' ? BEADS.done : isHere ? BEADS.now : [BEADS[hour], BEADS[hour]];
        // The one that comes is a ring, the one that runs is full: not by colour alone.
        brush.shape(tileAt(x, y, is === 'now' ? 4.5 : isHere ? 7.5 : 6), { face, low });
      });
    },

    boss({ kind, name, left, marks }, { box }) {
      const { ink } = stuffOf('plate');
      slab(barIn(box), stuffOf('plate'), 4);
      portrait(kind, box.x + 21, box.y + box.h / 2 - 1, 38);
      const [x, y, wide, high] = [box.x + 40, box.y + 20, box.w - 56, 8];
      brush.text(name, x, box.y + 11, FONTS.small, ink);
      brush.shape(barIn({ x, y, w: wide, h: high }), { face: skin.track });
      brush.shape(barIn({ x, y, w: Math.max(high, wide * left), h: high }), { face: LEFT[0], low: LEFT[1] });
      // What is still to come stands out on what is left; what has been is only a notch.
      for (const at of marks) {
        const mark = { x: x + wide * at - 1.25, y: y - 1.5, w: 2.5, h: high + 3 };
        brush.shape(barIn(mark), { face: at < left ? stuffOf('plate').face : skin.soft });
      }
    },

    coming({ title, foes, past }, { box, row }) {
      if (!row) return;
      const { ink } = stuffOf('plate');
      slab(plateIn(box, 21), stuffOf('plate'), 5);
      brush.text(title, box.x + 18, row.isBeside ? row.y : box.y + 17, FONTS.wave, skin.soft);
      brush.icon(
        'about',
        box.x + 18 + brush.widthOf(title, FONTS.wave) + ABOUT.x,
        row.isBeside ? row.y : box.y + 17,
        ABOUT.size,
        skin.soft,
      );
      foes.forEach(({ kind, count, leads }, i) => {
        const x = row.x + (i % row.most) * row.pitch;
        const y = row.y + Math.floor(i / row.most) * FOE;
        portrait(kind, x, y, FOE);
        brush.text(`×${count}`, x + COUNT + (leads ? WIDER : 0), y + 4, FONTS.foes, ink);
      });
      if (past && row.past) brush.text(past, box.x + 18, row.past, FONTS.about, skin.soft);
    },

    button({ icon, text, line, tone = 'next' }, thing, touch) {
      const { x, y } = middleOf(thing.box);
      if (line !== undefined) {
        large(icon, text, tone, thing, touch);
        return;
      }
      const wide = 33 + brush.widthOf(text, FONTS.button);
      pressed(thing, barIn(thing.box), tone, touch, { high: tone === 'next' ? 6 : 4, gives: 0.045 }, (ink) => {
        brush.icon(icon, x - wide / 2 + 12, y, 24, ink);
        brush.text(text, x - wide / 2 + 33, y, FONTS.button, ink);
      });
    },

    note(_, { box, lines = [] }) {
      slab(plateIn(box, 14), stuffOf('plate'), 3);
      const { x, y } = middleOf(box);
      lines.forEach((line, i) => {
        brush.text(line, x, y + (i - (lines.length - 1) / 2) * 18, FONTS.note, stuffOf('plate').ink, 'center');
      });
    },

    sign({ text }, thing, touch) {
      const { x, y } = middleOf(thing.box);
      pressed(thing, barIn(thing.box), 'away', touch, { high: 6, gives: 0.07 }, (ink) => {
        brush.icon('arrow', x - thing.box.w / 2 + 25, y, 24, ink, thing.turn);
        brush.text(text, x - thing.box.w / 2 + 42, y, FONTS.sign, ink);
      });
    },

    words({ text }, { box, lines = [] }) {
      const { x } = middleOf(box);
      brush.text(text, x, box.y + 16, FONTS.title, VEIL.ink, 'center');
      lines.forEach((line, i) => {
        brush.text(line, x, box.y + 41 + i * 18, FONTS.line, VEIL.soft, 'center');
      });
    },

    act({ picture, icon, gold, is, isDear, isAside }, thing, touch) {
      const { x, y } = middleOf(thing.box);
      const radius = thing.box.h / 2;
      const tone: Tone = is === 'ready' ? 'next' : is === 'sure' ? 'away' : isDear ? 'off' : 'tile';
      const { lines = [] } = thing;
      const alpha = motion.ease(`${thing.id}/aside`, isAside && !touch.isOver ? ASIDE : 1, 110, 1);
      brush.within({ alpha }, () => {
        pressed(thing, tileAt(x, y, radius), tone, touch, { high: 7, gives: 0.09 }, (ink) => {
          if (picture) portrait(picture, x, y - radius * 0.27, radius * 1.3);
          // What stands over the lowest line: a picture, or a sign with its name.
          const isLong = lines.length > 1 && gold !== undefined;
          if (icon && !isLong) brush.icon(icon, x, y - radius * (gold ? 0.5 : 0.3), radius * 0.62, ink);
          lines.forEach((line, i) => {
            const at = y + radius * (isLong ? -0.2 : gold ? 0.06 : 0.34) + (i - (lines.length - 1) / 2) * 13;
            brush.text(line, x, at, FONTS.name, ink, 'center');
          });
          if (!gold) return;
          // What a dear tower gives back is a long number.
          const font = gold.length > 3 ? FONTS.small : FONTS.gold;
          const wide = brush.widthOf(gold, font);
          const at = y + radius * 0.54;
          coin(x - wide / 2 - 1, at, 6);
          brush.text(gold, x - wide / 2 + 8, at, font, ink);
        });
        if (is === 'ready') badge('check', x + radius * 0.68, y - radius * 0.66);
        if (is === 'locked') badge('lock', x + radius * 0.68, y - radius * 0.66);
      });
    },

    card({ name, steps, about, strengths, numbers, hint, isTrouble }, { box, lines = [] }) {
      const { ink } = stuffOf('plate');
      slab(plateIn(box, 20), stuffOf('plate'), 6);
      const [left, right] = [box.x + CARD.x, box.x + box.w - CARD.x];
      let y = box.y + CARD.y;
      brush.text(name, left, y + 11, FONTS.card, ink);
      const from = left + brush.widthOf(name, FONTS.card) + 14;
      for (let i = 0; i < steps[1]; i++) {
        const isOn = i < steps[0];
        const [face, low] = isOn ? BEADS.done : [skin.track, skin.track];
        // Full or small: not by colour alone.
        brush.shape(tileAt(from + i * 14, y + 11, isOn ? 6 : 4), { face, low });
      }
      y += CARD.head;
      for (const line of lines) {
        brush.text(line, left, y + 8, FONTS.line, ink);
        y += CARD.line;
      }
      if (about && strengths) {
        brush.text(about, left, y + 10, FONTS.about, skin.soft);
        y += CARD.about;
        const each = (right - left + 10) / strengths.length;
        strengths.forEach((strength, i) => {
          const x = left + i * each;
          portrait(strength.kind, x + 12, y + 13, 29);
          brush.text(told(strength.next, copy), x + 28, y + 15, FONTS.strength, strengthInk(strength));
          strengthBar(strength, x, y + 29, each - 10);
        });
        y += CARD.strengths;
      }
      numbers?.forEach(([what, value], i) => {
        brush.text(what, left, y + 10 + i * 18, FONTS.about, skin.soft);
        brush.text(value, right, y + 10 + i * 18, FONTS.value, ink, 'right');
      });
      if (numbers) y += CARD.numbers;
      brush.text(hint, left, y + 10, FONTS.hint, isTrouble ? skin.bad : skin.gold);
    },

    facts({ title, about, strengths, rows, aheadIs, ahead, did }, { box, lines = [], parts = {} }) {
      const { ink } = stuffOf('plate');
      slab(plateIn(box, 24), stuffOf('plate'), 8);
      const [left, right] = [box.x + FACTS.x, box.x + box.w - FACTS.x];
      const at = (part: keyof typeof parts, draw: (y: number) => void) => {
        const down = parts[part];
        if (down !== undefined) draw(box.y + down);
      };
      brush.text(title, left, box.y + 27, FONTS.card, ink);
      at('line', (y) => {
        lines.forEach((line, i) => {
          brush.text(line, left, y + 6 + i * FACTS.line, FONTS.line, ink);
        });
      });
      at('about', (y) => brush.text(about, left, y + 10, FONTS.about, skin.soft));
      at('strengths', (y) => {
        strengths.forEach((strength, i) => {
          const middle = y + i * FACTS.strength + 12;
          portrait(strength.kind, left + 11, middle, 26);
          strengthBar(strength, left + 32, middle - 3, right - left - 78);
          brush.text(told(strength.next, copy), right, middle, FONTS.strength, ink, 'right');
        });
      });
      const table = (list: typeof rows, y: number) => {
        const columns = factColumns(box.w);
        const each = (right - left + 18) / columns;
        list.forEach(([what, value], i) => {
          const [x, middle] = [left + (i % columns) * each, y + 14 + Math.floor(i / columns) * FACTS.row];
          brush.text(what, x, middle, FONTS.about, skin.soft);
          brush.text(value, x + each - 18, middle, FONTS.value, ink, 'right');
        });
      };
      at('rows', (y) => table(rows, y));
      at('did', (y) => {
        brush.text(did?.about ?? '', left, y + 10, FONTS.about, ink);
        table(did?.rows ?? [], y + FACTS.about - 2);
      });
      at('aheadIs', (y) => brush.text(aheadIs, left, y + 10, FONTS.about, skin.soft));
      at('ahead', (y) => {
        ahead.forEach(({ picture, name }, i) => {
          const x = left + 34 + i * 84;
          portrait(picture, x, y + 28, 58);
          brush.text(name, x, y + 64, FONTS.small, ink, 'center');
        });
      });
    },

    veil(_, { box }) {
      const { x, y } = middleOf(box);
      brush.shape({ x, y, w: box.w, h: box.h, round: 0 }, { face: VEIL.colour, alpha: VEIL.alpha });
    },

    lent: ({ draw }, thing, touch) => draw(kit, thing, touch),

    // The page shows it.
    page() {},

    letters({ rows }, { box }) {
      const radius = box.h / (2 + 1.62 * (rows.length - 1));
      const pitch = radius * 0.9 * 2.06;
      const { ink, ...stuff } = stuffOf('tile');
      const font = { ...FONTS.letter, size: Math.round(radius * 1.16) };
      const longest = Math.max(...rows.map((row) => row.length));
      rows.forEach((row, i) => {
        const letters = [...row];
        // The longest row has the middle, and one beside it stands half a tile off, as cells do.
        const middle = box.x + box.w / 2 - (row.length < longest ? pitch / 2 : 0);
        letters.forEach((letter, n) => {
          const [x, y] = [middle + (n - (letters.length - 1) / 2) * pitch, box.y + radius + i * 1.62 * radius];
          slab(tileAt(x, y, radius), stuff, 7);
          brush.text(letter, x, y, font, ink, 'center');
        });
      });
    },
  };
  /** The large button of a screen: what it does, and under it where. */
  function large(icon: Icon, text: string, tone: Tone, thing: Placed, touch: Touch): void {
    const { x, y } = middleOf(thing.box);
    const lines = (thing.lines ?? []).filter(Boolean);
    const wide =
      38 + Math.max(...[brush.widthOf(text, FONTS.go), ...lines.map((line) => brush.widthOf(line, FONTS.about))]);
    const from = x - wide / 2;
    pressed(thing, barIn(thing.box), tone, touch, { high: 7, gives: 0.045 }, (ink) => {
      brush.icon(icon, from + 13, y, 28, ink);
      const up = lines.length * 7.5;
      brush.text(text, from + 38, y - up, FONTS.go, ink);
      lines.forEach((line, i) => {
        brush.text(line, from + 38, y - up + 21 + i * 15, FONTS.about, ink);
      });
    });
  }
  let late: LateFaces | undefined;
  let isAlarmed = false;

  function paint(thing: Placed, share: number, touch: Touch): void {
    const [x, y] = FROM[thing.place] ?? [0, 0];
    const gone = 1 - share;
    const faint = motion.ease(`${thing.id}/faint`, thing.isFaint ? FAINT : 1, 140, 1);
    const draws = thing.face.as in faces ? faces : late;
    // The plate of the coming wave is pressed as a whole, and holds a button of its own.
    const isPlate = thing.face.as === 'coming' && thing.press === 'on';
    const down = isPlate && !motion.calm ? 0.02 * motion.spring(`${thing.id}/down`, touch.isDown ? 1 : 0) : 0;
    const size = { size: 1 - down, about: middleOf(thing.box) };
    brush.within({ x: x * gone, y: y * gone, alpha: share * faint, ...(down > 0 && size) }, () => {
      if (isPlate && touch.isHeld) ring(plateIn(thing.box, 21));
      // Each face is drawn by the function of its name.
      const draw = draws?.[thing.face.as as keyof typeof draws] as
        | ((face: Face, thing: Placed, touch: Touch) => void)
        | undefined;
      draw?.(thing.face, thing, touch);
    });
  }

  const untouched: Touch = { isDown: false, isOver: false, isHeld: false };

  return {
    learn(more) {
      late = more(kit);
    },
    widthOf: brush.widthOf,
    get moving() {
      return motion.moving || isAlarmed || brush.isShort;
    },
    wear(next) {
      skin = next;
    },
    dress(pieces) {
      studio.dress(pieces);
      // Also what was copied from the pictures.
      brush.forget();
    },
    meet: (keys) => keys.some(studio.take),
    show(placed) {
      const ids = new Set(placed.map(({ id }) => id));
      for (const thing of here) if (!ids.has(thing.id)) going.set(thing.id, thing);
      for (const id of ids) going.delete(id);
      for (const { id, alarm } of placed) {
        if (alarm === undefined) continue;
        const was = alarms.get(id);
        const since = was && alarm < was.value ? performance.now() : (was?.since ?? Number.NEGATIVE_INFINITY);
        alarms.set(id, { value: alarm, since });
      }
      here = placed;
    },
    draw(at, width, height, dots, touchOf) {
      now = at;
      isAlarmed = false;
      motion.begin(at);
      brush.begin(width, height, dots);
      for (const [id, thing] of going) {
        const share = motion.ease(`${id}/here`, 0, GOES_MS);
        if (share > GONE) paint(thing, share, untouched);
        else {
          going.delete(id);
          for (const what of ['here', 'down', 'over', 'lit', 'aside', 'faint', 'wait']) motion.forget(`${id}/${what}`);
        }
      }
      // The name of the game stands where a game has its numbers: these come once it is gone.
      const share = going.has('title') ? 0 : 1;
      for (const thing of here) paint(thing, motion.ease(`${thing.id}/here`, share, COMES_MS, 0), touchOf(thing.id));
      brush.end();
    },
    forget() {
      studio.forget();
      brush.forget();
    },
    dispose() {
      studio.dispose();
      brush.dispose();
    },
  };
}
