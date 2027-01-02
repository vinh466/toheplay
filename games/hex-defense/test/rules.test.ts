// The rules of a game that its map leaves to the player: where they are chosen, which game goes by them, and that a game
// by others than the map's own is free play, without lamps (hud/rules.ts, rules/options.ts).
import { describe, expect, it, vi } from 'vitest';
import { lampsOf } from '../client/campaign.ts';
import { rule, rulesRow, ruling } from '../client/hud/rules.ts';
import { settings } from '../client/hud/screens.ts';
import { PLACE_SETTINGS } from '../client/hud/settings-where.ts';
import type { Thing } from '../client/hud/what.ts';
import { measureOf, stand } from '../client/hud/where.ts';
import { createMenus } from '../client/menus.ts';
import { readSave, writeSave } from '../client/save.ts';
import { ended } from '../client/screens.ts';
import { SETTING_IDS } from '../client/settings/list.ts';
import { createSettings, readSettings } from '../client/settings/store.ts';
import { copyFor } from '../client/ui/copy.ts';
import { RULES_WORDS } from '../client/ui/rules-words.ts';
import { FIRST_LEVEL, levelById } from '../content/levels.ts';
import { start } from '../rules/game.ts';
import type { Level } from '../rules/level.ts';
import { isFree, OPTION_IDS, OPTIONS } from '../rules/options.ts';
import { faults, GLASSES, widthOf } from './standing.ts';

const LEVEL = levelById('duong-tach') as Level;
const copy = copyFor('vi');
const storeOf = (kept?: unknown) => createSettings(readSettings(kept), LEVEL.id, 'touch');
const chosenBy = (store: ReturnType<typeof storeOf>) => start(LEVEL, store.here).options;
/** Of the game that is open: nothing was done in it yet, or something was. */
const [NEW, DONE] = [
  { wave: 0, towers: [] },
  { wave: 1, towers: [] },
];
const at = (list: readonly Thing[], id: string) => list.find((thing) => thing.id === id);

describe('the rules of the next game', () => {
  it('are asked for only where the map leaves one open', () => {
    expect(rulesRow(FIRST_LEVEL, storeOf(), DONE, copy)).toEqual([]);
    const locked: Level = { ...LEVEL, options: { ...(LEVEL.options as NonNullable<Level['options']>), open: [] } };
    expect(rulesRow(locked, storeOf(), DONE, copy)).toEqual([]);
    expect(rulesRow(LEVEL, storeOf(), DONE, copy)).toMatchObject([{ id: 'rules', face: { value: 'Của map' } }]);
  });

  it('go through all values one after another, and come back to the map without a trace', () => {
    for (const id of OPTION_IDS) {
      const store = storeOf();
      const seen = OPTIONS[id].map(() => {
        const now = chosenBy(store)?.[id];
        const row = at(ruling(LEVEL, store, DONE, copy), `rule-${id}`);
        const value = RULES_WORDS.vi.list[id].values[(OPTIONS[id] as readonly unknown[]).indexOf(now)];
        expect(row?.face).toMatchObject({ value });
        rule(LEVEL, store, id);
        return now;
      });
      expect(new Set(seen).size, id).toBe(OPTIONS[id].length);
      expect(chosenBy(store)?.[id]).toBe(LEVEL.options?.[id]);
      expect(store.changed).toBe(false);
    }
  });

  it('leave a rule alone that the map keeps, and say so', () => {
    const map = { ...LEVEL, options: { ...LEVEL.options, open: ['forms'] } } as Level;
    const store = storeOf({ maps: { [LEVEL.id]: { aims: 'false' } } });
    expect(start(map, store.here).options?.aims).toBe(true);
    const row = at(ruling(map, store, DONE, copy), 'rule-aims');
    expect(row).toMatchObject({ press: 'off', face: { line: 'Map này giữ nguyên.', value: 'Có' } });
  });

  it('say before it starts that such a game gives no lamps, and lead back to the map', () => {
    const store = storeOf();
    expect(at(ruling(LEVEL, store, DONE, copy), 'rule-own')).toMatchObject({ press: 'off' });
    rule(LEVEL, store, 'each');
    rule(LEVEL, store, 'aims');
    const own = at(ruling(LEVEL, store, DONE, copy), 'rule-own');
    expect(own?.press).toBe('on');
    expect(own?.says).toContain('không có đèn');
    expect(rulesRow(LEVEL, store, DONE, copy)).toMatchObject([{ face: { value: 'Tự do' } }]);
    rule(LEVEL, store, 'own');
    expect(chosenBy(store)).toEqual(start(LEVEL, {}).options);
    expect(store.keep()).toEqual({ all: {}, maps: {} });
  });

  it('say for which game they hold: the one that is open, if nothing was done in it yet', () => {
    const store = storeOf();
    for (const isFreeNow of [false, true]) {
      for (const [state, game] of [
        [NEW, 'ván này'],
        [DONE, 'ván sau'],
      ] as const) {
        const own = at(ruling(LEVEL, store, state, copy), 'rule-own');
        for (const says of [own?.says, rulesRow(LEVEL, store, state, copy)[0]?.says])
          expect(says?.toLowerCase()).toContain(game);
        expect(own?.says?.includes('không có đèn')).toBe(isFreeNow);
      }
      rule(LEVEL, store, 'aims');
    }
  });

  it('are of this map only, stay in the save, and go with "back as it was"', () => {
    const store = storeOf();
    rule(LEVEL, store, 'forms');
    const again = createSettings(readSettings(JSON.parse(JSON.stringify(store.keep()))), LEVEL.id, 'mouse');
    expect(start(LEVEL, again.here).options?.forms).toBe(2);
    again.turnTo('elsewhere');
    expect(again.here).toEqual({});
    again.turnTo(LEVEL.id);
    again.reset();
    expect(start(LEVEL, again.here).options?.forms).toBe(3);
    // They lie with the settings of the map, so no two may have one name.
    expect(OPTION_IDS.filter((id) => (SETTING_IDS as readonly string[]).includes(id))).toEqual([]);
  });

  it('stand on every glass, in both languages', () => {
    for (const locale of ['vi', 'en'] as const) {
      const store = storeOf();
      const words = copyFor(locale);
      for (const id of OPTION_IDS) {
        const lists = [DONE, NEW].flatMap((state) => [
          ruling(LEVEL, store, state, words),
          settings(store, 'all', words, 60, rulesRow(LEVEL, store, state, words)),
        ]);
        rule(LEVEL, store, id);
        for (const list of lists)
          for (const [width, height, isTouch, insets] of GLASSES)
            for (const size of ['small', 'auto', 'large'] as const) {
              const glass = { width, height, insets, measure: measureOf(width, height, isTouch, size) };
              const placed = stand(list, { glass, widthOf, copy: words, placers: [PLACE_SETTINGS], pages: new Map() });
              expect({ locale, width, height, size, faults: faults(placed, glass) }).toMatchObject({ faults: [] });
            }
      }
    }
  });
});

