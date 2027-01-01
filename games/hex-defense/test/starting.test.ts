// The whole game without a page: from the save it is given to the one it gives back (client/game.ts). What is drawn, heard
// and seen of it is left out; the screens, the play and the save are the real ones.
import type { JsonValue, Session } from '@toheplay/game-sdk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startGame } from '../client/game.ts';
import { readSave, type Save, writeSave } from '../client/save.ts';
import { standIns } from '../client/scene/pieces.ts';
import { FIRST_LEVEL, LEVELS, levelById } from '../content/levels.ts';
import { command, type State, start } from '../rules/game.ts';
import type { Level } from '../rules/level.ts';
import type { Options } from '../rules/options.ts';
import { element, withoutBrowser } from './elements.ts';

const { page, still } = vi.hoisted(() => {
  /** Does nothing, whatever it is asked. */
  const still = (own: object = {}): never =>
    new Proxy(own, { get: (all, name) => (name in all ? Reflect.get(all, name) : () => undefined) }) as never;
  return { still, page: { press: (_id: string): void => {}, things: [] as { id: string; says?: string }[] } };
});
vi.mock('../client/scene/scene.ts', async () => {
  const { element } = await import('./elements.ts');
  return {
    createRenderer: () => still({ domElement: element() }),
    createScene: () => still({ view: still(), loadForms: async () => false }),
  };
});
vi.mock('../client/hud/hud.ts', async () => {
  const { element } = await import('./elements.ts');
  return {
    createHud: ({ press }: { press(id: string, isByHand: boolean): void }) => {
      page.press = (id) => press(id, false);
      const show = (things: typeof page.things) => {
        page.things = things;
      };
      return still({ element: element(), show });
    },
  };
});
vi.mock('../client/hearing.ts', () => ({ createHearing: () => still() }));
vi.mock('../client/models.ts', () => ({ createModels: () => still() }));
vi.mock('../client/ways.ts', () => {
  const veil = still({ isClosing: false, isShut: false, isOn: false });
  const voyage = still({ isOpen: false, places: () => [] });
  return { createWays: () => still({ veil, voyage, cross: (_way: unknown, act: () => void) => act() }) };
});

beforeEach(() => {
  withoutBrowser();
  // What it asks for a moment after the first picture is for no test here.
  vi.useFakeTimers({ toFake: ['setTimeout'] });
  Object.assign(document, { addEventListener: () => {}, hidden: true });
  vi.stubGlobal('window', { addEventListener: () => {} });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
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

interface Saved {
  readonly game: State;
  readonly grade?: string;
}
/** Starts it with a save, as the hub gives one back. */
function begin(lastSave?: unknown) {
  let saved = lastSave;
  const session = {
    ...{ lastSave, locale: 'vi', muted: true, insets: { top: 0, right: 0, bottom: 0, left: 0 } },
    save: async (next: JsonValue) => {
      saved = JSON.parse(JSON.stringify(next));
    },
  };
  startGame({ session: still(session) as unknown as Session, root: element(), pieces: standIns(), levels: LEVELS });
  return {
    press: page.press,
    says: (id: string) => page.things.find((thing) => thing.id === id)?.says,
    /** What lies in the hub now. */
    saved: () => saved as Saved,
  };
}
const nothing = readSave(undefined, LEVELS);
const savedWith = (more: Partial<Save>) => writeSave({ ...nothing, ...more }, LEVELS);

describe('the strength of the next game', () => {
  it('is the one chosen last, which is kept at once, also by who comes for the first time and plays nothing yet', async () => {
    const first = begin();
    first.press('pause');
    expect(first.saved().game).not.toHaveProperty('grade');
    first.press('islands');
    await vi.waitFor(() => expect(first.says('grade-hard')).toBeDefined());
    first.press('grade-hard');
    expect(first.saved().grade).toBe('hard');
    expect(first.saved().game, 'nothing was begun').toMatchObject({ level: 'first', wave: 0, towers: [] });

    const second = begin(first.saved());
    second.press('pause');
    expect(second.says('title')).toBe('Tạm dừng. Khó. ');
    expect(second.saved().game.grade).toEqual({ id: 'hard', percent: FIRST_LEVEL.grades?.hard });
  });

  it('is none of a game in which something was done', () => {
    const game = { ...start(FIRST_LEVEL, { grade: 'easy' }), wave: 2, step: 900, waveStep: 0 };
    const { press, saved } = begin(savedWith({ game, grade: 'hard' }));
    press('go');
    press('pause');
    expect(saved().game).toEqual(game);
  });

  it('leaves the save as it is where one goes on at "Vừa", also if only a newer game knows what was chosen', () => {
    const game = { ...start(FIRST_LEVEL, {}), wave: 2, step: 900 };
    for (const grade of [undefined, 'nightmare']) {
      const save = savedWith({ game, ...(grade && { grade }) });
      const { press, saved } = begin(save);
      press('go');
      press('pause');
      expect(saved()).toEqual(JSON.parse(JSON.stringify(save)));
    }
  });
});

describe('the rules of the next game', () => {
  const LEVEL = levelById('duong-tach') as Level;
  const settings = { all: {}, maps: { [LEVEL.id]: { forms: '2', aims: 'false' } } };
  const own: Options = { forms: 2, each: 'once', aims: false };

  it('are those chosen for its map, also where it lay in the save and nothing was done in it yet', () => {
    const game = start(LEVEL, settings.maps[LEVEL.id] as object);
    expect(game.options).toEqual(own);
    const { press, saved } = begin(savedWith({ game, settings, grade: 'easy' }));
    press('pause');
    press('speed');
    expect(saved().game).toEqual(start(LEVEL, { ...own, grade: 'easy' }));
  });
});

describe('how one builds', () => {
  const CALL = 'Chạm một ô cỏ để xây tháp.';
  const lines = () =>
    page.things.flatMap((thing) => (thing.id === 'note' || thing.id === 'tip' ? [lineOf(thing)] : []));
  const lineOf = (thing: object) => (thing as { face: { text: string } }).face.text;

  it('is said until the first tower of all, and on no later land', async () => {
    begin();
    await vi.waitFor(() => expect(lines()).toEqual([CALL]));
    const { press } = begin(savedWith({ lamps: { first: ['held'] } }));
    press('go');
    expect(lines(), 'who has held a level').toEqual([]);
  });

  it('is not said again to who began anew', async () => {
    const game = start(FIRST_LEVEL, {});
    const [free] = FIRST_LEVEL.map.cells.filter(({ ground }) => ground === 'grass');
    const { q, r } = free as { q: number; r: number };
    expect(command(FIRST_LEVEL, game, { type: 'build', player: 0, q, r, kind: 'arrow' })).toBe(true);
    const { press, saved } = begin(savedWith({ game }));
    press('go');
    press('pause');
    press('again');
    // It is asked back, and a double tap is no answer.
    vi.spyOn(performance, 'now').mockReturnValue(performance.now() + 2000);
    press('again');
    expect(saved().game).toMatchObject({ wave: 0, towers: [] });
    expect(lines()).not.toContain(CALL);
  });
});
