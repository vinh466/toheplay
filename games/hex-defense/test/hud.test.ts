import { contrastRatio } from '@toheplay/ui/contrast';
import { describe, expect, it } from 'vitest';
import { settings } from '../client/hud/screens.ts';
import { SKINS, type Tone, VEIL } from '../client/hud/skins.ts';
import { foesOf, pause, playing, type Seen, type Thing } from '../client/hud/what.ts';
import {
  type Box,
  COUNT,
  FINGER,
  FOE,
  FONTS,
  type Glass,
  MORE,
  measureOf,
  type Placed,
  ROW_PAD,
  roomFor,
  stand,
  type WidthOf,
} from '../client/hud/where.ts';
import { SETTING_IDS, SETTINGS } from '../client/settings/list.ts';
import { createSettings, readSettings } from '../client/settings/store.ts';
import { copyFor } from '../client/ui/copy.ts';

/** A little wider than the typeface is, so what fits here fits there. */
const widthOf: WidthOf = (text, { size, isBold }) => text.length * size * (isBold ? 0.62 : 0.56);
const copy = copyFor('vi');
const none = { top: 0, right: 0, bottom: 0, left: 0 };
const notch = { top: 47, right: 0, bottom: 34, left: 0 };
const side = { top: 0, right: 47, bottom: 21, left: 47 };

/** Glasses that people have: phones, small and set to show much, held both ways; a tablet; computers. */
const GLASSES = [
  [320, 568, true, none],
  [320, 568, true, notch],
  [360, 640, true, none],
  [360, 740, true, none],
  [412, 763, true, none],
  [412, 763, true, notch],
  [640, 1186, true, none],
  [390, 844, true, notch],
  [484, 1070, true, none],
  [568, 320, true, none],
  [667, 300, true, side],
  [740, 285, true, none],
  [740, 360, true, none],
  [844, 390, true, side],
  [500, 500, false, none],
  [700, 700, false, none],
  [768, 1024, true, none],
  [820, 1180, true, none],
  [1180, 820, true, none],
  [1024, 600, false, none],
  [1280, 760, false, none],
  [1366, 700, false, none],
  [1920, 1000, false, none],
] as const;

const FIRST: Seen = {
  lives: 20,
  gold: 220,
  wave: 0,
  waves: 8,
  phase: 'ready',
  speed: 1,
  hourOf: () => 'day',
  coming: [{ enemy: 'walker', count: 8 }],
  isStill: false,
  note: '',
  view: { isWhole: true, isNearest: false, hasHome: false, isSettled: true },
  mapRatio: 1.4,
};
const all = ['walker', 'runner', 'brute', 'shell'] as const;
const near = { isWhole: false, isNearest: false, hasHome: true, isSettled: false };
const STATES: Readonly<Record<string, Seen>> = {
  'the start': FIRST,
  'everyone comes next, seen from near': {
    ...FIRST,
    gold: 12_345,
    wave: 29,
    waves: 40,
    coming: all.map((enemy) => ({ enemy, count: 24 })),
    view: near,
  },
  'a wave with a danger out of sight': {
    ...FIRST,
    phase: 'wave',
    wave: 3,
    view: near,
    note: copy.pickCell,
    danger: { x: -400, y: 3000 },
  },
  'the danger is under what is next': {
    ...FIRST,
    phase: 'wave',
    wave: 3,
    view: near,
    danger: { x: 4000, y: 4000 },
  },
  'a chosen cell': { ...FIRST, panel: 132, view: near, note: copy.slowed },
  'still, to look': { ...FIRST, isStill: true, note: copy.pause.still, view: near, mapRatio: 0.4 },
};

const store = createSettings(readSettings(undefined), 'first', 'touch');
const own = createSettings(readSettings(undefined), 'first', 'touch');
for (const id of SETTING_IDS) own.choose(id, SETTINGS[id].base, 'map');
const resting = { wave: 30, waves: 40, isMuted: false, isSure: true };
const LISTS: Readonly<Record<string, readonly Thing[]>> = {
  ...Object.fromEntries(Object.entries(STATES).map(([name, seen]) => [name, playing(seen, copy)])),
  'the pause': pause(resting, copy),
  'the settings': settings(store, 'all', copy),
  'the settings, each for this map, in English': settings(own, 'map', copyFor('en')),
};

