// What stands on the glass when a level begins, through the whole of the game: its real land and view, without a page and
// a graphics card. The card of the wave, the line of the lesson and the arrows at the gates are made in many files, each
// of which hands the next one something; here it is read at the end of the way.
import type { Session } from '@toheplay/game-sdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startGame } from '../client/game.ts';
import { readSave, writeSave } from '../client/save.ts';
import { standIns } from '../client/scene/pieces.ts';
import { JOURNEY_WORDS } from '../client/ui/journey-words.ts';
import { LEVELS, levelById } from '../content/levels.ts';
import { entryOf } from '../rules/entry.ts';
import type { Level } from '../rules/level.ts';
import { element, withoutBrowser } from './elements.ts';

interface Shown {
  readonly id: string;
  readonly face: { readonly text?: string; readonly title?: string };
}
const { page, still } = vi.hoisted(() => {
  /** Does nothing, whatever it is asked. */
  const still = (own: object = {}): never =>
    new Proxy(own, { get: (all, name) => (name in all ? Reflect.get(all, name) : () => undefined) }) as never;
  return {
    still,
    page: {
      press: (_id: string): void => {},
      things: [] as Shown[],
      /** The roads that have arrows in the last picture. */
      leads: [] as readonly number[] | undefined,
    },
  };
});
vi.mock('../client/scene/scene.ts', async (original) => {
  const { element } = await import('./elements.ts');
  return {
    ...(await original<object>()),
    createRenderer: () => still({ domElement: element(), getPixelRatio: () => 1 }),
  };
});
vi.mock('../client/scene/actors.ts', () => ({
  createActors: () =>
    still({
      ...{ busy: false, isLow: () => false },
      draw: (_state: unknown, _between: number, _now: number, eye: { leads?: readonly number[] }) => {
        page.leads = eye.leads;
      },
    }),
}));
vi.mock('../client/hud/hud.ts', async () => {
  const { element } = await import('./elements.ts');
  return {
    createHud: ({ press }: { press(id: string, isByHand: boolean): void }) => {
      page.press = (id) => press(id, false);
      const show = (things: Shown[]) => {
        page.things = things;
      };
      return still({ element: element(), show });
    },
  };
});
vi.mock('../client/hearing.ts', () => ({ createHearing: () => still() }));
vi.mock('../client/models.ts', async () => {
  const { standIns } = await import('../client/scene/pieces.ts');
  return { createModels: () => still({ pieces: standIns() }) };
});
vi.mock('../client/ways.ts', () => {
  const veil = still({ isClosing: false, isShut: false, isOn: false });
  const voyage = still({ isOpen: false, places: () => [] });
  return { createWays: () => still({ veil, voyage, cross: (_way: unknown, act: () => void) => act() }) };
});

const WORDS = JOURNEY_WORDS.vi.lesson;
let draw: FrameRequestCallback = () => {};
let now = 0;

beforeEach(() => {
  withoutBrowser();
  vi.useFakeTimers({ toFake: ['setTimeout'] });
  // A phone held upright: of a large land it shows a part.
  const createElement = () => Object.assign(element(), { clientWidth: 360, clientHeight: 640 });
  Object.assign(document, { createElement, addEventListener: () => {}, hidden: false });
  vi.stubGlobal('window', { addEventListener: () => {}, devicePixelRatio: 1 });
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  vi.stubGlobal('requestAnimationFrame', (next: FrameRequestCallback) => {
    draw = next;
    return 1;
  });
  vi.stubGlobal('cancelAnimationFrame', () => {});
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
    },
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Begins a level as who has held all before it, and lets the picture come to rest. */
async function enter(level: Level) {
  const before = LEVELS.slice(0, LEVELS.indexOf(level));
  const nothing = readSave(undefined, LEVELS);
  const lastSave = writeSave({ ...nothing, lamps: Object.fromEntries(before.map(({ id }) => [id, ['held']])) }, LEVELS);
  const session = {
    ...{ lastSave, locale: 'vi', muted: true, insets: { top: 0, right: 0, bottom: 0, left: 0 } },
    save: async () => {},
  };
  const root = element();
  startGame({ session: still(session) as unknown as Session, root, pieces: standIns(), levels: LEVELS });
  const goOn = (long: number) => {
    for (const end = now + long; now < end; now += 50) {
      vi.spyOn(performance, 'now').mockReturnValue(now);
      draw(now);
    }
  };
  const face = (id: string) => page.things.find((thing) => thing.id === id)?.face;
  page.press('go');
  // The lesson comes with the late file, a moment after the first picture.
  vi.advanceTimersByTime(5000);
  await vi.dynamicImportSettled();
  goOn(3000);
  return {
    goOn,
    press: page.press,
    card: () => face('coming')?.title,
    full: () => face('scout')?.title,
    line: () => face('tip')?.text ?? face('note')?.text ?? '',
    /** The same line, for who only hears it. */
    heard: () => (root.children[1] as HTMLElement).textContent ?? '',
    leads: () => page.leads,
  };
}

describe('a land with several gates', () => {
  it('says by which the next wave comes on its card, in full and with arrows, and where one reads it', async () => {
    const level = levelById('nga-ba') as Level;
    const { gates, sides } = entryOf(level, 1) ?? {};
    expect(sides, 'the first wave comes by one of two').toEqual(['left']);
    const { card, full, line, heard, leads, press, goOn } = await enter(level);
    expect(card()).toBe('Đợt 1 · cổng trái');
    expect(line()).toBe(WORDS.gates);
    expect(heard()).toBe(line());
    expect(leads()).toEqual(gates?.flatMap((gate) => level.map.gates[gate]?.roads ?? []));
    press('coming');
    goOn(200);
    expect(full()).toBe('Đợt 1 · cổng trái');
    press('seen');
    press('wave');
    goOn(200);
    expect(leads(), 'it is on its way').toEqual([]);
  });
});

describe('a land larger than the screen', () => {
  it('says so until all of it was on the glass, to who reads and to who hears', async () => {
    const { line, heard, press, goOn } = await enter(levelById('doi-bac-thang') as Level);
    expect(line()).toBe(WORDS.large);
    expect(heard()).toBe(line());
    press('whole');
    goOn(2000);
    expect(line()).toBe('');
    expect(heard()).toBe('');
    press('home');
    goOn(2000);
    expect(line(), 'and it is not said again').toBe('');
  });
});
