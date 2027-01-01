import { contrastRatio } from '@toheplay/ui/contrast';
import { describe, expect, it } from 'vitest';
import { bossOf, leaderOf } from '../client/hud/boss.ts';
import { createFigures } from '../client/hud/figures.ts';
import { settings } from '../client/hud/screens.ts';
import { PLACE_SETTINGS } from '../client/hud/settings-where.ts';
import { SKINS, type Tone, VEIL } from '../client/hud/skins.ts';
import { foesOf, pause, playing, type Seen, type Thing } from '../client/hud/what.ts';
import { type Glass, MORE, measureOf, roomFor, stand } from '../client/hud/where.ts';
import { SETTING_IDS, SETTINGS } from '../client/settings/list.ts';
import { createSettings, readSettings } from '../client/settings/store.ts';
import { copyFor } from '../client/ui/copy.ts';
import { FIRST_LEVEL, LEVELS, levelById } from '../content/levels.ts';
import { entryOf } from '../rules/entry.ts';
import { type Foe, newGame, type State } from '../rules/game.ts';
import { UNIT } from '../rules/hex.ts';
import type { Level } from '../rules/level.ts';
import { inTheThick } from './bot.ts';
import { faults, GLASSES, none, notch, widthOf } from './standing.ts';

const copy = copyFor('vi');
const of = (glass: Glass) => ({ glass, widthOf, copy, placers: [PLACE_SETTINGS] });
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
  'the last wave of a chapter, with a boss and all the rest': {
    ...{ ...FIRST, wave: 9, waves: 10, view: near },
    coming: [...all.map((enemy) => ({ enemy, count: 64 })), { enemy: 'boulder', count: 1 }],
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
  'a boss is here, and there is something to say and to look at': {
    ...{ ...FIRST, phase: 'wave', wave: 10, waves: 10, view: near, note: copy.waveOn(10) },
    ...{ danger: { x: -400, y: 3000 }, boss: { kind: 'mother', left: 0.4, marks: [0.25, 0.5, 0.75] } },
  },
  'the coming wave, told in full': { ...FIRST, isLooking: true, view: near, note: copy.slowed },
  'still, to look': { ...FIRST, isStill: true, note: copy.pause.still, view: near, mapRatio: 0.4 },
};

const store = createSettings(readSettings(undefined), 'first', 'touch');
const own = createSettings(readSettings(undefined), 'first', 'touch');
for (const id of SETTING_IDS) own.choose(id, SETTINGS[id].base, 'map');
const resting = { wave: 30, waves: 40, isMuted: false, isSure: true };
const LISTS: Readonly<Record<string, readonly Thing[]>> = {
  ...Object.fromEntries(Object.entries(STATES).map(([name, seen]) => [name, playing(seen, copy)])),
  'the pause': pause(resting, copy),
  'the settings': settings(store, 'all', copy, 60),
  'the settings, each for this map, in English': settings(own, 'map', copyFor('en'), 60),
};

describe('where the HUD stands', () => {
  for (const [name, list] of Object.entries(LISTS))
    for (const [width, height, isTouch, insets] of GLASSES)
      it(`${name}, on ${width} × ${height}: nothing on another, nothing off the glass`, () => {
        for (const size of ['small', 'auto', 'large'] as const) {
          const glass = { width, height, insets, measure: measureOf(width, height, isTouch, size) };
          const placed = stand(list, { ...of(glass), pages: new Map() });
          expect({ size, faults: faults(placed, glass) }).toEqual({ size, faults: [] });
        }
      });

  it('shows every setting on some page, which its last row turns to', () => {
    const list = settings(store, 'all', copy, 60);
    for (const [width, height, isTouch, insets] of GLASSES)
      for (const size of ['small', 'auto', 'large'] as const) {
        const glass = { width, height, insets, measure: measureOf(width, height, isTouch, size) };
        const on = (page: number) => stand(list, { ...of(glass), pages: new Map([[`${MORE}row`, page]]) });
        const seen = new Set<string>();
        for (let page = 0; page < list.length; page++) {
          expect({ width, height, size, page, faults: faults(on(page), glass) }).toMatchObject({ faults: [] });
          for (const { id } of on(page)) seen.add(id);
        }
        expect({ width, height, size, missing: list.filter(({ id }) => !seen.has(id)) }).toMatchObject({ missing: [] });
      }
  });

  it('keeps the sign of danger on a glass that is too low for a line and a sign', () => {
    const glass = { width: 360, height: 286, insets: none, measure: 1 };
    const seen = { ...FIRST, phase: 'wave', wave: 3, note: copy.simpler, danger: { x: 180, y: 3000 } } as const;
    const box = stand(playing(seen, copy), { ...of(glass), pages: new Map() }).find(({ id }) => id === 'danger')?.box;
    expect(box && box.y + box.h).toBeLessThanOrEqual(286);
    expect(box?.y).toBeGreaterThanOrEqual(0);
  });

  it('shows everything that is on the list, but what is gone and what is folded away', () => {
    for (const list of Object.values(LISTS)) {
      const glass = { width: 390, height: 844, insets: notch, measure: 1 };
      const placed = stand(list, { ...of(glass), pages: new Map() });
      const seen = list.filter((thing) => !thing.isGone).map(({ id }) => id);
      expect(placed.map(({ id }) => id).sort()).toEqual(seen.sort());
    }
  });

  it('keeps a button where it is while its neighbours come and go', () => {
    const glass = { width: 390, height: 844, insets: none, measure: 1 };
    const at = (seen: Seen) =>
      stand(playing(seen, copy), { ...of(glass), pages: new Map() }).find(({ id }) => id === 'nearer')?.box;
    const view = { isWhole: true, isNearest: false, hasHome: false, isSettled: false };
    expect(at({ ...FIRST, view })).toEqual(at(FIRST));
    expect(at({ ...FIRST, view: { ...view, isWhole: false } })).toEqual(at(FIRST));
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
      stand(list, { ...of(glass), pages: new Map([[`${MORE}people`, page]]) }).map(({ id }) => id);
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
  const boxes = stand(list, { ...of(glass), pages: new Map() });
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
    const boss = { kind: 'mother', left: 0.6, marks: [0.25, 0.5, 0.75] } as const;
    expect(share({ phase: 'wave', wave: 10, danger, note: copy.waveOn(10), boss })).toBeLessThanOrEqual(0.26);
  });
});

