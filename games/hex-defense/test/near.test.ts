// What stands at a chosen cell, asked about every cell of every land: the page asks the same functions (client/game.ts).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { actionsOf, factsOf, formsAt } from '../client/hud/actions.ts';
import { around, facts, type Looking } from '../client/hud/chosen.ts';
import type { Way } from '../client/hud/near.ts';
import { playing, type Seen, type Thing } from '../client/hud/what.ts';
import { FACTS, FONTS, type Glass, glideFor, measureOf, type Placed, roomFor, stand } from '../client/hud/where.ts';
import { type Block, surfaceAt, toWorld } from '../client/scene/place.ts';
import { SETTINGS } from '../client/settings/list.ts';
import { copyFor } from '../client/ui/copy.ts';
import { FIRST_LEVEL, LEVELS, levelById } from '../content/levels.ts';
import { ENEMIES, type EnemyKind, isBoss, isShooterKind, lightOf, TOWERS, type TowerKind } from '../content/units.ts';
import { allowed, command, newGame, type State } from '../rules/game.ts';
import { type Hex, hexKey, lengthSquared, UNIT } from '../rules/hex.ts';
import type { Level } from '../rules/level.ts';
import { litBy } from '../rules/light.ts';
import { roadPoint } from '../rules/map.ts';
import { roadSeen } from '../rules/worth.ts';
import { spots } from './bot.ts';
import { sceneOn } from './drawing.ts';
import { levelOn } from './lands.ts';
import { sketches } from './sketches.ts';
import { apart, faults, inside, widthOf } from './standing.ts';

afterEach(() => void vi.unstubAllGlobals());

const copy = copyFor('vi');
const insets = { top: 0, right: 0, bottom: 0, left: 0 };
const SCREENS = {
  upright: [360, 780, true],
  'on its side': [780, 360, true],
  'a computer': [1280, 800, false],
} as const;
/** The sizes the page names. */
const PAGES = [
  [360, 640, true],
  [360, 780, true],
  [844, 390, true],
  [667, 320, true],
  [1440, 900, false],
] as const;
/** Small ones, low ones, a tablet both ways, and one that is nearly square. */
const ODD = [
  [320, 568, true],
  [568, 320, true],
  [740, 285, true],
  [500, 500, false],
  [820, 1180, true],
  [1180, 820, true],
  [1024, 600, true],
  [1280, 800, false],
] as const;
type Screen = keyof typeof SCREENS;
const glassOf = (
  width: number,
  height: number,
  isTouch: boolean,
  size: 'small' | 'auto' | 'large' = 'auto',
): Glass => ({
  ...{ width, height, insets },
  measure: measureOf(width, height, isTouch, size),
});
const trials = { worthOf: () => ({ crowd: 7.4, armour: 1.6, large: 0.4 }) };
const free = (level: Level) => level.map.cells.filter(({ ground }) => ground === 'grass');
/** With a tower of the middle level on a cell, or none. */
const stateOf = (level: Level, cell: Hex, isBuilt: boolean): State => ({
  ...newGame(level),
  gold: [500],
  towers: isBuilt ? [{ q: cell.q, r: cell.r, kind: 'cannon', player: 0, level: 1, spent: 190, cooldown: 0 }] : [],
});
function lookingAt(level: Level, state: State, cell: Hex, at?: string): Looking {
  const actions = actionsOf(level, state, 0, cell, copy);
  return { level, state, cell, actions, at, isReady: at !== undefined, isPointed: false, says: 'worth', trials };
}
const seenOn = (level: Level): Seen => ({
  ...{ lives: 20, gold: 500, wave: 2, waves: 10, phase: 'ready', speed: 1, isStill: false, note: '' },
  hourOf: () => 'day',
  coming: level.waves[2]?.groups ?? [],
  view: { isWhole: false, isNearest: false, hasHome: true, isSettled: true },
  mapRatio: 0.5,
});
const others = (level: Level, more: Partial<Seen> = {}): Thing[] => playing({ ...seenOn(level), ...more }, copy);

