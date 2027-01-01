// How the sheet of a choice looks: its plate with what the form one looks at would change, a tile for each form or aim,
// and the button that takes it. The HUD's painter lends its tools (`Kit` in paint.ts) and calls these for the things of
// hud/choices.ts.
import type { Aim } from '../../content/forms.ts';
import { CHOICE, TILES } from './choices-lay.ts';
import { type Kit, type Lent, type Touch, tileAt } from './paint.ts';
import { BARS } from './skins.ts';
import type { Strength } from './what.ts';
import { type Box, broken, FONTS, type Font, type Placed } from './where.ts';

export interface Sheet {
  readonly line: string;
  readonly note?: string;
  readonly about?: string;
  readonly strengths?: readonly (Strength & { readonly text: readonly [was: string, is: string] })[] | undefined;
}

/** Amber is what one does next, and the ring of what one looks at. */
const AMBER = '#ff9f43';

/**
 * From what it is to what it would be. More is green as on the card; less is what goes, a pale piece of the bar, and as
 * easy to see: a form gives up something for what it brings.
 */
function change({ brush, skin, portrait, barIn }: Kit, one: NonNullable<Sheet['strengths']>[number], box: Box): void {
  const { kind, now = 0, next, most, text } = one;
  const { x, y, w } = box;
  const { ink } = skin.stuffs.plate;
  portrait(kind, x + 11, y + 13, 27);
  const [was, is] = text;
  const isLess = next < now;
  const colour = is === was ? ink : isLess ? skin.soft : skin.good;
  const [wasWide, isWide] = [brush.widthOf(was, FONTS.about), brush.widthOf(is, FONTS.strength)];
  let at = x + 27;
  if (at + wasWide + 17 + isWide <= x + w + 4) {
    brush.text(was, at, y + 14, FONTS.about, skin.soft);
    brush.icon('arrow', at + wasWide + 8, y + 14, 10, skin.soft);
    at += wasWide + 16;
    // Without room for both, a sign says which way it goes, and the bar what it was.
  } else if (is !== was) brush.icon('raise', at + isWide + 9, y + 13, 12, colour, isLess ? 180 : 0);
  brush.text(is, at, y + 13.5, FONTS.strength, isLess ? ink : colour);
  const high = 7;
  const share = (value: number) => (most > 0 ? Math.max(0.035, Math.min(1, value / most)) : 0);
  const bar = (to: number, face: string, low = face, alpha = 1) =>
    brush.shape(barIn({ x, y: y + 29, w: w * to, h: high }), { face, low, alpha });
  bar(1, skin.track);
  if (isLess) bar(share(now), skin.soft, skin.soft, 0.55);
  if (next > now) bar(share(next), ...BARS.more);
  bar(share(Math.min(now, next)), ...BARS.now);
}

export const drawSheet =
  ({ line, note = '', about = '', strengths = [] }: Sheet): Lent =>
  (kit, { box, title = [], parts = {} }) => {
    const { brush, skin, slab, plateIn } = kit;
    const { ink } = skin.stuffs.plate;
    slab(plateIn(box, 24), skin.stuffs.plate, 8);
    const [left, wide] = [box.x + CHOICE.x, box.w - 2 * CHOICE.x];
    title.forEach((one, i) => {
      brush.text(one, left, box.y + 26 + i * CHOICE.title, FONTS.card, ink);
    });
    const told = (text: string, at: number | undefined, font: Font, colour: string) => {
      if (at === undefined) return;
      broken(text, wide, font, brush.widthOf).forEach((one, i) => {
        brush.text(one, left, box.y + at + 9 + i * CHOICE.line, font, colour);
      });
    };
    told(note, parts.note, FONTS.about, skin.soft);
    told(line, parts.line, FONTS.line, ink);
    if (parts.about !== undefined) brush.text(about, left, box.y + parts.about + 9, FONTS.about, skin.soft);
    const row = parts.strengths;
    if (row === undefined) return;
    const each = (wide + 12) / Math.max(1, strengths.length);
    strengths.forEach((one, i) => {
      change(kit, one, { x: left + i * each, y: box.y + row, w: each - 12, h: CHOICE.strengths });
    });
  };

/** A tile that gives way under a finger, with a ring while it is the one that counts. */
function tile(kit: Kit, thing: Placed, touch: Touch, isPicked: boolean, isOff: boolean, inside: (ink: string) => void) {
  const { brush, motion, pressed, plateIn } = kit;
  const shape = plateIn(thing.box, 16);
  pressed(thing, shape, isOff ? 'off' : 'tile', touch, { high: 4, gives: 0.045 }, (ink) => {
    const lit = motion.ease(`${thing.id}/lit`, isPicked ? 1 : 0, 110);
    if (lit > 0) brush.within({ alpha: lit }, () => brush.outline(shape, AMBER, 5));
    inside(ink);
  });
}

