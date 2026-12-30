// What is turned off is not there (client/counted.ts): no numbers are made or drawn, and no figures are put on the list.
// The numbers are a stand-in here, which counts how often it is made and given back; what they look like is asked in a
// browser.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createCounted } from '../client/counted.ts';
import type { CountingOf } from '../client/counting.ts';
import type { Thing } from '../client/hud/what.ts';
import type { LevelScene, Overlay } from '../client/scene/scene.ts';
import { createSettings } from '../client/settings/store.ts';
import { copyFor } from '../client/ui/copy.ts';
import { LEVELS } from '../content/levels.ts';
import type { GameEvent } from '../rules/game.ts';
import type { Level } from '../rules/level.ts';
import { inTheThick } from './bot.ts';

const LEVEL = LEVELS[0] as Level;
const made: { isGone: boolean; heard: string[] }[] = [];
vi.mock('../client/scene/numbers.ts', () => ({
  createNumbers() {
    const one = { isGone: false, heard: [] as string[] };
    made.push(one);
    return {
      hear: (_events: readonly GameEvent[], how: string) => one.heard.push(how),
      dispose: () => {
        one.isGone = true;
      },
    };
  },
}));

const line: Thing = { id: 'note', place: 'note', face: { as: 'note', text: 'x' } };

function open(set: Readonly<Record<string, string>>) {
  const settings = createSettings({ all: set, maps: {} }, 'first', 'touch');
  const laid: (Overlay | undefined)[] = [];
  const view = { isFar: false };
  const scene = { view, onScreen: () => undefined, lay: (over?: Overlay) => laid.push(over) } as unknown as LevelScene;
  const state = inTheThick(LEVEL, 6, 3, 100);
  const play = { level: LEVEL, scene, state, acting: { chosen: undefined } };
  const counted = createCounted({
    ...{ settings, calm: false, copy: copyFor('vi'), me: 0 },
    ...{ hud: { element: { querySelector: () => null } }, play: () => play, go: () => {}, changed: () => {} },
  } as unknown as CountingOf);
  counted.join(scene);
  return { counted, settings, laid, view };
}
/** What asks for a file is over. */
const settled = () => vi.waitFor(async () => void (await import('../client/scene/numbers.ts')));

beforeEach(() => {
  made.length = 0;
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
});

describe('what is turned off', () => {
  it('makes no numbers, lays nothing over the land, and leaves the list as it was', async () => {
    const { counted, laid } = open({ 'numbers.touch': 'off', meter: 'off' });
    await counted.load();
    counted.hear([]);
    const things = [line];
    expect(counted.with(things)).toEqual(things);
    expect(made).toEqual([]);
    expect(laid.filter(Boolean)).toEqual([]);
  });

  it('gives the numbers back when it is turned off in a game, and makes them again when it is turned on', async () => {
    const { counted, settings, laid } = open({});
    await counted.load();
    expect(made).toHaveLength(1);
    expect(laid.at(-1)).toBeDefined();
    settings.choose('numbers', 'off', 'all');
    counted.heed();
    expect(made[0]?.isGone).toBe(true);
    expect(laid.at(-1)).toBeUndefined();
    counted.hear([]);
    expect(made[0]?.heard).toEqual([]);
    settings.choose('numbers', 'each', 'all');
    counted.heed();
    await settled();
    await vi.waitFor(() => expect(made).toHaveLength(2));
    counted.hear([]);
    expect(made[1]?.heard).toEqual(['each']);
  });

  it('makes them once, however often something else is set meanwhile', async () => {
    const { counted } = open({});
    counted.heed();
    counted.heed();
    await counted.load();
    await settled();
    expect(made).toHaveLength(1);
  });

  it('tells from far away only who fell', async () => {
    const { counted, view } = open({});
    await counted.load();
    counted.hear([]);
    view.isFar = true;
    counted.hear([]);
    expect(made[0]?.heard).toEqual(['sum', 'falls']);
  });
});