/** In the last wave, with so much of its boss left: 0 is before it comes. */
const bossOn = (level: Level, left: number, isBook = false): Thing[] =>
  others(level, { phase: 'wave', wave: 10, isBook, boss: { kind: 'mother', left, marks: [0.25, 0.5, 0.75] } });

/** Chooses cells as the game does: the land glides until all fits, and what stands there is placed where it will be. */
function chooser(level: Level, glass: Glass, way: Way, beside = others(level)) {
  const { scene } = sceneOn(level.map);
  scene.resize(glass.width, glass.height, roomFor(glass), glass.measure);
  scene.view.open(false);
  const rest = () => {
    for (let i = 0; i < 200 && scene.view.moving; i++) scene.view.step(50);
  };
  return {
    scene,
    choose(state: State, cell: Hex, from: number) {
      // Wherever on the glass it was when it was touched: in the middle, at a side, in a corner.
      scene.arrange();
      const { x, z } = toWorld(cell.q, cell.r);
      const cellWide = scene.view.view.cell;
      const [across, down] = [(from % 3) - 1, (Math.floor(from / 3) % 3) - 1];
      scene.view.set({ x: x + (across * glass.width * 0.6) / cellWide, z: z + (down * glass.height * 0.6) / cellWide });
      const before = scene.blockAt(cell, formsAt(level, state, cell));
      const list = [...beside, ...around(lookingAt(level, state, cell), copy)];
      const of = { glass, widthOf, copy, pages: new Map<string, number>() };
      let side: Placed['side' & keyof Placed] | ReturnType<typeof glideFor>['side'];
      scene.arrange(cell, formsAt(level, state, cell), (block) => {
        const by = glideFor(list, { ...of, near: { block, way, side: side as never } });
        side = by.side;
        return by;
      });
      rest();
      const block = scene.blockAt(cell, formsAt(level, state, cell));
      const near = { block, way, side: side as never };
      const show = (things: readonly Thing[]) => stand([...beside, ...things], { ...of, near });
      const own = (at?: string) => show(around(lookingAt(level, state, cell, at), copy));
      return { block, near, show, own, glided: Math.hypot(block.x - before.x, block.top - before.top) };
    },
  };
}

const NEAR = new Set(['above', 'below', 'card']);
const isNear = ({ place }: Placed) => NEAR.has(place);

/** What is wrong with what stands at a cell: off the glass, on each other, on what must stay in reach, or on the cell. */
function wrong(placed: readonly Placed[], glass: Glass, block: Block, way: Way): string[] {
  const own = placed.filter(isNear);
  const { measure } = glass;
  const found = faults(own, glass);
  const kept = placed.filter(({ place }) => place === 'keep' || place === 'time');
  for (const a of own) for (const b of kept) if (!apart(a.box, b.hit)) found.push(`${a.id} lies on ${b.id}`);
  // The hexagons of a ring go into each other's corners, as the pause's do. In a line they stand apart.
  if (way !== 'ring')
    own.forEach((a, i) => {
      for (const b of own.slice(i + 1)) if (!apart(a.box, b.box)) found.push(`${a.id} lies on ${b.id}`);
    });
  const middle = { x: block.x / measure - 6, y: (block.top + block.low) / 2 / measure - 6, w: 12, h: 12 };
  for (const { id, box } of own) if (!apart(box, middle)) found.push(`${id} hides the cell`);
  return found;
}

/** The first land with all there is to build: one more than fits above a block. */
const FULL: Level = { ...FIRST_LEVEL, towers: Object.keys(TOWERS) as TowerKind[] };
const LANDS = [
  { name: 'first', level: FIRST_LEVEL },
  { name: 'first, with every tower', level: FULL },
  ...sketches()
    .slice(1)
    .map(({ name, map }) => ({ name, level: levelOn(map) })),
];
/** The lands the trial was measured on. By name, for the order changes with each land that becomes a level. */
const MEASURED = ['first', 'dong-ho-cat.json', 'mong-ngua.json', 'song-cau.json'].map((land) => {
  const found = LANDS.find(({ name }) => name === land);
  if (!found) throw new Error(`no land ${land}`);
  return found;
});
const WAYS = SETTINGS.where.options;