const apart = (a: Box, b: Box) =>
  a.x + a.w <= b.x + 0.01 || b.x + b.w <= a.x + 0.01 || a.y + a.h <= b.y + 0.01 || b.y + b.h <= a.y + 0.01;
const inside = (a: Box, b: Box) =>
  a.x >= b.x - 0.01 && a.y >= b.y - 0.01 && a.x + a.w <= b.x + b.w + 0.01 && a.y + a.h <= b.y + b.h + 0.01;
/** Things that lie on another on purpose. */
const isGround = ({ place, face }: Placed) =>
  place === 'ground' || place === 'sheet' || place === 'head' || face.as === 'coming';

function faults(placed: readonly Placed[], glass: Glass): string[] {
  const { width, height, insets, measure } = glass;
  const safe = {
    x: insets.left / measure,
    y: insets.top / measure,
    w: (width - insets.left - insets.right) / measure,
    h: (height - insets.top - insets.bottom) / measure,
  };
  const found: string[] = [];
  const things = placed.filter(({ place }) => place !== 'ground');
  for (const { id, box, hit, press } of things) {
    if (!inside(box, safe)) found.push(`${id} is off the glass`);
    if (press && Math.min(hit.w, hit.h) * measure < FINGER - 0.01) found.push(`${id} is too small for a finger`);
  }
  const tops = things.filter((thing) => !isGround(thing));
  tops.forEach((a, i) => {
    for (const b of tops.slice(i + 1)) {
      if (a.isHex && b.isHex) continue;
      if (!apart(a.press ? a.hit : a.box, b.press ? b.hit : b.box)) found.push(`${a.id} lies on ${b.id}`);
    }
  });
  // A row's words end before its value, and before the next row.
  for (const { id, face, title = [], lines = [], box } of things) {
    if (face.as !== 'row') continue;
    const value = widthOf(face.value, FONTS.value) + ROW_PAD.value;
    const name = Math.max(...title.map((line) => widthOf(line, FONTS.row)));
    if (name + value + 2 * ROW_PAD.x > box.w) found.push(`${id}: its name runs under its value`);
    if (title.length * ROW_PAD.name + lines.length * ROW_PAD.line > box.h) found.push(`${id}: more words than room`);
  }
  // Those who come next, with their counts, end before the plate does, and before the button beside them.
  for (const { face, row, box } of things) {
    if (face.as !== 'coming' || !row) continue;
    const { x, y, pitch, most } = row;
    const across = Math.min(face.foes.length, most) - 1;
    const end =
      x + across * pitch + COUNT + Math.max(...face.foes.map(({ count }) => widthOf(`×${count}`, FONTS.foes)));
    const rows = Math.ceil(face.foes.length / most);
    const who = { x: x - FOE / 2, y: y - FOE / 2, w: end - x + FOE / 2, h: FOE * rows };
    const button = things.find((thing) => thing.face.as === 'button');
    if (!inside(who, box)) found.push('those who come do not fit their plate');
    if (button && !apart(who, button.box)) found.push('those who come are under the button');
  }
  return found;
}