describe('the way there', () => {
  it('is a row of the settings, and out of it one is in the settings again', async () => {
    const store = storeOf();
    const focus = vi.fn(() => true);
    const state = { ...start(LEVEL, {}), wave: 1 };
    /** The page keeps the save then, and tells the game. */
    const adjusted = vi.fn();
    const menus = createMenus({
      ...{
        copy,
        session: { muted: false, setMuted: () => {}, setLocale: () => {} },
        first: 'pause',
        settings: store,
        hud: { focus },
      },
      now: () => ({
        ...{ level: LEVEL, state, lamps: {}, pace: undefined, levels: [LEVEL] },
        ...{ isAll: true, isShort: false, grade: 'middle' },
      }),
      ...{ more: async () => {}, settle: () => {}, choose: () => {}, play: () => {}, say: () => {}, changed: () => {} },
      sea: { places: () => [], goTo: () => {} },
      cross: (_way, act) => act(),
      ...{ learned: () => {}, turned: () => {}, adjusted },
    });
    const has = (id: string) => at(menus.things('') ?? [], id) !== undefined;
    await menus.load();
    menus.presses.settings?.();
    expect([menus.screen, has('rules'), has('rule-forms')]).toEqual(['settings', true, false]);
    menus.presses.rules?.();
    expect([menus.screen, has('rules'), has('rule-forms')]).toEqual(['settings', false, true]);
    menus.presses['rule-aims']?.();
    expect(chosenBy(store)?.aims).toBe(false);
    expect(state.options?.aims, 'the game under way keeps its own').toBe(true);
    expect(adjusted, 'it is saved').toHaveBeenCalledTimes(1);
    menus.presses['rule-own']?.();
    expect(chosenBy(store)?.aims).toBe(true);
    expect(adjusted).toHaveBeenCalledTimes(2);
    // By its button or by the way back of the device.
    menus.presses.back?.();
    expect([menus.screen, has('rules'), focus.mock.lastCall]).toEqual(['settings', true, ['rules']]);
    menus.presses.back?.();
    expect(menus.screen).toBe('pause');
    menus.presses.settings?.();
    menus.presses.rules?.();
    menus.turnTo('play');
    menus.turnTo('settings');
    expect(has('rule-forms'), 'left from there, it does not come back by itself').toBe(false);
  });
});

describe('free play', () => {
  const won = (chosen: Parameters<typeof start>[1]) => ({ ...start(LEVEL, chosen), phase: 'won' as const, wave: 10 });

  it('is any rule that is not as the map has it, and gives no lamps', () => {
    expect(isFree(undefined, undefined)).toBe(false);
    expect(lampsOf(won({}), LEVEL)).toEqual(['held', 'whole']);
    for (const chosen of [{ forms: 2 }, { each: 'any' }, { aims: false }] as const) {
      expect(isFree(start(LEVEL, chosen).options, LEVEL.options)).toBe(true);
      expect(lampsOf(won(chosen), LEVEL)).toEqual([]);
    }
  });

  it('gives none by way of the save either', () => {
    for (const [chosen, lamps] of [
      [{}, { [LEVEL.id]: ['held', 'whole'] }],
      [{ forms: 0 }, {}],
    ] as const) {
      const save = writeSave({ speed: 1, settings: { all: {}, maps: {} }, lamps: {}, game: won(chosen) }, [LEVEL]);
      expect(readSave(JSON.parse(JSON.stringify(save)), [LEVEL])).toMatchObject({ lamps, dropped: false });
    }
  });

  it('is told at the end in the place of the lamps, and opens no island', () => {
    const levels = [LEVEL, { ...FIRST_LEVEL, id: 'after' }];
    const end = (chosen: Parameters<typeof start>[1]) =>
      ended({ levels, isAll: true, level: LEVEL, state: won(chosen) }, false, copy);
    const ids = (list: readonly Thing[]) => list.map(({ id }) => id);
    expect(ids(end({}))).toEqual(['ending', 'lamp-held', 'lamp-whole', 'next', 'again', 'islands']);
    expect(ids(end({ aims: false }))).toEqual(['ending', 'again', 'islands']);
    expect(end({ aims: false })[0]?.says).toContain('Chơi tự do: ván này không có đèn.');
  });
});