describe('and how much with the figures of the towers', () => {
  const glass = { width: 412, height: 763, insets: none, measure: measureOf(412, 763, true, 'auto') };
  /** Seen from near, with the small map: the most there is at once. */
  const share = (after: number, how: 'small' | 'open' | 'after' | 'off') => {
    const state = inTheThick(FIRST_LEVEL, 12, 6, after);
    const { phase, wave } = state;
    const seen = { ...FIRST, mapRatio: 0.4, wave, phase, view: { ...near, isSettled: true } };
    const figures = createFigures({ me: 0, copy, isHeld: () => false });
    return hidden(figures.with(playing(seen, copy), state, how, undefined), glass);
  };
  it('little until one asks for the list', () => {
    const [running, resting] = [400, 100_000];
    // The base: the meter while a wave runs; between two waves also a line about the last one.
    expect(share(running, 'small') - share(running, 'off')).toBeLessThanOrEqual(0.015);
    expect(share(resting, 'small') - share(resting, 'off')).toBeLessThanOrEqual(0.035);
    expect(share(resting, 'small')).toBeLessThanOrEqual(0.235);
    expect(share(running, 'open')).toBeLessThanOrEqual(0.33);
    // Then one builds, and the list does not stand in the way by itself.
    expect(share(resting, 'open')).toBe(share(resting, 'small'));
  });
});

describe('the bar of a boss', () => {
  const level = levelById('mong-ngua') as Level;
  const last = level.waves.length;
  const inLast = (): State => ({ ...newGame(level), phase: 'wave', wave: last });
  const mother: Foe = {
    ...{ id: 1, kind: 'mother', road: 0, distance: UNIT, health: 100, maxHealth: 400, moved: 0, slow: 0 },
  };

  const barOf = (state: State) =>
    playing({ ...FIRST, phase: 'wave', boss: bossOf(state, level) }, copy).find(({ id }) => id === 'boss');

  it('has its place from the start of its wave, and is seen while its boss is here', () => {
    expect(bossOf({ ...inLast(), wave: last - 1 }, level)).toBeUndefined();
    expect(bossOf({ ...inLast(), phase: 'ready' }, level)).toBeUndefined();
    expect(bossOf(inLast(), level)).toMatchObject({ kind: 'mother', left: 0 });
    expect(bossOf({ ...inLast(), foes: [mother] }, level)).toMatchObject({ kind: 'mother', left: 0.25 });
    const bar = (health: number) => barOf({ ...inLast(), foes: [{ ...mother, health }] });
    expect(barOf(inLast())?.isGone).toBe(true);
    expect(bar(100)).toMatchObject({ isGone: false, says: 'Mẹ Nhầy, còn 25 phần trăm máu' });
    expect(bar(1), 'who stands is never said to have nothing left').toMatchObject({
      ...{ isGone: false, says: 'Mẹ Nhầy, còn 5 phần trăm máu' },
    });
  });

  it('marks where something happens', () => {
    expect(barOf(inLast())?.face).toMatchObject({ marks: [0.25, 0.5, 0.75] });
    const foes = [{ ...mother, kind: 'boulder' } as const];
    expect(barOf({ ...inLast(), foes })?.face).toMatchObject({ kind: 'boulder', marks: [0.5] });
  });

  it('is told before the wave by the name of its boss', () => {
    const title = (wave: number) => {
      const coming = level.waves[wave - 1]?.groups ?? [];
      const seen = { ...FIRST, wave: wave - 1, coming, leaderOf: (n: number) => leaderOf(level, n) };
      const face = playing(seen, copy).find(({ id }) => id === 'coming')?.face;
      return face?.as === 'coming' ? face.title : '';
    };
    expect(title(last)).toBe(`Đợt ${last} · Mẹ Nhầy`);
    expect(title(last - 1)).toBe(`Đợt ${last - 1}`);
  });
});

