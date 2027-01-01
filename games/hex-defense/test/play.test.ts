// One game on one level (client/play.ts), as far as it needs no page: what it asks for, and when.
import { describe, expect, it, vi } from 'vitest';
import { createPlay, type PlayOf } from '../client/play.ts';
import { standIns } from '../client/scene/pieces.ts';
import { createSettings } from '../client/settings/store.ts';
import { copyFor } from '../client/ui/copy.ts';
import { createSmallMap } from '../client/ui/smallmap.ts';
import type { GradeId } from '../content/grades.ts';
import { FIRST_LEVEL, LEVELS, levelById } from '../content/levels.ts';
import { newGame, type State, start } from '../rules/game.ts';
import type { Hex } from '../rules/hex.ts';
import type { Level } from '../rules/level.ts';
import { element } from './elements.ts';

const { loadLight, loadForms, arrange } = vi.hoisted(() => ({
  loadLight: vi.fn(async () => {}),
  loadForms: vi.fn(async () => false),
  arrange: vi.fn(),
}));
vi.mock('../client/scene/scene.ts', () => ({
  createScene: () => ({
    ...{ loadLight, loadForms, arrange, setQuality: () => {}, setHour: () => {}, answer: () => {}, clear: () => {} },
    view: { open: () => {} },
  }),
}));

const open = (level: Level) =>
  createPlay({
    ...{ level, me: 0, state: newGame(level), pieces: standIns(), calm: true, isAwake: () => true },
    ...{ settings: { get: () => 'fine' }, isOnLand: () => false, changed: () => {}, late: () => undefined },
    grade: () => 'middle',
  } as unknown as PlayOf);

describe('what shows a night', () => {
  it('is asked for when its land is opened and with every wave, for a network that was gone for a moment', () => {
    const night = LEVELS.find(({ look: { hours } }) => hours.some(({ hour }) => hour === 'night')) as Level;
    const play = open(night);
    expect(loadLight).toHaveBeenCalledTimes(1);
    const { q, r } = night.map.cells.find(({ ground }) => ground === 'grass') as { q: number; r: number };
    expect(play.give({ type: 'build', player: 0, q, r, kind: 'arrow' })).toBe(true);
    expect(loadLight).toHaveBeenCalledTimes(1);
    expect(play.give({ type: 'wave', player: 0 })).toBe(true);
    expect(loadLight).toHaveBeenCalledTimes(2);
    expect(play.give({ type: 'wave', player: 0 }), 'one is under way').toBe(false);
    expect(loadLight).toHaveBeenCalledTimes(2);
  });

  it('is never asked for by a land without one', () => {
    loadLight.mockClear();
    expect(open(FIRST_LEVEL).give({ type: 'wave', player: 0 })).toBe(true);
    expect(loadLight).not.toHaveBeenCalled();
  });
});

describe('the rules that were chosen for a map', () => {
  const LEVEL = levelById('duong-tach') as Level;
  let grade: GradeId = 'middle';
  const openWith = (kept: Record<string, string> = {}, state?: State) => {
    const settings = createSettings({ all: {}, maps: { [LEVEL.id]: kept } }, LEVEL.id, 'touch');
    const play = createPlay({
      ...{ level: LEVEL, me: 0, state, pieces: standIns(), calm: true, isAwake: () => true, settings },
      ...{ isOnLand: () => false, changed: () => {}, late: () => undefined, copy: copyFor('vi') },
      grade: () => grade,
    } as unknown as PlayOf);
    return { play, settings };
  };
  const [cell] = LEVEL.map.cells.filter(({ ground }) => ground === 'grass');
  const build = { type: 'build', player: 0, q: cell?.q ?? 0, r: cell?.r ?? 0, kind: 'arrow' } as const;

  it('are those of the game that begins, and of the next one', () => {
    const { play, settings } = openWith({ forms: '2', aims: 'false' });
    expect(play.state.options).toEqual({ forms: 2, each: 'once', aims: false });
    play.give(build);
    settings.rule('each', 'any');
    play.heed();
    expect(play.state.options, 'one under way keeps its own').toEqual({ forms: 2, each: 'once', aims: false });
    expect(play.state.towers).toHaveLength(1);
    play.restart();
    expect(play.state.options).toEqual({ forms: 2, each: 'any', aims: false });
  });

  it('go with the strength that was chosen: of the next game, and never of the one under way', () => {
    const { play } = openWith();
    expect(play.state).not.toHaveProperty('grade');
    play.give(build);
    grade = 'hard';
    play.heed();
    expect(play.state).not.toHaveProperty('grade');
    play.restart();
    expect(play.state.grade).toEqual({ id: 'hard', percent: LEVEL.grades?.hard ?? 150 });
    grade = 'middle';
  });

  it('hold at once in a game in which nothing was done yet', () => {
    const { play, settings } = openWith();
    const { state } = play;
    play.heed();
    expect(play.state, 'nothing was chosen').toBe(state);
    settings.rule('forms', '0');
    play.heed();
    expect(play.state).toEqual(start(LEVEL, { forms: 0 }));
    // Also in one that was opened from a save.
    const kept = openWith({ aims: 'false' }, start(LEVEL, {}));
    kept.play.heed();
    expect(kept.play.state.options?.aims).toBe(false);
  });
});