/** Its name, in the middle of the room there is between its picture and what is `under` it. */
function named({ brush }: Kit, { box, lines = [], parts = {} }: Placed, under: number, ink: string): void {
  const from = parts.line ?? 0;
  const middle = box.y + (from + box.h - TILES.y - under) / 2;
  lines.forEach((line, i) => {
    const y = middle + (i - (lines.length - 1) / 2) * TILES.name;
    brush.text(line, box.x + box.w / 2, y, FONTS.name, ink, 'center');
  });
}

export interface FormTile {
  readonly picture: string;
  readonly name: string;
  readonly gold: string;
  /** Why it cannot be had, in place of its price. */
  readonly why: string;
  readonly isDear: boolean;
  readonly isPicked: boolean;
}
export const drawForm =
  ({ picture, gold, why, isDear, isPicked }: FormTile): Lent =>
  (kit, thing, touch) => {
    const { brush, skin, portrait, coin } = kit;
    const { box, parts: { line: down = 0 } = {} } = thing;
    const middle = box.x + box.w / 2;
    const high = down - TILES.y;
    const isOff = why !== '';
    tile(kit, thing, touch, isPicked, isOff, (ink) => {
      const size = Math.min(box.w, high * 1.12);
      if (high > 0)
        brush.within({ alpha: isOff ? 0.45 : 1 }, () => portrait(picture, middle, box.y + TILES.y + high / 2, size));
      named(kit, thing, TILES.price, ink);
      const y = box.y + box.h - TILES.y - TILES.price / 2 + 1;
      if (isOff) {
        brush.text(why, middle, y, FONTS.about, ink, 'center');
        return;
      }
      const wide = brush.widthOf(gold, FONTS.value);
      coin(middle - wide / 2 - 3, y, 6);
      brush.text(gold, middle - wide / 2 + 7, y, FONTS.value, isDear ? skin.bad : skin.gold);
    });
  };

/** The one thing to do on the sheet. Without `gold` it says why there is nothing. */
export const drawTake =
  (text: string, gold: string): Lent =>
  ({ brush, pressed, barIn, coin }, thing, touch) => {
    const { x, y, w, h } = thing.box;
    const middle = y + h / 2;
    const [textWide, goldWide] = [brush.widthOf(text, FONTS.button), gold ? 30 + brush.widthOf(gold, FONTS.button) : 0];
    const from = x + (w - textWide - goldWide) / 2;
    pressed(thing, barIn(thing.box), 'next', touch, { high: 6, gives: 0.045 }, (ink) => {
      brush.text(text, from, middle, FONTS.button, ink);
      if (!gold) return;
      // Gold on amber is seen by its light rim.
      brush.shape(tileAt(from + textWide + 17, middle, 8.6), { face: '#fff6df' });
      coin(from + textWide + 17, middle, 7);
      brush.text(gold, from + textWide + 30, middle, FONTS.button, ink);
    });
  };

export interface AimTile {
  readonly aim: Aim;
  readonly isPicked: boolean;
}
/** Those on the road, from the last to the one nearest to the keep: how large each is, and where the tower stands. */
const LINE = [3.6, 3.6, 5.6, 3.6] as const;
const TAKES: Readonly<Record<Aim, number>> = { keep: 3, strongest: 2, tower: 1, last: 0 };
export const drawAim =
  ({ aim, isPicked }: AimTile): Lent =>
  (kit, thing, touch) => {
    const { brush, skin } = kit;
    const { box } = thing;
    const middle = box.x + box.w / 2;
    tile(kit, thing, touch, isPicked, false, (ink) => {
      const y = box.y + TILES.y + TILES.aim / 2 - 3;
      const apart = Math.min(13, (box.w - 26) / 4);
      const from = middle - apart * 2;
      const dot = (x: number, at: number, radius: number, face: string) =>
        brush.shape({ x, y: at, w: radius, h: radius, round: radius }, { face });
      LINE.forEach((radius, i) => {
        const isTaken = i === TAKES[aim];
        if (isTaken) dot(from + i * apart, y, radius + 2.6, AMBER);
        dot(from + i * apart, y, radius, isTaken ? '#ffd166' : skin.soft);
      });
      brush.icon('home', from + 4 * apart + 2, y - 1, 14, ink);
      // The tower stands beside the road, at the one it is nearest to.
      brush.shape({ x: from + apart, y: y + 14, w: 4.4, h: 5, round: 1.6, isHex: true }, { face: ink });
      named(kit, thing, 0, ink);
    });
  };