// It asks some ten thousand times, which on a busy machine takes longer than a test may.
describe('what stands at a chosen cell', { timeout: 60_000 }, () => {
  it.each(LANDS)('is all on the glass and in nothing’s way, at every cell of $name', ({ level }) => {
    for (const [screen, [width, height, isTouch]] of Object.entries(SCREENS)) {
      const glass = glassOf(width, height, isTouch);
      for (const way of WAYS) {
        const { choose } = chooser(level, glass, way);
        // The base at every cell, the other ways at some.
        const cells = free(level).filter((_, i) => i % (way === 'updown' ? 1 : 9) === 0);
        cells.forEach((cell, i) => {
          for (const isBuilt of [false, true]) {
            const { own, block } = choose(stateOf(level, cell, isBuilt), cell, i);
            const at = isBuilt ? 'act-raise' : 'act-cannon';
            const placed = own(at);
            const where = { screen, way, cell: hexKey(cell), isBuilt };
            expect({ ...where, wrong: wrong(placed, glass, block, way) }).toEqual({ ...where, wrong: [] });
            expect(placed.filter(isNear), 'all of it').toHaveLength(isBuilt ? 4 : level.towers.length + 1);
          }
        });
      }
    }
  });

  it('leaves the bar of a boss in sight, whether it was there first or comes later', () => {
    const level = levelById('mong-ngua') as Level;
    const kept = new Set(['keep', 'time', 'boss']);
    const found: string[] = [];
    for (const [width, height, isTouch] of [...PAGES, ...ODD])
      for (const size of SETTINGS.size.options)
        for (const way of WAYS) {
          const glass = glassOf(width, height, isTouch, size);
          const { measure } = glass;
          const { choose, scene } = chooser(level, glass, way, bossOn(level, 0));
          free(level).forEach((cell, i) => {
            // The base at every fourth cell, the other ways and sizes at some.
            if (i % (way === 'updown' && size === 'auto' ? 4 : 23) !== 0) return;
            for (const isBuilt of [false, true]) {
              const state = stateOf(level, cell, isBuilt);
              const where = `${width} × ${height} ${size} ${way} ${hexKey(cell)} ${isBuilt}`;
              const { near, own } = choose(state, cell, i);
              const mine = around(lookingAt(level, state, cell, 'act-sell'), copy);
              const placed = stand([...bossOn(level, 0.6), ...mine], { glass, widthOf, copy, pages: new Map(), near });
              const bar = placed.find(({ id }) => id === 'boss');
              if (!bar || bar.isFaint) found.push(`${where}: no bar`);
              const seen = placed.filter((thing) => kept.has(thing.place) || isNear(thing));
              for (const fault of faults(seen, glass)) found.push(`${where}: ${fault}`);
              // Nothing at the cell moves when it comes.
              const at = (things: readonly Placed[]) => things.filter(isNear).map(({ id, box }) => ({ id, box }));
              expect(at(placed), where).toEqual(at(own('act-sell')));
            }
            // And with the panel of the tower, which is where it is whatever the way.
            if (way !== 'updown') return;
            const state = stateOf(level, cell, true);
            const panel = facts(lookingAt(level, state, cell), copy);
            const forms = formsAt(level, state, cell);
            const of = { glass, widthOf, copy, pages: new Map<string, number>() };
            const [here, waiting] = [0.6, 0].map((left) => [...bossOn(level, left, true), ...panel]) as [
              Thing[],
              Thing[],
            ];
            scene.arrange(cell, forms, (block) => glideFor(waiting, { ...of, near: { block, way } }));
            for (let n = 0; n < 200 && scene.view.moving; n++) scene.view.step(50);
            const near = { block: scene.blockAt(cell, forms), way };
            const placed = stand(here, { ...of, near });
            const where = `${width} × ${height} ${size} panel ${hexKey(cell)}`;
            const [bar, book] = ['boss', 'facts'].map((id) => placed.find((thing) => thing.id === id));
            if (!bar || !book) throw new Error(`${where}: no bar or no panel`);
            for (const fault of faults(
              placed.filter(({ place }) => place !== 'close'),
              glass,
            ))
              found.push(`${where}: ${fault}`);
            if (book.parts?.rows === undefined) found.push(`${where}: no numbers`);
            if (bar.face.as === 'boss' && 56 + widthOf(bar.face.name, FONTS.small) > bar.box.w + 0.01)
              found.push(`${where}: its name does not fit`);
            const middle = {
              ...{ x: near.block.x / measure, y: (near.block.top + near.block.low) / 2 / measure },
              ...{ w: 0, h: 0 },
            };
            for (const one of [bar, book])
              if (!apart(one.box, middle)) found.push(`${where}: ${one.id} hides the tower`);
            const at = (things: readonly Placed[]) =>
              things.filter(({ id }) => id !== 'boss').map(({ id, box }) => ({ id, box }));
            expect(at(placed), where).toEqual(at(stand(waiting, { ...of, near })));
          });
        }
    expect(found).toEqual([]);
  });

  it('leaves the bar of a boss where it is when the panel opens, on a glass that stands', () => {
    const level = levelById('mong-ngua') as Level;
    const cell = free(level)[12] as Hex;
    const panel = facts(lookingAt(level, stateOf(level, cell, true), cell), copy);
    for (const [width, height, isTouch] of [...PAGES, ...ODD].filter(([wide, high]) => wide <= high))
      for (const size of SETTINGS.size.options) {
        const glass = glassOf(width, height, isTouch, size);
        const near = {
          block: { x: width / 2, top: height / 2 - 40, low: height / 2 + 40, half: 40 },
          way: 'updown',
        } as const;
        const barOf = (things: readonly Thing[]) =>
          stand(things, { glass, widthOf, copy, pages: new Map(), near }).find(({ id }) => id === 'boss')?.box;
        const before = barOf(bossOn(level, 0.6));
        expect(before).toBeDefined();
        expect(barOf([...bossOn(level, 0.6, true), ...panel]), `${width} × ${height} ${size}`).toEqual(before);
      }
  });

  it('keeps the bar of every boss clear of the panel and as wide as its name, in both languages', () => {
    const level = levelById('mong-ngua') as Level;
    const cell = free(level)[12] as Hex;
    for (const locale of ['vi', 'en'] as const) {
      const words = copyFor(locale);
      const panel = facts(lookingAt(level, stateOf(level, cell, true), cell), words);
      const { worthMissing } = words.act;
      expect(widthOf(worthMissing, FONTS.about), worthMissing).toBeLessThanOrEqual(240 - 2 * FACTS.x);
      for (const [width, height, isTouch] of [...PAGES, ...ODD])
        for (const size of SETTINGS.size.options)
          for (const kind of (Object.keys(ENEMIES) as EnemyKind[]).filter(isBoss))
            for (const isBook of [false, true]) {
              const glass = glassOf(width, height, isTouch, size);
              const block = { x: width / 2, top: height / 2 - 40, low: height / 2 + 40, half: 40 };
              const boss = { kind, left: 0.6, marks: [0.5] };
              const list = playing({ ...seenOn(level), phase: 'wave', wave: 10, isBook, boss }, words);
              const placed = stand(isBook ? [...list, ...panel] : list, {
                ...{ glass, widthOf, copy: words, pages: new Map(), near: { block, way: 'updown' } },
              });
              const where = `${locale} ${width} × ${height} ${size} ${kind} ${isBook}`;
              const bar = placed.find(({ id }) => id === 'boss');
              expect(56 + widthOf(words.enemies[kind], FONTS.small), where).toBeLessThanOrEqual(
                (bar?.box.w ?? 0) + 0.01,
              );
              const others = placed.filter(({ place }) => ['keep', 'time', 'waves', 'facts'].includes(place));
              for (const one of others) expect(apart(one.box, bar?.box ?? one.box), `${where} ${one.id}`).toBe(true);
            }
    }
  });

  it('does not move a button between the first touch and the second', () => {
    for (const [width, height, isTouch] of Object.values(SCREENS))
      for (const way of WAYS) {
        const { choose } = chooser(FULL, glassOf(width, height, isTouch), way);
        free(FULL).forEach((cell, i) => {
          for (const isBuilt of [false, true]) {
            const { own } = choose(stateOf(FULL, cell, isBuilt), cell, i);
            const buttons = (at?: string) =>
              own(at).flatMap(({ id, box }) => (id.startsWith('act-') ? [{ id, box }] : []));
            const before = buttons();
            for (const { id } of before) expect(buttons(id)).toEqual(before);
          }
        });
      }
  });

  it('fits on small and low glasses too, in every size', () => {
    const glasses = [
      [320, 568, true],
      [568, 320, true],
      [740, 285, true],
      [500, 500, false],
      [820, 1180, true],
    ] as const;
    const found: string[] = [];
    for (const [width, height, isTouch] of glasses)
      for (const size of SETTINGS.size.options)
        for (const way of WAYS) {
          const glass = glassOf(width, height, isTouch, size);
          const { choose } = chooser(FULL, glass, way);
          free(FULL).forEach((cell, i) => {
            if (i % 4 !== 0) return;
            for (const isBuilt of [false, true]) {
              const { own, block } = choose(stateOf(FULL, cell, isBuilt), cell, i);
              const faults = wrong(own(isBuilt ? 'act-raise' : 'act-cannon'), glass, block, way);
              if (faults.length > 0)
                found.push(`${width} × ${height} ${size} ${way} ${hexKey(cell)} ${isBuilt}: ${faults.join(', ')}`);
            }
          });
        }
    expect(found).toEqual([]);
  });

  it('tells the plain numbers until what plays the worth of a tower has come', () => {
    const cell = free(FIRST_LEVEL)[12] as Hex;
    for (const isBuilt of [false, true]) {
      const seen = lookingAt(
        FIRST_LEVEL,
        stateOf(FIRST_LEVEL, cell, isBuilt),
        cell,
        isBuilt ? 'act-raise' : 'act-arrow',
      );
      const early = { ...seen, trials: undefined };
      const faceOf = (looking: Looking) => around(looking, copy).find(({ id }) => id === 'card')?.face;
      expect(faceOf(seen)).toMatchObject({ strengths: [{}, {}, {}] });
      expect(faceOf(early)).toEqual(faceOf({ ...seen, says: 'numbers' }));
    }
  });

  it('keeps the room of the worth on the panel until then, so that its button to close stays', () => {
    const cell = free(FIRST_LEVEL)[12] as Hex;
    const seen = lookingAt(FIRST_LEVEL, stateOf(FIRST_LEVEL, cell, true), cell);
    const early = facts({ ...seen, trials: undefined }, copy);
    expect(early[0]).toMatchObject({ face: { instead: '…', strengths: [{}, {}, {}] } });
    expect(early[0]?.says).not.toContain(copy.enemies.walker);
    // What did not come is not waited for: it says so, and is asked for again when the panel is opened once more.
    const missing = facts({ ...seen, trials: undefined, isMissing: true }, copy);
    expect(missing[0]).toMatchObject({ face: { instead: '–', about: 'Chưa tải được, thử lại nhé.' } });
    expect(missing[0]?.says).toContain('Chưa tải được, thử lại nhé.');
    expect(facts({ ...seen, isMissing: true }, copy)).toEqual(facts(seen, copy));
    for (const [width, height, isTouch] of PAGES) {
      const glass = glassOf(width, height, isTouch);
      const block = { x: width / 2, top: height / 2 - 40, low: height / 2 + 40, half: 40 };
      const at = (things: readonly Thing[]) =>
        stand([...others(FIRST_LEVEL, { isBook: true }), ...things], {
          ...{ glass, widthOf, copy, pages: new Map(), near: { block, way: 'updown' } },
        }).map(({ id, box, parts }) => ({ id, box, parts }));
      expect(at(early), `${width} × ${height}`).toEqual(at(facts(seen, copy)));
      expect(at(missing), `${width} × ${height}`).toEqual(at(facts(seen, copy)));
    }
  });

  it('says all of it in both languages, for every tower, in each of the three ways to tell', () => {
    const glass = glassOf(360, 780, true);
    const cell = free(FIRST_LEVEL)[12] as Hex;
    const found = new Set<string>();
    for (const words of [copy, copyFor('en')])
      for (const kind of Object.keys(TOWERS) as TowerKind[])
        for (const [at] of TOWERS[kind].entries())
          for (const says of SETTINGS.says.options)
            for (const gold of [0, 500]) {
              const plain = stateOf(FIRST_LEVEL, cell, true);
              const state = {
                ...plain,
                gold: [gold],
                towers: plain.towers.map((one) => ({ ...one, kind, level: at })),
              };
              for (const [now, looked] of [
                [state, 'act-raise'],
                [state, 'act-sell'],
                [state, undefined],
                [{ ...state, towers: [] }, `act-${kind}`],
              ] satisfies [State, string | undefined][]) {
                const actions = actionsOf(FIRST_LEVEL, now, 0, cell, words);
                const looking: Looking = {
                  ...{ level: FIRST_LEVEL, state: now, cell, actions, at: looked, isReady: true, isPointed: false },
                  ...{ says, trials: { worthOf: () => ({ crowd: 188.8, armour: 88.8, large: 88.8 }) } },
                };
                const block = { x: 180, top: 360, low: 440, half: 36 };
                const of = {
                  glass,
                  widthOf,
                  copy: words,
                  pages: new Map<string, number>(),
                  near: { block, way: 'updown' },
                } as const;
                for (const list of [around(looking, words), facts(looking, words)])
                  for (const fault of faults(
                    stand(list, of).filter(({ place }) => place !== 'close'),
                    glass,
                  ))
                    found.add(fault);
              }
            }
    expect([...found]).toEqual([]);
  });

  it('leaves the panel of a tower and the tower itself in sight', () => {
    const glasses = [...Object.values(SCREENS), [320, 568, true], [568, 320, true], [740, 285, true]] as const;
    for (const [width, height, isTouch, size] of glasses.flatMap((one) =>
      SETTINGS.size.options.map((size) => [...one, size] as const),
    )) {
      const glass = glassOf(width, height, isTouch, size);
      const { scene } = chooser(FIRST_LEVEL, glass, 'updown');
      for (const cell of free(FIRST_LEVEL).filter((_, i) => i % 6 === 0)) {
        const state = stateOf(FIRST_LEVEL, cell, true);
        const list = [...others(FIRST_LEVEL, { isBook: true }), ...facts(lookingAt(FIRST_LEVEL, state, cell), copy)];
        const of = { glass, widthOf, copy, pages: new Map<string, number>() };
        const forms = formsAt(FIRST_LEVEL, state, cell);
        scene.arrange(cell, forms, (block) => glideFor(list, { ...of, near: { block, way: 'updown' } }));
        for (let i = 0; i < 200 && scene.view.moving; i++) scene.view.step(50);
        const block = scene.blockAt(cell, forms);
        const placed = stand(list, { ...of, near: { block, way: 'updown' } });
        const panel = placed.find(({ id }) => id === 'facts');
        if (!panel) throw new Error('no panel');
        const { measure } = glass;
        const middle = { x: block.x / measure, y: (block.top + block.low) / 2 / measure, w: 0, h: 0 };
        const where = { width, height, size, cell: hexKey(cell) };
        expect({ ...where, isSeen: apart(panel.box, middle) }).toEqual({ ...where, isSeen: true });
        expect(inside(middle, { x: 0, y: 0, w: width / measure, h: height / measure })).toBe(true);
        expect(
          faults(
            placed.filter(({ place }) => place !== 'close'),
            glass,
          ),
        ).toEqual([]);
        expect(panel.parts?.rows, 'the numbers are always there').toBeDefined();
      }
    }
  });

  it('hides no more of the road in reach than the trial did', () => {
    const rows: Record<string, string> = {};
    for (const screen of Object.keys(SCREENS) as Screen[]) {
      const [width, height, isTouch] = SCREENS[screen];
      const glass = glassOf(width, height, isTouch);
      for (const way of WAYS) {
        const shares: Record<'free' | 'built', number[]> = { free: [], built: [] };
        const glides: number[] = [];
        for (const { level } of MEASURED) {
          const { choose, scene } = chooser(level, glass, way);
          free(level).forEach((cell, i) => {
            if (i % 5 !== 0) return;
            for (const isBuilt of [false, true]) {
              const { own, glided } = choose(stateOf(level, cell, isBuilt), cell, i);
              glides.push(glided);
              const boxes = own(isBuilt ? undefined : 'act-cannon').filter(isNear);
              const road = roadIn(level, cell, TOWERS.cannon[isBuilt ? 1 : 0]?.range ?? 0);
              const seen = road.map(({ q, r }) => {
                const { x, z } = toWorld(q, r);
                const at = scene.onScreen(x, z, surfaceAt(level.map, { q, r }));
                return { x: at.x / glass.measure, y: at.y / glass.measure, w: 0, h: 0 };
              });
              if (seen.length === 0) continue;
              const hidden = seen.filter((at) => boxes.some(({ box }) => !apart(box, at))).length;
              shares[isBuilt ? 'built' : 'free'].push(hidden / seen.length);
            }
          });
        }
        const mean = (list: readonly number[]) => list.reduce((sum, one) => sum + one, 0) / Math.max(1, list.length);
        const [a, b] = [mean(shares.free), mean(shares.built)].map((share) => Math.round(share * 100));
        const still = Math.round((100 * glides.filter((by) => by < 1).length) / glides.length);
        rows[`${screen}, ${way}`] = `${a} / ${b} % hidden, still at ${still} %, glides ${Math.round(mean(glides))} px`;
        if (way === 'updown') {
          const most = { upright: [30, 41], 'on its side': [21, 31], 'a computer': [28, 30] }[screen];
          expect(a, `${screen}, a free cell`).toBeLessThanOrEqual(most[0] as number);
          expect(b, `${screen}, a tower`).toBeLessThanOrEqual(most[1] as number);
        }
      }
    }
    console.info(rows);
  });
});

