// How the things of journey.ts look, drawn with the tools of the painter (paint.ts), which takes this in when it comes.
import { mixed } from './brush.ts';
import type { JourneyFace, Known } from './journey.ts';
import { ENDING, GRADE, HARBOUR, ISLE, KNOWN, LAMP, SCOUT } from './journey-where.ts';
import { type Faces, type Kit, middleOf, tileAt } from './paint.ts';
import { FONTS } from './where.ts';

/** What is written on the sea is white over this, and a lit lamp goes from the one to the other. */
const SEA_INK = '#0b2140';
const FLAME = ['#fff0c4', '#ffb545'] as const;
/** A lamp waits for the one before it, then lights. */
const WAIT_MS = 520;
const LIGHTS_MS = 300;

export function journeyFaces(kit: Kit): Faces<JourneyFace['as']> {
  const { brush, motion, slab, ring, portrait, plateIn, barIn } = kit;
  const plate = () => kit.skin.stuffs.plate;

  /** Who it is, how many, what it is good at and what stops it, from the upper left corner of its place. */
  function known(
    { kind, name, count }: Known,
    at: { x: number; y: number; good: readonly string[]; stops: readonly string[] },
  ): void {
    const { good, stops } = at;
    const lines = good.length + stops.length;
    const high = Math.max(KNOWN.name + lines * KNOWN.line + 2 * KNOWN.y, KNOWN.picture + 4);
    portrait(kind, at.x + KNOWN.picture / 2 - 2, at.y + high / 2, KNOWN.picture);
    const x = at.x + KNOWN.picture + 8;
    let y = at.y + (high - KNOWN.name - lines * KNOWN.line) / 2;
    brush.text(name, x, y + 10, FONTS.first, plate().ink);
    brush.text(`×${count}`, x + brush.widthOf(name, FONTS.first) + 7, y + 10, FONTS.foes, kit.skin.gold);
    y += KNOWN.name;
    for (const line of good) {
      brush.text(line, x, y + 7, FONTS.about, kit.skin.soft);
      y += KNOWN.line;
    }
    for (const line of stops) {
      brush.text(line, x, y + 7, FONTS.about, kit.skin.good);
      y += KNOWN.line;
    }
  }

  return {
    tip(_, { box, lines = [], tail }) {
      const { x, y } = middleOf(box);
      if (tail) slab(tileAt(tail.x, tail.y, 8), plate(), 2);
      slab(plateIn(box, 16), plate(), 4);
      lines.forEach((line, i) => {
        brush.text(line, x, y + (i - (lines.length - 1) / 2) * 18, FONTS.note, plate().ink, 'center');
      });
    },

    scout({ title, foes }, { box, cells = [], lines = [], split }) {
      slab(plateIn(box, 24), plate(), 7);
      brush.text(title, box.x + KNOWN.x + 6, box.y + SCOUT.head / 2 + 1, FONTS.card, plate().ink);
      foes.forEach((who, i) => {
        const cell = cells[i];
        if (cell) known(who, cell);
      });
      lines.forEach((line, i) => {
        const under = box.h - SCOUT.past - (lines.length - i - 0.5) * KNOWN.line;
        const beside = SCOUT.head / 2 + 2 + (i - (lines.length - 1) / 2) * KNOWN.line;
        const [x, y] = split === undefined ? [KNOWN.x + 6, under] : [split, beside];
        brush.text(line, box.x + x, box.y + y, FONTS.about, kit.skin.soft);
      });
    },

    // Written on the sea itself, with a dark breath behind it, for mist or land may lie there.
    isle({ name, lamps, isOpen, isPicked }, thing, touch) {
      const { id, box, isQuiet } = thing;
      const { x } = middleOf(box);
      const font = isPicked ? FONTS.card : FONTS.first;
      const [high, low] = [box.y + ISLE.name / 2, box.y + ISLE.name + ISLE.lamps / 2];
      const over = motion.ease(`${id}/over`, touch.isOver || touch.isHeld ? 1 : 0, 110, 0);
      const down = motion.spring(`${id}/down`, touch.isDown ? 1 : 0);
      const size = motion.calm ? 1 : 1 + 0.05 * over - 0.05 * down;
      const seen = isQuiet ? over : 0.88 + 0.12 * (isPicked ? 1 : over);
      brush.within({ size, about: middleOf(box), alpha: seen }, () => {
        const long = brush.widthOf(name, font);
        const behind = { x, y: high + 1, w: long / 2, h: ISLE.name / 2 - 3, round: ISLE.name / 2 - 3 };
        brush.shadow(behind, SEA_INK, 0.62, 13, 0);
        if (touch.isHeld) brush.outline({ ...behind, w: long / 2 + 7, h: ISLE.name / 2 + 1, round: 11 }, '#ffffff', 2);
        brush.text(name, x, high + 1.2, font, SEA_INK, 'center');
        brush.text(name, x, high, font, '#ffffff', 'center');
        if (!isOpen) {
          brush.icon('lock', x, low, 13, '#ffffff');
          return;
        }
        lamps.forEach((isLit, i) => {
          const at = { x: x + (i - (lamps.length - 1) / 2) * ISLE.apart, y: low, w: 4, h: 4, round: 4 };
          if (isLit) {
            // A small light with its glow; one that is not lit is an empty ring: not by colour alone.
            brush.shadow(at, FLAME[1], 0.95, 9, 0);
            brush.shape(at, { face: FLAME[0], low: FLAME[1] });
          } else brush.outline({ ...at, w: 3.4, h: 3.4, round: 3.4 }, '#e4eef8', 1.4);
        });
      });
    },

    sum({ text }, { box }) {
      slab(barIn(box), plate(), 4);
      const y = box.y + box.h / 2;
      brush.icon('lamp', box.x + 20, y, 21, kit.skin.gold);
      brush.text(text, box.x + 34, y, FONTS.first, plate().ink);
    },

    harbour(_, { box, title = [], lines = [], about = [], split = box.w, parts = {} }) {
      slab(plateIn(box, 26), plate(), 8);
      const x = box.x + split / 2;
      let y = box.y + (parts.line ?? 0);
      for (const line of title) {
        brush.text(line, x, y + HARBOUR.name / 2, FONTS.title, plate().ink, 'center');
        y += HARBOUR.name;
      }
      for (const line of lines) {
        brush.text(line, x, y + HARBOUR.line / 2, FONTS.line, kit.skin.soft, 'center');
        y += HARBOUR.line;
      }
      about.forEach((line, i) => {
        const at = box.y + (parts.about ?? 0) + (i + 0.5) * GRADE.line;
        brush.text(line, x, at, FONTS.about, kit.skin.soft, 'center');
      });
    },

    shut(_, { box, lines = [] }) {
      const { x, y } = middleOf(box);
      lines.forEach((line, i) => {
        brush.text(line, x, y + (i - (lines.length - 1) / 2) * HARBOUR.line, FONTS.line, kit.skin.soft, 'center');
      });
    },

    // All lie in one soft hollow, and a smooth stone lies on the chosen one. It glides to the next.
    grade({ text, at, of, chosen }, { id, box }, touch) {
      const { off, tile } = kit.skin.stuffs;
      const stone = (place: number) =>
        barIn({ x: box.x + place * box.w + 3, y: box.y + 3, w: box.w - 6, h: box.h - 6 });
      const down = motion.spring(`${id}/down`, touch.isDown ? 1 : 0);
      const over = motion.ease(`${id}/over`, touch.isOver && !touch.isDown && at !== chosen ? 1 : 0, 110, 0);
      const on = motion.ease(`${id}/on`, at === chosen ? 1 : 0, 150);
      // The first of them draws what is under all.
      if (at === 0) {
        slab(barIn({ ...box, w: box.w * of }), off, 0);
        slab(stone(motion.ease('grade/at', chosen, 150)), tile, 3);
      }
      const size = motion.calm ? 1 : 1 - 0.06 * down + 0.04 * over;
      brush.within({ size, about: middleOf(box) }, () => {
        if (touch.isHeld) ring(stone(0));
        const { x, y } = middleOf(box);
        brush.text(text, x, y, FONTS.first, mixed(off.ink, tile.ink, on), 'center');
      });
    },

    ending({ about }, { box, title = [], lines = [], split }) {
      slab(plateIn(box, 28), plate(), 9);
      const x = box.x + (split ?? box.w) / 2;
      let y = box.y + ENDING.y;
      for (const line of title) {
        brush.text(line, x, y + ENDING.title / 2, FONTS.title, plate().ink, 'center');
        y += ENDING.title;
      }
      for (const line of lines) {
        brush.text(line, x, y + ENDING.line / 2, FONTS.line, kit.skin.soft, 'center');
        y += ENDING.line;
      }
      if (about) brush.text(about, box.x + ENDING.x, y + 14, FONTS.about, kit.skin.soft);
    },

    lamp({ isLit, order }, { id, box, lines = [] }) {
      const x = box.x + box.w / 2;
      const y = box.y + LAMP.radius + 2;
      const waited = isLit && motion.ease(`${id}/wait`, 1, WAIT_MS * (order + 1), 0) > 0.9;
      const light = motion.ease(`${id}/lit`, waited ? 1 : 0, LIGHTS_MS, 0);
      const { off, next } = kit.skin.stuffs;
      slab(tileAt(x, y, LAMP.radius), off, 0);
      brush.icon('lamp', x, y, 26, off.ink);
      if (light > 0) {
        // It grows out of the dark one, a little larger for a moment.
        const size = motion.calm ? 1 : 0.7 + 0.3 * light + 0.12 * Math.sin(Math.PI * light);
        brush.within({ alpha: light, size, about: { x, y } }, () => {
          slab(tileAt(x, y, LAMP.radius), next, 6);
          brush.icon('lamp', x, y, 32, next.ink);
        });
      }
      lines.forEach((line, i) => {
        const ink = isLit ? plate().ink : kit.skin.soft;
        brush.text(line, x, box.y + 2 * LAMP.radius + 8 + LAMP.line * (i + 0.5), FONTS.about, ink, 'center');
      });
    },

    known({ who }, { cells = [] }) {
      const [cell] = cells;
      if (cell) known(who, cell);
    },
  };
}