describe('where the HUD stands', () => {
  for (const [name, list] of Object.entries(LISTS))
    for (const [width, height, isTouch, insets] of GLASSES)
      it(`${name}, on ${width} × ${height}: nothing on another, nothing off the glass`, () => {
        for (const size of ['small', 'auto', 'large'] as const) {
          const glass = { width, height, insets, measure: measureOf(width, height, isTouch, size) };
          const placed = stand(list, { glass, widthOf, copy, pages: new Map() });
          expect({ size, faults: faults(placed, glass) }).toEqual({ size, faults: [] });
        }
      });

  it('shows everything that is on the list, but what is gone and what is folded away', () => {
    for (const list of Object.values(LISTS)) {
      const glass = { width: 390, height: 844, insets: notch, measure: 1 };
      const placed = stand(list, { glass, widthOf, copy, pages: new Map() });
      const seen = list.filter((thing) => !thing.isGone).map(({ id }) => id);
      expect(placed.map(({ id }) => id).sort()).toEqual(seen.sort());
    }
  });

  it('keeps a button where it is while its neighbours come and go', () => {
    const glass = { width: 390, height: 844, insets: none, measure: 1 };
    const at = (seen: Seen) =>
      stand(playing(seen, copy), { glass, widthOf, copy, pages: new Map() }).find(({ id }) => id === 'nearer')?.box;
    const view = { isWhole: true, isNearest: false, hasHome: false, isSettled: false };
    expect(at({ ...FIRST, view })).toEqual(at(FIRST));
    expect(at({ ...FIRST, view: { ...view, isWhole: false } })).toEqual(at(FIRST));
    expect(at({ ...FIRST, panel: 120 })).toEqual(at(FIRST));
  });

  it('folds what there is no room for behind one tile, which turns to it', () => {
    const list: Thing[] = Array.from({ length: 9 }, (_, i) => ({
      id: `k${i}`,
      place: 'people',
      face: { as: 'tile', tone: 'tile', text: String(i) },
      press: 'on',
    }));
    const glass = { width: 360, height: 640, insets: none, measure: 1 };
    const shown = (page: number) =>
      stand(list, { glass, widthOf, copy, pages: new Map([[`${MORE}people`, page]]) }).map(({ id }) => id);
    expect(shown(0)[0]).toBe('k0');
    expect(shown(0).at(-1)).toBe(`${MORE}people`);
    const seen = new Set([0, 1, 2, 3].flatMap(shown));
    for (const { id } of list) expect(seen).toContain(id);
    expect(shown(0).length).toBeLessThan(9);
  });

  it('grows with a phone that shows much on its glass, and by the setting', () => {
    expect(measureOf(390, 844, true, 'auto')).toBe(1);
    expect(measureOf(484, 1070, true, 'auto')).toBe(1.21);
    expect(measureOf(1070, 484, true, 'auto')).toBe(1.21);
    expect(measureOf(390, 844, true, 'large')).toBe(1.2);
    expect(measureOf(1366, 700, false, 'auto')).toBe(1);
  });

  it('leaves the land the larger part of the glass', () => {
    for (const [width, height, isTouch, insets] of GLASSES) {
      const measure = measureOf(width, height, isTouch, 'auto');
      const room = roomFor({ width, height, insets, measure });
      const share = ((width - room.left - room.right) * (height - room.top - room.bottom)) / (width * height);
      expect({ width, height, isEnough: share > (height < 320 ? 0.35 : 0.4) }).toEqual({
        width,
        height,
        isEnough: true,
      });
    }
  });
});

/** How much of the glass the HUD hides, counted point by point. */
function hidden(list: readonly Thing[], glass: Glass): number {
  const boxes = stand(list, { glass, widthOf, copy, pages: new Map() });
  const [w, h] = [glass.width / glass.measure, glass.height / glass.measure];
  let count = 0;
  for (let y = 1; y < h; y += 2)
    for (let x = 1; x < w; x += 2)
      if (
        boxes.some(({ box, isHex }) => {
          const [across, down] = [(x - box.x) / box.w, (y - box.y) / box.h];
          if (across < 0 || across > 1 || down < 0 || down > 1) return false;
          // A hexagon on its tip has its upper and lower quarter cut to a point.
          return !isHex || Math.abs(across - 0.5) <= 2 * Math.min(down, 1 - down);
        })
      )
        count += 1;
  return (count * 4) / (w * h);
}

