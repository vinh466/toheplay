// The screens when the network is bad: what comes after the first picture did not come. Then the title, the land and the
// pause must do, and whoever asks for more is told.
import { describe, expect, it, vi } from 'vitest';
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
  const menus = createMenus({
    ...{ copy: copyFor('vi'), session: { muted: false, setMuted: () => {} }, first, levels },
    settings: createSettings({ all: {}, maps: {} }, level.id, 'touch'),
    hud: { focus: () => true },
    now: () => ({ level, state, lamps: { first: ['held'] }, pace: undefined }),
    sea: { places: () => [], goTo: () => {}, dive: (_, done) => done() },
    play: ({ id }) => {
      played.push(id);
      menus.begin();
    },
    say: (text) => said.push(text),
    ...{ learned: () => {}, turned: () => {}, adjusted: () => {}, changed: () => {} },
  });
  const ids = () => menus.things('')?.map(({ id }) => id) ?? [];
  const note = () => menus.things('')?.find(({ id }) => id === 'note')?.face;
  return { menus, state, level, levels, said, played, ids, note };
}

describe('the screens without what comes later', () => {
  it('stay where they are and say so, and ask again the next time', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { menus, said, ids, note } = open('title');
    menus.presses.islands?.();
    await vi.waitFor(() => expect(said).toHaveLength(1));
    expect(menus.screen).toBe('title');
    expect(note()).toEqual({ as: 'note', text: 'Chưa tải được các đảo. Có mạng thì thử lại nhé.' });
    expect(ids()).toEqual(expect.arrayContaining(['go', 'islands', 'settings', 'leave']));
  });

  it('tell the end of a level on the title, with the way on', () => {
    const { menus, state, played } = open('play');
    state.phase = 'won';
    menus.turnTo('end');
    expect(menus.screen).toBe('title');
    const go = menus.things('')?.find(({ id }) => id === 'go');
    expect(go?.says).toBe('Chơi. Hồ giữa làng');
    menus.presses.go?.();
    expect(played).toEqual(['ho-giua-lang']);
    expect(menus.screen).toBe('play');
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
});