describe('the gates of a wave that comes', () => {
  const seenOf = (level: Level, wave: number): Seen => ({
    ...{ ...FIRST, wave: wave - 1, waves: level.waves.length, coming: level.waves[wave - 1]?.groups ?? [] },
    entryOf: (n) => entryOf(level, n),
    leaderOf: (n) => leaderOf(level, n),
  });
  const cardOf = (seen: Seen, locale: 'vi' | 'en') => {
    const card = playing(seen, copyFor(locale)).find(({ id }) => id === 'coming');
    if (card?.face.as !== 'coming') throw new Error('no card');
    return { title: card.face.title, says: card.says };
  };
  /** The same level with a wave through these gates. */
  const through = (level: Level, ...gates: number[]): Level => ({
    ...level,
    waves: [
      { groups: gates.map((gate) => ({ enemy: 'walker', count: 2, gap: 9, after: 0, gate })), health: 9, reward: 0 },
    ],
  });
  const [two, three] = ['nga-ba', 'song-cau'].map((id) => levelById(id) as Level) as [Level, Level];

  it('have room in the name of every wave there is, beside those who come and the button, in both languages', () => {
    const found: string[] = [];
    const past = {
      vi: 'Đợt 5: tháp đánh 2154, không con nào lọt',
      en: 'Wave 5: towers dealt 2154, no one got through',
    };
    for (const level of LEVELS)
      for (let wave = 1; wave <= level.waves.length; wave++)
        for (const locale of ['vi', 'en'] as const)
          for (const isTold of [false, true]) {
            const list = playing({ ...seenOf(level, wave), view: near }, copyFor(locale)).map((thing) =>
              isTold && thing.face.as === 'coming' ? { ...thing, face: { ...thing.face, past: past[locale] } } : thing,
            );
            for (const [width, height, isTouch, insets] of GLASSES)
              for (const size of ['small', 'auto', 'large'] as const) {
                const glass = { width, height, insets, measure: measureOf(width, height, isTouch, size) };
                for (const fault of faults(stand(list, { ...of(glass), pages: new Map() }), glass))
                  found.push(`${level.id} ${wave}, ${locale}, ${width} × ${height}, ${size}: ${fault}`);
              }
          }
    expect(found).toEqual([]);
  });

  it('are called as one sees them, from the left to the right, in both languages', () => {
    const across = ({ map }: Level) => map.gates.map(({ q, r }) => q + r / 2);
    for (const level of [two, three]) expect(across(level)).toEqual(across(level).toSorted((a, b) => a - b));
    const titles = (level: Level, ...gates: number[]) =>
      (['vi', 'en'] as const).map((locale) => cardOf(seenOf(through(level, ...gates), 1), locale).title);
    expect(titles(two, 0)).toEqual(['Đợt 1 · cổng trái', 'Wave 1 · left gate']);
    expect(titles(two, 1)).toEqual(['Đợt 1 · cổng phải', 'Wave 1 · right gate']);
    expect(titles(two, 1, 0)).toEqual(['Đợt 1 · mọi cổng', 'Wave 1 · all gates']);
    expect(titles(three, 1)).toEqual(['Đợt 1 · cổng giữa', 'Wave 1 · middle gate']);
    expect(titles(three, 2, 0)).toEqual(['Đợt 1 · cổng trái và phải', 'Wave 1 · left and right gates']);
    // By where they stand, whatever their order in the file.
    const turned = { ...three, map: { ...three.map, gates: three.map.gates.toReversed() } };
    expect(titles(turned, 0)).toEqual(['Đợt 1 · cổng phải', 'Wave 1 · right gate']);
  });

  it('are always said, and written where no boss or nightfall is', () => {
    const led = { ...seenOf(through(two, 0), 1), leaderOf: () => 'mother' as const };
    expect(cardOf(led, 'vi')).toEqual({
      title: 'Đợt 1 · Mẹ Nhầy',
      says: 'Đợt 1 · Mẹ Nhầy · cổng trái: 2 Lính',
    });
  });

  it('are not spoken of on a land with one', () => {
    expect(cardOf(seenOf(FIRST_LEVEL, 1), 'vi').title).toBe('Đợt 1');
    expect(entryOf(FIRST_LEVEL, 1)).toBeUndefined();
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
      for (const ink of ['soft', 'gold', 'bad', 'good'] as const) found[ink] = least(skin[ink], [face, low], alpha);
      for (const [what, ratio] of Object.entries(found))
        expect({ what, isEnough: ratio >= 4.5 }).toEqual({ what, isEnough: true });
    });

  it('and from the veil', () => {
    for (const ink of [VEIL.ink, VEIL.soft]) expect(least(ink, [VEIL.colour], VEIL.alpha)).toBeGreaterThanOrEqual(4.5);
  });
});