describe('the looks of the last forms', () => {
  const open = (level: Level, changed = vi.fn()) => {
    const play = createPlay({
      ...{ level, me: 0, state: newGame(level), pieces: standIns(), calm: true, isAwake: () => true, changed },
      ...{ settings: { get: () => 'fine' }, isOnLand: () => true, late: () => undefined, copy: copyFor('vi') },
      ...{ hud: { boxOf: () => undefined }, all: () => [], say: () => {}, ring: () => {} },
    } as unknown as PlayOf);
    return { play, changed };
  };
  const LEVEL = levelById('duong-tach') as Level;
  const [cell, other] = LEVEL.map.cells.filter(({ ground }) => ground === 'grass') as unknown as [Hex, Hex];

  it('are asked for on a land with poison too, whose look comes with them, and on no other', () => {
    for (const [level, times] of [
      [FIRST_LEVEL, 0],
      [{ ...FIRST_LEVEL, towers: [...FIRST_LEVEL.towers, 'poison'] as const }, 1],
    ] as const) {
      loadForms.mockClear();
      open(level);
      expect(loadForms).toHaveBeenCalledTimes(times);
    }
  });

  it('are asked for with the land, with each wave, and again when a tower is chosen', () => {
    loadForms.mockClear();
    const { play } = open(LEVEL);
    expect(loadForms).toHaveBeenCalledTimes(1);
    play.give({ type: 'build', player: 0, q: cell.q, r: cell.r, kind: 'arrow' });
    play.acting.choose(other);
    expect(loadForms, 'a free cell shows none').toHaveBeenCalledTimes(1);
    play.acting.choose(cell);
    expect(loadForms).toHaveBeenCalledTimes(2);
    play.give({ type: 'wave', player: 0 });
    expect(loadForms).toHaveBeenCalledTimes(3);
    loadForms.mockClear();
    open(FIRST_LEVEL);
    expect(loadForms, 'a land without them').not.toHaveBeenCalled();
  });

  it('are drawn when they come, and what stands at a chosen cell gets the room it needs then', async () => {
    loadForms.mockResolvedValueOnce(false);
    const { play, changed } = open(LEVEL);
    await Promise.resolve();
    play.acting.choose(other);
    for (const isNew of [false, true]) {
      changed.mockClear();
      arrange.mockClear();
      loadForms.mockResolvedValueOnce(isNew);
      play.give({ type: 'build', player: 0, q: cell.q, r: cell.r, kind: 'arrow' });
      play.acting.choose(cell);
      const before = [changed.mock.calls.length, arrange.mock.calls.length] as const;
      await new Promise((resolve) => setTimeout(resolve));
      const after = [changed.mock.calls.length - before[0], arrange.mock.calls.length - before[1]];
      expect(after, isNew ? 'they came' : 'they are here, or did not come').toEqual(isNew ? [1, 1] : [0, 0]);
      play.acting.choose(undefined);
    }
  });
});

describe('the small map', () => {
  it('is made once, when what makes it has come; how wide it will be is known before', () => {
    const late = { createTrials: vi.fn(), createSmallMap: vi.fn(() => ({})) } as unknown as { createSmallMap: unknown };
    let isHere = false;
    const play = createPlay({
      ...{ level: FIRST_LEVEL, me: 0, state: newGame(FIRST_LEVEL), pieces: standIns(), calm: true },
      ...{ isAwake: () => true, settings: { get: () => 'fine' }, isOnLand: () => false, changed: () => {} },
      late: () => (isHere ? late : undefined),
    } as unknown as PlayOf);
    expect(play.small).toBeUndefined();
    expect(play.smallRatio).toBeGreaterThan(0.5);
    isHere = true;
    const { small } = play;
    expect(small).toBeDefined();
    expect(play.small).toBe(small);
    expect(late.createSmallMap).toHaveBeenCalledTimes(1);
  });

  it('has a ring about the gates of the wave that comes, until it is on its way', () => {
    const level = levelById('nga-ba') as Level;
    /** How far across the land each ring stands, and how far each gate. */
    const rings: number[] = [];
    const pen = new Proxy({} as Record<string, unknown>, {
      get: (own, name) =>
        name === 'arc'
          ? (x: number, _y: number, radius: number) => void (radius === 5 && rings.push(x))
          : (own[name as string] ?? (() => {})),
    });
    vi.stubGlobal('window', { devicePixelRatio: 1 });
    vi.stubGlobal('document', {
      createElement: () => Object.assign(element(), { clientWidth: 100, getContext: () => pen }),
    });
    const play = createPlay({
      ...{ level, me: 0, state: newGame(level), pieces: standIns(), calm: true, isAwake: () => true },
      ...{ settings: { get: () => 'fine' }, isOnLand: () => false, changed: () => {}, grade: () => 'middle' },
      late: () => ({ createSmallMap }),
    } as unknown as PlayOf);
    const { small } = play;
    if (!small) throw new Error('no small map');
    small.element.hidden = false;
    const seen = { seen: { x: 0, z: 0, across: 1, down: 1 } };
    small.show(play.state, seen);
    expect(rings, 'one of the two').toHaveLength(1);
    expect(rings[0], 'the left one').toBeLessThan(50);
    rings.length = 0;
    play.give({ type: 'wave', player: 0 });
    small.show(play.state, seen);
    expect(rings).toEqual([]);
    vi.unstubAllGlobals();
  });
});
