// The ways between the screens without a browser: the real cloud, sea and living title, with a game that only tells what
// it was asked. What a player sees of them is in travelling.ts.
import { PerspectiveCamera, Scene } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Screen } from '../client/menus.ts';
import { createPalette } from '../client/scene/paints.ts';
import { type Pieces, standIns } from '../client/scene/pieces.ts';
import { createWays, type WaysOf } from '../client/ways.ts';
import { LEVELS } from '../content/levels.ts';
import { newGame } from '../rules/game.ts';
import type { Level } from '../rules/level.ts';
import { element, page, withoutBrowser } from './elements.ts';

beforeEach(withoutBrowser);
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const [HERE, THERE, ELSEWHERE] = LEVELS as unknown as readonly [Level, Level, Level];
const GLASS = { width: 390, height: 780, insets: { top: 0, right: 0, bottom: 0, left: 0 }, measure: 1 };

function game(level: Level) {
  const palette = createPalette();
  const parts = {
    ...{ scene: new Scene(), camera: new PerspectiveCamera(), palette },
    ...{ sky: { wear: () => {} }, light: { night: {}, show: () => {} } },
  };
  const view = { showTitle: vi.fn(), goHome: vi.fn() };
  const scene = { parts, view, loadLight: () => Promise.resolve() };
  return { level, state: newGame(level), hour: 'day', scene, dispose: vi.fn() };
}

async function stand(screen: Screen, { calm = false } = {}) {
  const host = element();
  const passes: HTMLElement[] = [];
  const ground = Object.assign(element(), {
    ...{ parentElement: host, after: (one: HTMLElement) => void passes.push(one) },
  });
  const menus = { screen, picked: 0, pick: () => {}, things: () => [{ id: 'harbour', says: 'Đảo 1' }] };
  const models: { pieces: Pieces } = { pieces: standIns() };
  let play = game(HERE);
  const made: ReturnType<typeof game>[] = [];
  const told: string[] = [];
  const renderer = {
    ...{ domElement: element(), compile: vi.fn(), render: () => {}, clearDepth: () => {}, info: { programs: [] } },
  };
  const now = () => ({
    ...{ level: play.level, state: play.state, levels: LEVELS, pace: undefined, isAll: true, isShort: false },
    lamps: Object.fromEntries(LEVELS.map(({ id }) => [id, ['held']])),
  });
  const ways = createWays({
    ...{ renderer, calm, menus, models, now, ground, settings: { get: () => 'fine' } },
    ...{ hud: { element: element(), meet: () => {} }, isAwake: () => true, isDouble: () => false },
    play: () => play,
    make(land: Level) {
      const next = game(land);
      made.push(next);
      return next;
    },
    late: (isLate: boolean, here: string) => void told.push(isLate ? 'late' : here),
  } as unknown as WaysOf);
  const turnTo = (next: Screen) => {
    const from = menus.screen;
    menus.screen = next;
    ways.turned(from, GLASS);
  };
  /** As the flow does when a level is begun. */
  const enter = (land: Level) => {
    if (land !== play.level) play = (ways.take(land) as unknown as typeof play) ?? game(land);
    turnTo('play');
  };
  /** Pictures for so long, one every 16 ms. */
  const pictures = (long: number) => {
    for (const end = page.now + long; page.now < end; ) {
      page.now += 16;
      ways.veil.step(page.now);
      if (!ways.veil.isShut && !ways.voyage.isOpen) ways.step(16);
    }
  };
  /** Until the cloud begins to open. */
  const opens = () => {
    for (let i = 0; i < 200 && ways.veil.isShut; i++) pictures(16);
    expect([ways.veil.isOn, ways.veil.isShut]).toEqual([true, false]);
  };
  if (!calm) await vi.waitFor(() => expect(passes).toHaveLength(1));
  const lives = () => passes[0]?.hidden === false;
  return { ways, menus, models, made, told, turnTo, enter, pictures, opens, lives, ground, passes, game: () => play };
}

