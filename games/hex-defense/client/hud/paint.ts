// Draws the list of things, each where it was placed. A new way to look (`Face` in what.ts) is a function here. It is
// drawn when the list or the glass is another one, or while something moves: between two waves and during most of one,
// the HUD costs nothing.
import type { WebGLRenderer } from 'three';
import type { EnemyKind } from '../../content/units.ts';
import { type Brush, createBrush, type Fill, mixed, type Shape } from './brush.ts';
import type { Motion } from './motion.ts';
import { takePortraits } from './portraits.ts';
import { BEADS, COIN, HEART, type Skin, type Stuff, type Tone, VEIL } from './skins.ts';
import type { Face, Place } from './what.ts';
import { BEAD, type Box, COUNT, FOE, FONTS, type Placed, ROW_PAD } from './where.ts';

/** What a finger, a mouse or a key does to a thing. */
export interface Touch {
  readonly isDown: boolean;
  readonly isOver: boolean;
  /** The keys are on it. */
  readonly isHeld: boolean;
}

export interface Painter {
  readonly widthOf: Brush['widthOf'];
  /** Something is still on its way. */
  readonly moving: boolean;
  wear(skin: Skin): void;
  /** What there is from now on; what is no longer there goes softly. */
  show(placed: readonly Placed[]): void;
  /** `width` and `height` in the HUD's points; `dots` of the glass in one of them. */
  draw(now: number, width: number, height: number, dots: number, touchOf: (id: string) => Touch): void;
  /** Another typeface came, or the pictures are lost. */
  forget(): void;
  dispose(): void;
}

const COMES_MS = 170;
/** How long bad news is red. */
const ALARM_MS = 600;
/** Where a thing comes from: so many points to the right and down. */
const FROM: Readonly<Partial<Record<Place, readonly [number, number]>>> = {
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
};

const middleOf = ({ x, y, w, h }: Box) => ({ x: x + w / 2, y: y + h / 2 });
/** A tile of the map, its corners worn round. */
const tileAt = (x: number, y: number, radius: number): Shape => ({
  x,
  y,
  w: radius * 0.9,
  h: radius,
  round: radius * 0.34,
  isHex: true,
});
const plateIn = (box: Box, round: number): Shape => ({
  ...middleOf(box),
  w: box.w / 2,
  h: box.h / 2,
  round: Math.min(round, box.w / 2, box.h / 2),
});
const barIn = (box: Box): Shape => plateIn(box, box.h);

type FaceOf<As extends Face['as']> = Extract<Face, { as: As }>;

export function createPainter(renderer: WebGLRenderer, motion: Motion): Painter {
  const brush = createBrush(renderer);
  let skin: Skin;
  let portraits: ReadonlyMap<EnemyKind, HTMLCanvasElement> | undefined;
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

  const faces: { readonly [As in Face['as']]: (face: FaceOf<As>, thing: Placed, touch: Touch) => void } = {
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

    coming({ title, foes }, { box, row }) {
      if (!row) return;
      const { ink } = stuffOf('plate');
      slab(plateIn(box, 21), stuffOf('plate'), 5);
      brush.text(title, box.x + 18, row.isBeside ? row.y : box.y + 17, FONTS.wave, skin.soft);
      foes.forEach(({ kind, count }, i) => {
        const x = row.x + (i % row.most) * row.pitch;
        const y = row.y + Math.floor(i / row.most) * FOE;
        portraits ??= takePortraits(renderer);
        const picture = portraits.get(kind);
        if (picture) brush.picture(kind, picture, x, y, FOE);
        brush.text(`×${count}`, x + COUNT, y + 4, FONTS.foes, ink);
      });
    },

    button({ icon, text }, thing, touch) {
      const { x, y } = middleOf(thing.box);
      const wide = 33 + brush.widthOf(text, FONTS.button);
      pressed(thing, barIn(thing.box), 'next', touch, { high: 6, gives: 0.045 }, (ink) => {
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

    sheet({ title }, { box }) {
      slab(plateIn(box, 24), stuffOf('plate'), 8);
      brush.text(title, box.x + 64, box.y + 32, FONTS.title, stuffOf('plate').ink);
    },

    row({ name, value }, thing, touch) {
      const { box, title = [name], lines = [], press } = thing;
      const { ink } = stuffOf('plate');
      const lit = motion.ease(`${thing.id}/lit`, press === 'on' && touch.isOver ? 1 : 0, 110, 0);
      const inner = plateIn({ x: box.x + 2, y: box.y + 2, w: box.w - 4, h: box.h - 4 }, 16);
      if (touch.isHeld) ring({ ...inner, w: inner.w - 4, h: inner.h - 4 });
      if (lit > 0) brush.within({ alpha: 0.5 * lit }, () => brush.shape(inner, { face: skin.track }));
      const y = box.y + box.h / 2;
      const heads = title.length * ROW_PAD.name;
      const high = heads + lines.length * ROW_PAD.line;
      title.forEach((line, i) => {
        brush.text(line, box.x + ROW_PAD.x, y - high / 2 + 10 + i * ROW_PAD.name, FONTS.row, ink);
      });
      lines.forEach((line, i) => {
        brush.text(line, box.x + ROW_PAD.x, y - high / 2 + heads + 8 + i * ROW_PAD.line, FONTS.about, skin.soft);
      });
      const wide = brush.widthOf(value, FONTS.value) + ROW_PAD.value;
      const at = { x: box.x + box.w - ROW_PAD.x - wide, y: y - 16, w: wide, h: 32 };
      const own = { ...touch, isHeld: false };
      pressed({ ...thing, box: at }, barIn(at), 'tile', own, { high: 4, gives: 0.07 }, (tint) => {
        brush.text(value, at.x + wide / 2, y, FONTS.value, tint, 'center');
      });
    },

    veil(_, { box }) {
      const { x, y } = middleOf(box);
      brush.shape({ x, y, w: box.w, h: box.h, round: 0 }, { face: VEIL.colour, alpha: VEIL.alpha });
    },

    // The page shows it.
    page() {},
  };
  let isAlarmed = false;

  function paint(thing: Placed, share: number, touch: Touch): void {
    const [x, y] = FROM[thing.place] ?? [0, 0];
    const gone = 1 - share;
    brush.within({ x: x * gone, y: y * gone, alpha: share }, () => {
      // Each face is drawn by the function of its name.
      (faces[thing.face.as] as (face: Face, thing: Placed, touch: Touch) => void)(thing.face, thing, touch);
    });
  }

  const untouched: Touch = { isDown: false, isOver: false, isHeld: false };

  return {
    widthOf: brush.widthOf,
    get moving() {
      return motion.moving || isAlarmed || brush.isShort;
    },
    wear(next) {
      skin = next;
    },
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
        const share = motion.ease(`${id}/here`, 0, COMES_MS);
        if (share > 0) paint(thing, share, untouched);
        else {
          going.delete(id);
          for (const what of ['here', 'down', 'over', 'lit']) motion.forget(`${id}/${what}`);
        }
      }
      for (const thing of here) paint(thing, motion.ease(`${thing.id}/here`, 1, COMES_MS, 0), touchOf(thing.id));
      brush.end();
    },
    forget() {
      portraits = undefined;
      brush.forget();
    },
    dispose: brush.dispose,
  };
}
