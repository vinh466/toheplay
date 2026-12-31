// How the things of journey.ts look, drawn with the tools of the painter (paint.ts), which takes this in when it comes.
import type { JourneyFace, Known } from './journey.ts';
import { ENDING, HARBOUR, KNOWN, LAMP, SCOUT } from './journey-where.ts';
import { type Faces, type Kit, middleOf, tileAt } from './paint.ts';
import { BEADS } from './skins.ts';
import { FONTS } from './where.ts';

/** A lamp waits for the one before it, then lights. */
const WAIT_MS = 520;
const LIGHTS_MS = 300;

export function journeyFaces(kit: Kit): Faces<JourneyFace['as']> {
  const { brush, motion, slab, pressed, portrait, plateIn, barIn } = kit;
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

    isle({ name, lamps, isOpen, isPicked }, thing, touch) {
      const { box } = thing;
      const y = box.y + box.h / 2;
      if (isPicked) {
        const around = barIn(box);
        const lit = { ...around, w: around.w + 3.5, h: around.h + 3.5, round: around.round + 3.5 };
        brush.shape(lit, { face: BEADS.ring[0], low: BEADS.ring[1] });
      }
      pressed(thing, barIn(box), isOpen ? 'tile' : 'off', touch, { high: 5, gives: 0.06 }, (ink) => {
        brush.text(name, box.x + 14, y, FONTS.first, ink);
        const from = box.x + 14 + brush.widthOf(name, FONTS.first) + 14;
        if (!isOpen) {
          brush.icon('lock', from, y, 15, ink);
          return;
        }
        lamps.forEach((isLit, i) => {
          // Lit it is a flame, else a small stone: not by colour alone.
          if (isLit) brush.icon('lamp', from + i * 17, y, 18, kit.skin.gold);
          else brush.shape(tileAt(from + i * 17, y, 4), { face: ink, alpha: 0.5 });
        });
      });
    },

    sum({ text }, { box }) {
      slab(barIn(box), plate(), 4);
      const y = box.y + box.h / 2;
      brush.icon('lamp', box.x + 20, y, 21, kit.skin.gold);
      brush.text(text, box.x + 34, y, FONTS.first, plate().ink);
    },

    harbour(_, { box, title = [], lines = [] }) {
      slab(plateIn(box, 26), plate(), 8);
      const { x } = middleOf(box);
      const words = title.length * HARBOUR.name + lines.length * HARBOUR.line;
      let y = box.y + HARBOUR.y + Math.max(0, (box.h - 2 * HARBOUR.y - 66 - words) / 2);
      for (const line of title) {
        brush.text(line, x, y + HARBOUR.name / 2, FONTS.title, plate().ink, 'center');
        y += HARBOUR.name;
      }
      for (const line of lines) {
        brush.text(line, x, y + HARBOUR.line / 2, FONTS.line, kit.skin.soft, 'center');
        y += HARBOUR.line;
      }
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
