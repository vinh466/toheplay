// How the settings look, drawn with the tools of the painter (paint.ts), which takes this in when it comes.
import { type Faces, type Kit, middleOf } from './paint.ts';
import { ROW_PAD } from './settings-where.ts';
import { FONTS } from './where.ts';

export function settingsFaces(kit: Kit): Faces<'sheet' | 'row'> {
  const { brush, motion, slab, ring, pressed, plateIn, barIn } = kit;
  const plate = () => kit.skin.stuffs.plate;
  return {
    sheet({ title }, { box }) {
      slab(plateIn(box, 24), plate(), 8);
      brush.text(title, box.x + 64, box.y + 32, FONTS.title, plate().ink);
    },

    row({ name, value }, thing, touch) {
      const { box, title = [name], lines = [], press } = thing;
      const { ink } = plate();
      const lit = motion.ease(`${thing.id}/lit`, press === 'on' && touch.isOver ? 1 : 0, 110, 0);
      const inner = plateIn({ x: box.x + 2, y: box.y + 2, w: box.w - 4, h: box.h - 4 }, 16);
      if (touch.isHeld) ring({ ...inner, w: inner.w - 4, h: inner.h - 4 });
      if (lit > 0) brush.within({ alpha: 0.5 * lit }, () => brush.shape(inner, { face: kit.skin.track }));
      const y = box.y + box.h / 2;
      const heads = title.length * ROW_PAD.name;
      const high = heads + lines.length * ROW_PAD.line;
      title.forEach((line, i) => {
        brush.text(line, box.x + ROW_PAD.x, y - high / 2 + 10 + i * ROW_PAD.name, FONTS.row, ink);
      });
      lines.forEach((line, i) => {
        brush.text(line, box.x + ROW_PAD.x, y - high / 2 + heads + 8 + i * ROW_PAD.line, FONTS.about, kit.skin.soft);
      });
      const wide = brush.widthOf(value, FONTS.value) + ROW_PAD.value;
      const at = { x: box.x + box.w - ROW_PAD.x - wide, y: y - 16, w: wide, h: 32 };
      const own = { ...touch, isHeld: false };
      pressed({ ...thing, box: at }, barIn(at), 'tile', own, { high: 4, gives: 0.07 }, (tint) => {
        brush.text(value, at.x + wide / 2, y, FONTS.value, tint, 'center');
      });
    },
  };
}