describe('the ways between the screens', () => {
  it('bring what was pressed first to its end before the next begins, and the cloud answers again once it opens', async () => {
    const { ways, menus, turnTo, pictures, opens } = await stand('title');
    const begun: string[] = [];
    const to = (name: string, next: Screen) => () => {
      begun.push(name);
      turnTo(next);
    };
    ways.cross('over', to('land', 'play'), THERE);
    // The flow takes no press as long as this is so.
    expect([ways.veil.isClosing, menus.screen]).toEqual([true, 'title']);
    pictures(32);
    expect([ways.veil.isClosing, menus.screen]).toEqual([true, 'title']);
    // The way back of the device does not ask: nothing of the first is lost.
    ways.cross('up', to('islands', 'islands'));
    expect([begun.join(), menus.screen]).toEqual(['land', 'play']);
    opens();
    expect([ways.veil.isClosing, begun.join(), menus.screen]).toEqual([false, 'land,islands', 'islands']);
    pictures(100);
    // And one that begins while it opens closes it again, and is done once.
    ways.cross('down', to('title', 'title'));
    expect(ways.veil.isShut).toBe(true);
    pictures(1500);
    expect([begun.join(), ways.veil.isOn, ways.voyage.isOpen]).toEqual(['land,islands,title', false, false]);
  });

  it('stop the title also for who plays while the cloud still opens', async () => {
    const { ways, turnTo, pictures, opens, lives, ground } = await stand('islands');
    ways.cross('down', () => turnTo('title'));
    opens();
    pictures(64);
    expect(lives()).toBe(true);
    turnTo('play');
    expect(ways.veil.isOn).toBe(true);
    pictures(1400);
    expect([lives(), ground.style.transform]).toEqual([false, '']);
  });

  it('leave nothing of the title over the islands, however soon one goes there', async () => {
    const { ways, turnTo, pictures, opens, lives, ground } = await stand('title');
    pictures(6000);
    expect(ground.style.transform).not.toBe('');
    turnTo('play');
    pictures(200);
    turnTo('pause');
    pictures(200);
    expect(lives()).toBe(true);
    ways.cross('up', () => turnTo('islands'));
    opens();
    expect([lives(), ground.style.transform]).toEqual([false, '']);
  });

  it('make a land once the cloud moves, and give it only to its own level, with the shapes there are', async () => {
    const { ways, models, made, pictures } = await stand('islands');
    const isGone = () => made.map(({ dispose }) => dispose.mock.calls.length);
    const taken: unknown[] = [];
    /** Goes to a land, and there asks for this one. */
    const go = (to: Level | undefined, asks: Level | undefined) => {
      ways.cross('down', () => taken.push(ways.take(asks)), to);
      pictures(1500);
    };
    go(THERE, THERE);
    expect([made.length, taken.at(-1) === made[0], isGone()]).toEqual([1, true, [0]]);
    expect(ways.take(THERE), 'it is there once').toBe(undefined);
    expect(isGone()).toEqual([0]);

    go(THERE, ELSEWHERE);
    expect([taken.at(-1), isGone()]).toEqual([undefined, [0, 1]]);
    // A game that was left is opened with its state, and takes none.
    go(THERE, undefined);
    expect([taken.at(-1), isGone()]).toEqual([undefined, [0, 1, 1]]);

    ways.cross('down', () => taken.push(ways.take(THERE)), THERE);
    pictures(32);
    expect(made).toHaveLength(4);
    models.pieces = standIns();
    pictures(1500);
    expect([taken.at(-1), isGone()], 'better shapes came meanwhile').toEqual([undefined, [0, 1, 1, 1]]);

    // Whoever does not ask at all has it given back with the next.
    ways.cross('down', () => {}, THERE);
    pictures(1500);
    go(ELSEWHERE, ELSEWHERE);
    expect([taken.at(-1) === made[5], isGone()]).toEqual([true, [0, 1, 1, 1, 1, 0]]);

    // Where one is already nothing is made.
    go(HERE, HERE);
    go(undefined, undefined);
    expect(made).toHaveLength(6);
  });

  it('bring one down to a land that lay behind the title, and leave the view of who only looked at the islands', async () => {
    const { ways, turnTo, enter, game: open } = await stand('title');
    const { view } = open().scene;
    const { state } = open();
    state.phase = 'wave';
    state.wave = 1;
    turnTo('islands');
    turnTo('play');
    expect(view.goHome).toHaveBeenCalledTimes(1);
    turnTo('pause');
    turnTo('islands');
    turnTo('play');
    expect(view.goHome, 'the title was not open since').toHaveBeenCalledTimes(1);
    turnTo('pause');
    turnTo('islands');
    turnTo('title');
    turnTo('settings');
    turnTo('title');
    turnTo('islands');
    turnTo('play');
    expect(view.goHome).toHaveBeenCalledTimes(2);
    // A land that is new is always seen from above first.
    turnTo('pause');
    turnTo('islands');
    enter(THERE);
    expect(open().scene.view.goHome).toHaveBeenCalledTimes(1);
    expect(ways.voyage.isOpen).toBe(false);
  });

  it('tell who only hears it that one waits, and then where one is', async () => {
    const { ways, told, turnTo, pictures } = await stand('title');
    ways.cross('up', () => turnTo('islands'));
    // A single step of this takes longer than one waits without a word.
    page.now += 900;
    pictures(1000);
    expect(told).toEqual(['late', 'Đảo 1']);
  });

  it('let no title live for who wants no motion', async () => {
    const { ways, turnTo, pictures, passes, ground } = await stand('title', { calm: true });
    await import('../client/living.ts');
    ways.cross('up', () => turnTo('islands'));
    pictures(1000);
    ways.cross('down', () => turnTo('title'));
    pictures(1000);
    expect([passes.length, ground.style.transform]).toEqual([0, '']);
  });
});