/** Points of the road in reach of a cell, each quarter of a cell. */
function roadIn({ map }: Level, cell: Hex, range: number): Hex[] {
  const points = new Map<string, Hex>();
  for (const road of map.roads)
    for (let distance = 0; distance <= road.length; distance += UNIT / 4) {
      const { q, r } = roadPoint(road, distance);
      if (lengthSquared(q - cell.q * UNIT, r - cell.r * UNIT) <= range * range)
        points.set(`${q},${r}`, { q: q / UNIT, r: r / UNIT });
    }
  return [...points.values()];
}

describe('what can be done at a cell', () => {
  const [cell] = free(FIRST_LEVEL) as unknown as [Hex];

  it('is what the rules allow, and what is too dear says by how much', () => {
    for (const gold of [0, 60, 500])
      for (const isBuilt of [false, true]) {
        const state = { ...stateOf(FIRST_LEVEL, cell, isBuilt), gold: [gold] };
        for (const { order, can, missing, price = 0 } of actionsOf(FIRST_LEVEL, state, 0, cell, copy)) {
          if (!order) continue;
          expect(can === 'yes').toBe(allowed(FIRST_LEVEL, state, order));
          expect(missing).toBe(can === 'yes' ? 0 : price - gold);
        }
      }
  });

  it('is nothing on a road, and only to read at a friend’s tower', () => {
    const road = FIRST_LEVEL.map.cells.find(({ ground }) => ground === 'road') as Hex;
    expect(actionsOf(FIRST_LEVEL, newGame(FIRST_LEVEL), 0, road, copy)).toEqual([]);
    const state = stateOf(FIRST_LEVEL, cell, true);
    const friend = { ...state, gold: [500, 500], towers: state.towers.map((tower) => ({ ...tower, player: 1 })) };
    expect(actionsOf(FIRST_LEVEL, friend, 0, cell, copy).map(({ id }) => id)).toEqual(['act-facts']);
  });

  it('has a name, words and facts for every tower and level, in both languages', () => {
    for (const words of [copy, copyFor('en')])
      for (const kind of Object.keys(TOWERS) as TowerKind[])
        TOWERS[kind].forEach((_, level) => {
          const told = factsOf({ kind, level }, words);
          expect(told.length).toBeGreaterThan(isShooterKind(kind) ? 3 : 0);
          for (const [name, value] of told) expect(name && value).not.toMatch(/undefined|NaN/);
        });
  });

  it('is for one that lights how much of the road it lights, for it fells nobody', () => {
    const at = spots(FULL.map)[0] as Hex;
    const plain = stateOf(FULL, at, true);
    const state = { ...plain, towers: plain.towers.map((one) => ({ ...one, kind: 'lamp', level: 0 }) as const) };
    const road = ['Soi đường', `${roadSeen(FULL, at, lightOf(TOWERS.lamp[0]))} ô`];
    const faceOf = (list: readonly Thing[], id: string) => list.find((thing) => thing.id === id)?.face;
    for (const says of ['worth', 'numbers'] as const) {
      const cardOf = (by?: string) => faceOf(around({ ...lookingAt(FULL, state, at, by), says }, copy), 'card');
      expect(cardOf()).toMatchObject({ numbers: [road, ['Soi xa', '2 ô']] });
      expect(cardOf('act-raise')).toMatchObject({
        numbers: [
          ['Soi thêm', expect.stringMatching(/^\d+ ô$/)],
          ['Soi xa', '2 → 2,7 ô'],
        ],
      });
      expect(cardOf('act-raise')).not.toHaveProperty('strengths');
    }
    expect(faceOf(facts(lookingAt(FULL, state, at), copy), 'facts')).toMatchObject({
      ...{ about: '', strengths: [] },
      rows: [['Soi xa', '2 ô'], road],
    });
  });

  it('counts of the road only what is dark without it: beside the keep and other lamps that may be nothing', () => {
    const dark = LEVELS.find(({ look: { hours } }) => hours.some(({ hour }) => hour === 'night')) as Level;
    const state: State = { ...newGame(dark), gold: [100_000] };
    const roadLit = () => {
      const lit = litBy(dark.map, state.towers);
      return dark.map.cells.filter((cell) => cell.ground === 'road' && lit.has(hexKey(cell))).length;
    };
    /** What the card says, and then what the order does. */
    const compare = ({ q, r }: Hex, by: 'act-lamp' | 'act-raise') => {
      const card = around(lookingAt(dark, state, { q, r }, by), copy).find(({ id }) => id === 'card')?.face;
      const said = card?.as === 'card' ? card.numbers?.[0] : undefined;
      const [before, towers] = [roadLit(), state.towers];
      const at = { player: 0, q, r };
      const order =
        by === 'act-raise' ? ({ type: 'upgrade', ...at } as const) : ({ type: 'build', ...at, kind: 'lamp' } as const);
      expect(command(dark, state, order)).toBe(true);
      expect(said, `${by} at ${q},${r}`).toEqual(['Soi thêm', `${roadLit() - before} ô`]);
      return { more: roadLit() - before, undo: () => Object.assign(state, { towers }) };
    };
    const more = spots(dark.map).map((cell) => {
      const { more, undo } = compare(cell, 'act-lamp');
      undo();
      return more;
    });
    expect(Math.min(...more), 'beside the keep').toBe(0);
    expect(Math.max(...more)).toBeGreaterThan(5);
    const some = spots(dark.map).filter((_, i) => i % 9 === 0);
    for (const cell of some) for (const by of ['act-lamp', 'act-raise', 'act-raise'] as const) compare(cell, by);
  });

  it('is spoken as it is seen: old and new, what is missing, and what the next touch does', () => {
    const state = { ...stateOf(FIRST_LEVEL, cell, true), gold: [60] };
    const list = around(lookingAt(FIRST_LEVEL, state, cell, 'act-raise'), copy);
    const says = (id: string) => list.find((thing) => thing.id === id)?.says;
    expect(says('act-raise')).toBe('Nâng, 160 vàng, Còn thiếu 100 vàng');
    expect(says('card')).toContain('Lính từ 7,4 lên 7,4');
    expect(says('card')).toContain('Còn thiếu 100 vàng');
    const sell = around(lookingAt(FIRST_LEVEL, state, cell, 'act-sell'), copy).find(({ id }) => id === 'act-sell');
    expect(sell?.says).toBe('Bán thật?, được lại 133 vàng');
  });
});
