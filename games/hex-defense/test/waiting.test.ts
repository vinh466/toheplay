// The screens when the network is slow: what comes after the first picture is still on its way when it is asked for.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMenus, type Screen } from '../client/menus.ts';
import { createSettings } from '../client/settings/store.ts';
import { copyFor } from '../client/ui/copy.ts';
import { newGame } from '../rules/game.ts';
import { campaignOf } from './lands.ts';
import { sketches } from './sketches.ts';

const network = vi.hoisted(() => {
  const gate = { open: () => {}, late: Promise.resolve() };
  return Object.assign(gate, {
    close() {
      gate.late = new Promise((resolve) => {
        gate.open = resolve;
      });
    },
  });
});
vi.mock('../client/late.ts', async () => {
  await network.late;
  const thing = (id: string) => () => [{ id, place: 'head', face: { as: 'page' }, says: id }];
  return { settings: thing('settings'), sailing: thing('islands'), scouted: thing('scout') };
});

/** The levels after the first: whether they are here, and what who asks for them waits for. */
const nothing = { isHere: true, isShort: false, asked: 0, comes: Promise.resolve() };

function open(first: Screen, sea = { ...nothing }) {
  const levels = campaignOf(3, sketches());
  const level = levels[0] as (typeof levels)[number];
  const turns: Screen[] = [];
  const focused: string[] = [];
  const ways: string[] = [];
  const menus = createMenus({
    ...{ copy: copyFor('vi'), session: { muted: false, setMuted: () => {}, setLocale: () => {} }, first },
    settings: createSettings({ all: {}, maps: {} }, level.id, 'touch'),
    hud: { focus: (id) => focused.push(id) > 0 },
    now: () => ({
      ...{ level, state: newGame(level), lamps: {}, pace: undefined },
      ...{ levels: sea.isHere ? levels : [level], isAll: sea.isHere, isShort: sea.isShort, grade: 'middle' },
    }),
    choose: () => {},
    more: async () => {
      sea.asked += 1;
      await sea.comes;
    },
    settle: () => {},
    sea: { places: () => [], goTo: () => {} },
    cross: (way, act) => {
      ways.push(way);
      act();
    },
    turned: () => turns.push(menus.screen),
    ...{ play: () => {}, say: () => {}, learned: () => {}, adjusted: () => {}, changed: () => {} },
  });
  /** What was asked for came, and all that waited for it has had its turn. */
  const comes = async () => {
    network.open();
    await menus.load();
    await new Promise((resolve) => setTimeout(resolve));
  };
  return { menus, turns, focused, ways, comes };
}

describe('the screens while what they need is on its way', () => {
  beforeEach(() => {
    vi.resetModules();
    network.close();
  });

  it('say so, and open when it is there', async () => {
    const { menus, comes } = open('pause');
    menus.presses.settings?.();
    expect(menus.trouble).toBe('Đang tải…');
    expect(menus.screen).toBe('pause');
    await comes();
    expect(menus.screen).toBe('settings');
    expect(menus.trouble).toBeUndefined();
  });

  it('open nothing for who went elsewhere meanwhile, though the same screen is open again', async () => {
    const { menus, turns, comes } = open('pause');
    menus.presses.settings?.();
    menus.presses.on?.();
    menus.presses.pause?.();
    await comes();
    expect(turns).toEqual(['play', 'pause']);
    expect(menus.trouble).toBeUndefined();
  });

  it('open what was asked for last', async () => {
    const { menus, turns, comes } = open('title');
    menus.presses.islands?.();
    menus.presses.settings?.();
    await comes();
    expect(turns).toEqual(['settings']);
  });

  it('lead to the islands and back through the cloud, and nowhere else', async () => {
    const { menus, turns, ways, comes } = open('title');
    menus.presses.settings?.();
    await comes();
    menus.presses.back?.();
    menus.presses.islands?.();
    await vi.waitFor(() => expect(menus.screen).toBe('islands'));
    menus.presses.back?.();
    expect(turns).toEqual(['settings', 'title', 'islands', 'title']);
    expect(ways).toEqual(['up', 'down']);
  });

  it('tell who comes, but not to who chose a cell meanwhile', async () => {
    const { menus, focused, comes } = open('play');
    menus.presses.coming?.();
    menus.lookAway();
    await comes();
    expect(menus.isLooking).toBe(false);
    menus.presses.coming?.();
    await vi.waitFor(() => expect(menus.isLooking).toBe(true));
    expect(focused).toEqual(['seen']);
  });
});

describe('the title while the levels after the first are on their way', () => {
  /** They are asked for, and come or do not when the test says so. */
  const sea = (isShort: boolean) => {
    let settle = () => {};
    const own = { isHere: false, isShort, asked: 0, comes: Promise.resolve() };
    own.comes = new Promise((resolve) => {
      settle = resolve;
    });
    const answers = async (isHere: boolean) => {
      [own.isHere, own.isShort] = [isHere, isShort && !isHere];
      settle();
      await new Promise((resolve) => setTimeout(resolve));
    };
    return { own, answers };
  };
  const NONE = 'Chưa tải được các đảo. Có mạng thì thử lại nhé.';

  beforeEach(() => {
    vi.resetModules();
    network.close();
    network.open();
  });

  it('says so if it cannot offer what it should, and asks again when it opens again', async () => {
    const { own, answers } = sea(true);
    const { menus } = open('title', own);
    menus.seek();
    expect([own.asked, menus.trouble]).toEqual([1, 'Đang tải…']);
    await answers(false);
    expect(menus.trouble).toBe(NONE);
    menus.presses.go?.();
    menus.turnTo('pause');
    menus.turnTo('title');
    expect([own.asked, menus.trouble]).toEqual([2, 'Đang tải…']);
  });

  it('says nothing once they are here, nor to who lacks nothing', async () => {
    const lacking = sea(true);
    const one = open('title', lacking.own).menus;
    one.seek();
    await lacking.answers(true);
    expect(one.trouble).toBeUndefined();
    const whole = sea(false);
    const other = open('title', whole.own).menus;
    other.seek();
    expect([whole.own.asked, other.trouble], 'they are asked for all the same').toEqual([1, undefined]);
  });

  it('opens the islands only with all of them', async () => {
    for (const isHere of [true, false]) {
      const { own, answers } = sea(false);
      const { menus } = open('pause', own);
      await menus.load();
      menus.presses.islands?.();
      expect(menus.trouble).toBe('Đang tải…');
      await answers(isHere);
      await vi.waitFor(() => expect(menus.trouble).not.toBe('Đang tải…'));
      expect([menus.screen, menus.trouble]).toEqual(isHere ? ['islands', undefined] : ['pause', NONE]);
    }
  });

  it('are asked for at the end of a level, for the next island', async () => {
    const { own } = sea(false);
    const { menus } = open('play', own);
    await menus.load();
    menus.turnTo('end');
    expect(own.asked).toBe(1);
  });
});

describe('the keys', () => {
  it('go on at the main button of the screen when the one they were on has gone', () => {
    for (const [screen, main] of [
      ['title', 'go'],
      ['pause', 'on'],
      ['islands', 'sail'],
      ['settings', 'back'],
      ['end', 'again'],
    ] as const) {
      const { menus, focused } = open(screen);
      menus.hold();
      expect(focused, screen).toEqual([main]);
    }
  });
});