describe("how much of the land the HUD hides on the owner's phone", () => {
  const glass = { width: 412, height: 763, insets: none, measure: measureOf(412, 763, true, 'auto') };
  it('a fifth before a wave at most, and a quarter and a bit with all there can be', () => {
    const before = { ...FIRST, mapRatio: 0.4, view: { ...near, isSettled: true } };
    const share = (more: Partial<Seen>) => hidden(playing({ ...before, ...more }, copy), glass);
    expect(share({})).toBeLessThanOrEqual(0.2);
    // Until the first tower stands a line says what to do.
    expect(share({ note: copy.pickCell })).toBeLessThanOrEqual(0.22);
    // An enemy by the keep and those who come next are never there together.
    const everyone = all.map((enemy) => ({ enemy, count: 24 }));
    expect(share({ coming: everyone, wave: 29, waves: 40, gold: 12_345 })).toBeLessThanOrEqual(0.26);
    const danger = { x: 0, y: 380 };
    expect(share({ phase: 'wave', wave: 3, danger, note: copy.waveOn(3) })).toBeLessThanOrEqual(0.26);
  });
});

describe('what the HUD says', () => {
  it('counts everyone who comes, each kind once', () => {
    const groups = [
      { enemy: 'runner', count: 3 },
      { enemy: 'walker', count: 2 },
      { enemy: 'runner', count: 4 },
    ] as const;
    expect(foesOf(groups)).toEqual([
      { kind: 'runner', count: 7 },
      { kind: 'walker', count: 2 },
    ]);
  });

  it('names everything that can be pressed, in both languages', () => {
    for (const language of ['vi', 'en'] as const) {
      const words = copyFor(language);
      const lists = [
        ...Object.values(STATES).map((seen) => playing(seen, words)),
        pause(resting, words),
        settings(store, 'map', words),
      ];
      for (const { id, press, says } of lists.flat()) if (press) expect({ id, says }).not.toEqual({ id, says: '' });
      for (const list of lists) expect(new Set(list.map(({ id }) => id)).size).toBe(list.length);
    }
  });

  it('shows of a long game the waves around this one', () => {
    const beads = (wave: number, phase: Seen['phase']) => {
      const face = playing({ ...FIRST, wave, waves: 40, phase }, copy).find(({ id }) => id === 'waves')?.face;
      return face?.as === 'waves' ? face.beads.map(({ is }) => is) : [];
    };
    expect(beads(0, 'ready').slice(0, 2)).toEqual(['next', 'to-come']);
    expect(beads(20, 'wave').filter((is) => is === 'now')).toHaveLength(1);
    expect(beads(40, 'ready')).toEqual(Array(10).fill('done'));
  });
});

/** What a colour looks like that covers so much of another. */
function on(colour: string, alpha: number, under: string): string {
  const parts = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
  const below = parts(under);
  return `#${parts(colour)
    .map((part, i) =>
      Math.round(part * alpha + (below[i] ?? 0) * (1 - alpha))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

describe('the palettes', () => {
  /** The worst that a word meets, whatever land shows through. */
  const least = (ink: string, faces: readonly string[], alpha: number) =>
    Math.min(
      ...['#ffffff', '#000000'].flatMap((land) => faces.map((face) => contrastRatio(ink, on(face, alpha, land)))),
    );

  for (const [name, skin] of Object.entries(SKINS))
    it(`${name}: words stand out by 4.5 to 1 from all they are on`, () => {
      const found: Record<string, number> = {};
      for (const tone of Object.keys(skin.stuffs) as Tone[]) {
        const { face, low, alpha, ink } = skin.stuffs[tone];
        found[tone] = least(ink, [face, low], alpha);
      }
      const { face, low, alpha } = skin.stuffs.plate;
      for (const ink of ['soft', 'gold', 'bad'] as const) found[ink] = least(skin[ink], [face, low], alpha);
      for (const [what, ratio] of Object.entries(found))
        expect({ what, isEnough: ratio >= 4.5 }).toEqual({ what, isEnough: true });
    });

  it('and from the veil', () => {
    for (const ink of [VEIL.ink, VEIL.soft]) expect(least(ink, [VEIL.colour], VEIL.alpha)).toBeGreaterThanOrEqual(4.5);
  });
});
