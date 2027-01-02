// The screens when the network is bad: what comes after the first picture did not come. Then the title, the land and the
// pause must do, and whoever asks for more is told.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { goodCell } from '../client/lesson.ts';
import { createMenus, type Screen } from '../client/menus.ts';
import { createSettings } from '../client/settings/store.ts';
import { copyFor } from '../client/ui/copy.ts';
import { command, newGame } from '../rules/game.ts';
import { campaignOf } from './lands.ts';
import { sketches } from './sketches.ts';

vi.mock('../client/late.ts', () => {
  throw new Error('no network');
});

function open(first: Screen) {
  const levels = campaignOf(3, sketches());
  const level = levels[0] as (typeof levels)[number];
  const state = newGame(level);
  const said: string[] = [];
  const played: string[] = [];
  /** The ways through the cloud, and the lands they lead to. */
  const crossed: string[] = [];
  /** What the buttons said each time they were told anew. */
  const drawn: string[][] = [];
  const menus = createMenus({
    ...{ copy: copyFor('vi'), session: { muted: false, setMuted: () => {}, setLocale: () => {} }, first },
    settings: createSettings({ all: {}, maps: {} }, level.id, 'touch'),
    hud: { focus: () => true },
    now: () => ({
      ...{ level, state, lamps: { first: ['held'] }, pace: undefined },
      ...{ levels, isAll: true, isShort: false, grade: 'middle' },
    }),
    ...{ more: async () => {}, settle: () => {}, choose: () => {} },
    sea: { places: () => [], goTo: () => {} },
    cross: (way, act, to) => {
      crossed.push(to ? `${way} to ${to.id}` : way);
      act();
    },
    play: ({ id }) => {
      played.push(id);
      menus.begin();
    },
    say: (text) => said.push(text),
    ...{ learned: () => {}, turned: () => {}, adjusted: () => {} },
    changed: () => {
      drawn.push(menus.things('')?.map(({ says }) => says ?? '') ?? []);
    },
  });
  const ids = () => menus.things('')?.map(({ id }) => id) ?? [];
  const note = () => menus.things('')?.find(({ id }) => id === 'note')?.face;
  return { menus, state, level, levels, said, played, crossed, drawn, ids, note };
}

describe('the screens without what comes later', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  it('stay where they are and say so, and ask again the next time', async () => {
    const { menus, said, ids, note } = open('title');
    menus.presses.islands?.();
    expect(menus.isMissing).toBe(false);
    expect(note()).toEqual({ as: 'note', text: 'Đang tải…' });
    await vi.waitFor(() => expect(said).toHaveLength(2));
    expect(menus.screen).toBe('title');
    expect(note()).toEqual({ as: 'note', text: 'Chưa tải được các đảo. Có mạng thì thử lại nhé.' });
    expect(ids()).toEqual(expect.arrayContaining(['go', 'islands', 'settings', 'leave']));
    expect(menus.isMissing).toBe(true);
    const again = menus.load();
    expect(menus.isMissing, 'it is on its way once more').toBe(false);
    await again;
    expect(menus.isMissing).toBe(true);
  });

  it('tell on the land that who comes is still to come, and that it did not', async () => {
    const { menus, said } = open('play');
    menus.presses.coming?.();
    expect(menus.trouble).toBe('Đang tải…');
    await vi.waitFor(() => expect(menus.trouble).toBe('Chưa xem được đợt tới. Có mạng thì thử lại nhé.'));
    expect(said, 'the line of the land is read aloud by itself').toEqual([]);
    menus.lookAway();
    expect(menus.trouble).toBeUndefined();
  });

  it('tell the end of a level on the title, with the way on', async () => {
    const warn = vi.mocked(console.warn).mockClear();
    const { menus, state, played, crossed, said, note } = open('play');
    [state.phase, state.lives, state.wave] = ['won', 18, 10];
    menus.turnTo('end');
    expect(menus.screen).toBe('title');
    const line = 'Giữ được thành! Còn 18 mạng sau 10 đợt.';
    expect(note()).toEqual({ as: 'note', text: line });
    expect(said).toEqual([line]);
    // The page is asked for again, for the next end.
    await vi.waitFor(() => expect(warn).toHaveBeenCalledTimes(1));
    expect(note(), 'and nothing is said about that').toEqual({ as: 'note', text: line });
    const go = menus.things('')?.find(({ id }) => id === 'go');
    expect(go?.says).toBe('Chơi. Hồ giữa làng');
    menus.presses.go?.();
    expect(played).toEqual(['ho-giua-lang']);
    // The same land once more has the same picture; another one comes out of the cloud.
    expect(crossed).toEqual(['over to ho-giua-lang']);
    expect(menus.screen).toBe('play');

    const lost = open('play');
    [lost.state.phase, lost.state.wave] = ['lost', 7];
    lost.menus.turnTo('end');
    expect(lost.note()).toEqual({ as: 'note', text: 'Thành bị phá. Dừng ở đợt 7.' });
  });

  it('put time off for a question only where a game would be lost', () => {
    const { menus, state, level, played, ids } = open('pause');
    menus.presses.again?.();
    expect(played, 'nothing was done, so nothing is asked').toEqual(['first']);
    const cell = goodCell(level);
    if (!cell) throw new Error('no cell');
    command(level, state, { type: 'build', player: 0, ...cell, kind: 'arrow' });
    menus.turnTo('pause');
    menus.presses.again?.();
    menus.presses.again?.();
    expect(played, 'a double tap is not an answer').toEqual(['first']);
    expect(ids()).toContain('again');
  });

  it('take a question back where it is seen, when the hub has the game stand still', () => {
    const { menus, state, level, drawn } = open('pause');
    const cell = goodCell(level);
    if (!cell) throw new Error('no cell');
    command(level, state, { type: 'build', player: 0, ...cell, kind: 'arrow' });
    menus.presses.again?.();
    expect(drawn.at(-1)?.join(' ')).toContain('Bỏ ván này?');
    menus.forget();
    expect(drawn.at(-1)?.join(' ')).not.toContain('Bỏ ván này?');
    const { length } = drawn;
    menus.forget();
    expect(drawn, 'nothing was asked').toHaveLength(length);
  });
});
