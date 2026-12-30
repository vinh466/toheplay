// How the figures look: the meter, the plate of its list and a row of it. The HUD's painter lends its tools (`Kit` in
// paint.ts) and calls these for the things that hud/figures.ts put on the list.
import type { ShooterKind } from '../../content/units.ts';
import { TOWER_LOOKS } from '../scene/looks.ts';
import type { Lent } from './paint.ts';
import type { Skin } from './skins.ts';
import { FONTS } from './where.ts';

/** The colour of a kind of tower on a light plate or on a dark one. Its name or its picture is always beside it. */
export function colourOf(kind: ShooterKind, { stuffs }: Skin): string {
  const isDark = Number.parseInt(stuffs.plate.face.slice(1, 3), 16) < 128;
  return TOWER_LOOKS[kind].chart[isDark ? 1 : 0];
}

export interface Head {
  readonly count: string;
  readonly unit: string;
  readonly isOpen: boolean;
}
/** One's own damage a second. Its place is the same whether the list is open or not. */
export const drawHead =
  ({ count, unit, isOpen }: Head): Lent =>
  ({ brush, skin, pressed, barIn }, thing, touch) => {
    const { x, y, w, h } = thing.box;
    const box = isOpen ? { x: x + 5, y, w: w - 10, h: h - 5 } : thing.box;
    const middle = box.y + box.h / 2;
    const numberWide = brush.widthOf(count, FONTS.tile);
    const wide = 22 + numberWide + (unit ? 2 + brush.widthOf(unit, FONTS.about) : 0);
    pressed({ ...thing, box }, barIn(box), 'tile', touch, { high: isOpen ? 2 : 5, gives: 0.05 }, (ink) => {
      const left = box.x + (box.w - wide) / 2;
      brush.icon('sword', left + 8, middle, 17, ink);
      brush.text(count, left + 22, middle, FONTS.tile, ink);
      brush.text(unit, left + 24 + numberWide, middle + 1.5, FONTS.about, skin.stuffs.tile.ink);
      if (isOpen) brush.icon('fold', box.x + box.w - 19, middle, 15, ink);
    });
  };

export const drawSheet =
  (title: string): Lent =>
  ({ brush, skin, slab, plateIn }, { box }) => {
    slab(plateIn(box, 20), skin.stuffs.plate, 6);
    brush.text(title, box.x + 14, box.y + 15, FONTS.about, skin.soft);
  };

export interface Row {
  readonly kind: ShooterKind;
  readonly picture: string;
  readonly name: string;
  /** Where there is no room for the level, which the picture shows too. */
  readonly short: string;
  readonly count: string;
  /** Of what the strongest did. */
  readonly share: number;
}
export const drawRow =
  ({ kind, picture, name, short, count, share }: Row): Lent =>
  ({ brush, skin, motion, ring, portrait, plateIn, barIn }, thing, touch) => {
    const { x, y, w, h } = thing.box;
    const { ink } = skin.stuffs.plate;
    const inner = plateIn({ x: x + 1, y: y + 1, w: w - 2, h: h - 2 }, 14);
    if (touch.isHeld) ring({ ...inner, w: inner.w - 4, h: inner.h - 4 });
    const lit = motion.ease(`${thing.id}/lit`, touch.isDown ? 1 : touch.isOver ? 0.5 : 0, 110, 0);
    if (lit > 0) brush.within({ alpha: 0.8 * lit }, () => brush.shape(inner, { face: skin.track }));
    portrait(picture, x + 21, y + h / 2, 36);
    const [left, right] = [x + 43, x + w - 10];
    const isLong = brush.widthOf(name, FONTS.about) + brush.widthOf(count, FONTS.value) + 6 > right - left;
    brush.text(isLong ? short : name, left, y + h / 2 - 7, FONTS.about, skin.soft);
    brush.text(count, right, y + h / 2 - 7, FONTS.value, ink, 'right');
    const bar = (wide: number, face: string) =>
      brush.shape(barIn({ x: left, y: y + h / 2 + 5, w: wide, h: 6 }), { face });
    bar(right - left, skin.track);
    // What did something shows at least a dot.
    if (share > 0) bar(Math.max(6, share * (right - left)), colourOf(kind, skin));
  };
