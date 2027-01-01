// The sheet of a choice at a tower: what is on it, that it stands on every glass, and what a touch on it does.
import { describe, expect, it, vi } from 'vitest';
import { type Acting, createActing } from '../client/acting.ts';
import { actionsOf } from '../client/hud/actions.ts';
import { aiming, choicesOf, choosing, moreAt, openSheet, TAKE } from '../client/hud/choices.ts';
import { around, type Looking } from '../client/hud/chosen.ts';
import { facts } from '../client/hud/facts.ts';
import { playing, type Thing } from '../client/hud/what.ts';
import { FONTS, type Glass, measureOf, type Placed, stand } from '../client/hud/where.ts';
import * as late from '../client/late.ts';
import { nameOf, seekForms } from '../client/scene/formed.ts';
import type { LevelScene } from '../client/scene/scene.ts';
import type { Settings } from '../client/settings/store.ts';
import { copyFor } from '../client/ui/copy.ts';
import { FORMS_WORDS } from '../client/ui/forms-words.ts';
import { AIMS, FORM_IDS, FORMS, type FormId } from '../content/forms.ts';
import { levelById } from '../content/levels.ts';
import type { ShooterKind } from '../content/units.ts';
import { allowed, type Command, command, start, type Tower } from '../rules/game.ts';
import type { Level } from '../rules/level.ts';
import type { Options } from '../rules/options.ts';
import { aimOf } from '../rules/shooting.ts';
import { spots } from './bot.ts';
import { apart, faults, GLASSES, inside, widthOf } from './standing.ts';

const LEVEL = levelById('duong-tach') as Level;
const [CELL, ...OTHERS] = spots(LEVEL.map);
if (!CELL) throw new Error('no cell');
const KINDS: readonly ShooterKind[] = ['arrow', 'cannon', 'frost'];

type Ask = Partial<Pick<Tower, 'kind' | 'form' | 'aim' | 'level'>> & { gold?: number; taken?: readonly FormId[] };
/** One tower of the highest level, and one for each form that is taken. */
function gameWith({ gold = 500, taken = [], ...tower }: Ask = {}, options: Partial<Options> = {}) {
  const state = start(LEVEL, options);
  state.gold = [gold];
  const plain = { player: 0, level: 2, spent: 300, cooldown: 0 } as const;
  state.towers = [
    { ...plain, kind: 'arrow', q: CELL?.q ?? 0, r: CELL?.r ?? 0, ...tower },
    ...taken.map((form, i) => {
      const { q, r } = OTHERS[i] as { q: number; r: number };
      return { ...plain, kind: FORMS[form].of, form, q, r };
    }),
  ];
  return state;
}
const worth = { crowd: 188.8, armour: 88.8, large: 88.8 };
const look = (state = gameWith(), locale: 'vi' | 'en' = 'vi', trials: Looking['trials'] = { worthOf: () => worth }) => {
  const copy = copyFor(locale);
  const cell = CELL as NonNullable<typeof CELL>;
  const words = FORMS_WORDS[locale];
  const actions = actionsOf(LEVEL, state, 0, cell, copy, moreAt(copy));
  const looking: Looking = {
    ...{ level: LEVEL, state, cell, actions, isReady: false, isPointed: false, says: 'worth', trials },
    forms: words,
  };
  return {
    ...{ copy, words, looking, actions },
    forms: (picked?: FormId) => choosing(looking, picked, words, copy),
    aims: () => aiming(looking, words, copy),
  };
};
const idsOf = (things: readonly { readonly id: string }[]) => things.map(({ id }) => id);
const at = (things: readonly Thing[], id: string) => things.find((thing) => thing.id === id);

describe('what a tower offers when no level is above its own', () => {
  it('is a last form until it has one, and an aim, each behind a button', () => {
    expect(idsOf(look().actions)).toEqual(['act-form', 'act-sell', 'act-aim', 'act-facts']);
    expect(idsOf(look(gameWith({ form: 'owl' })).actions)).toEqual(['act-sell', 'act-aim', 'act-facts']);
    expect(idsOf(look(gameWith({ level: 1 })).actions)).toEqual(['act-raise', 'act-sell', 'act-aim', 'act-facts']);
  });

  it('is neither where the game has none, and no aim for who strikes all about itself', () => {
    expect(idsOf(look(gameWith({}, { forms: 0, aims: false })).actions)).toEqual(['act-sell', 'act-facts']);
    expect(idsOf(look(gameWith({ kind: 'frost', form: 'storm' })).actions)).toEqual(['act-sell', 'act-facts']);
  });

  it('is too dear only while a form that is left costs more than there is', () => {
    const buttonOf = (ask: Ask) => look(gameWith(ask)).actions[0];
    expect(buttonOf({ gold: 199 })).toMatchObject({ can: 'dear', missing: 1 });
    expect(buttonOf({ gold: 200 })).toMatchObject({ can: 'yes', missing: 0 });
    // All are taken: one may still read why.
    expect(buttonOf({ gold: 0, taken: ['rain', 'bolt', 'owl'] })).toMatchObject({ can: 'yes', missing: 0 });
  });
});

describe('the sheet of the aims', () => {
  it('says whom the tower takes first whatever its aim: who has no poison yet, or no frost, or nobody', () => {
    for (const locale of ['vi', 'en'] as const) {
      const { frost, poison, any } = FORMS_WORDS[locale].aim;
      const noteOf = (kind: ShooterKind) => {
        const face = at(look(gameWith({ kind }), locale).aims(), 'facts')?.face;
        return face?.as === 'lent' ? (face.data as { note: string }).note : undefined;
      };
      expect(noteOf('poison')).toBe(`${poison} ${any}`);
      expect(noteOf('frost')).toBe(`${frost} ${any}`);
      for (const kind of ['arrow', 'cannon'] as const) expect(noteOf(kind), kind).toBe(any);
    }
  });
});

describe('the pictures of the last forms', () => {
  it('are the tower they are made of until their looks are here, and never a hole; then they are drawn', async () => {
    expect(nameOf({ kind: 'cannon', level: 2, form: 'oil' }), 'nobody asked for them yet').toBe('cannon2');
    const pictures = () => {
      const { forms, looking, copy } = look(gameWith({ kind: 'cannon' }));
      const tiles = forms().flatMap(({ id, face }) =>
        id.startsWith('act-form-') && face.as === 'lent' ? [(face.data as { picture: string }).picture] : [],
      );
      const [panel] = facts(looking, copy);
      return [tiles, panel?.face.as === 'facts' && panel.face.ahead.map(({ picture }) => picture)];
    };
    expect(pictures()).toEqual([Array(3).fill('cannon2'), Array(3).fill('cannon2')]);
    await seekForms();
    const own = ['oil', 'great', 'cluster'];
    expect(pictures()).toEqual([own, own]);
  });
});

describe('the sheet of the last forms', () => {
  it('says whom Mắt Cú would aim at: the strongest, unless its player said otherwise before', () => {
    for (const [aim, said] of [
      [undefined, 'nhắm con mạnh nhất.'],
      ['keep', 'nhắm con gần thành nhất.'],
      ['last', 'nhắm con đi sau cùng.'],
    ] as const) {
      const { forms, looking, copy, words } = look(gameWith(aim && { aim }));
      const [sheet, , ...tiles] = forms('owl');
      for (const { says } of [sheet, at(tiles, 'act-form-owl')] as Thing[]) expect(says).toContain(said);
      expect(sheet?.face).toMatchObject({ data: { line: `Bắn rất xa, xuyên giáp, ${said}` } });
      expect(at(forms('rain'), 'act-form-rain')?.says).toContain('Bắn ba con một lượt.');
      // And when it has it: on the card and on the panel.
      const owl = look(gameWith({ form: 'owl', ...(aim && { aim }) }));
      expect(around(owl.looking, copy).find(({ id }) => id === 'card')?.says).toContain(said);
      expect(facts(owl.looking, copy)[0]?.says).toContain(said);
      expect(aiming(owl.looking, words, copy).find(({ says = '' }) => says.includes('đang dùng'))?.id).toBe(
        `act-aim-${aim ?? 'strongest'}`,
      );
      expect(looking.state.towers[0]?.aim).toBe(aim);
    }
  });

  it('says what the rules allow, and why not', () => {
    for (const kind of KINDS)
      for (const each of ['once', 'any'] as const)
        for (const gold of [100, 500]) {
          const taken = FORM_IDS.filter((id) => FORMS[id].of === kind).slice(1, 2);
          const state = gameWith({ kind, gold, taken }, { each });
          const choices = choicesOf(LEVEL, state, state.towers[0] as Tower);
          expect(choices).toHaveLength(3);
          for (const { form, can, isTaken, missing, order } of choices) {
            expect(can).toBe(allowed(LEVEL, state, order));
            expect(isTaken).toBe(each === 'once' && taken.includes(form));
            expect(missing).toBe(Math.max(0, FORMS[form].cost - gold));
            const things = look(state).forms(form);
            expect(at(things, TAKE)?.press).toBe(can ? 'on' : 'off');
            expect(at(things, TAKE)?.says).toMatch(can ? /^Chọn / : isTaken ? /^Mỗi dạng/ : /^Còn thiếu \d+ vàng$/);
            expect(at(things, `act-form-${form}`)?.says).toMatch(isTaken ? /, Đã có rồi, / : /, \d+ vàng, /);
          }
        }
  });

  it('opens with one that can be had', () => {
    const first = (ask: Ask) => {
      const state = gameWith(ask);
      return openSheet('form', LEVEL, state, state.towers[0] as Tower, copyFor('vi')).form;
    };
    expect(first({})).toBe('rain');
    expect(first({ taken: ['rain'] })).toBe('bolt');
    expect(first({ gold: 0, taken: ['rain'] }), 'too dear can be waited for').toBe('bolt');
    expect(first({ taken: ['rain', 'bolt', 'owl'] })).toBe('rain');
  });

  it('tells a loss as it tells a gain', () => {
    const worthOf = (_: unknown, __: unknown, ___: unknown, ____: unknown, form?: FormId) =>
      form ? { crowd: 32, armour: 3.2, large: 1.6 } : { crowd: 16, armour: 3.2, large: 1.9 };
    const [sheet] = look(gameWith(), 'vi', { worthOf }).forms('rain');
    expect(sheet?.says).toContain('đợt sau, đợt 1: Lính từ 16 lên 32, Mai cứng giữ 3,2, Khổng lồ từ 1,9 xuống 1,6.');
  });

  it('asks about the same wave as the card', () => {
    const asked = new Set<number>();
    const state = gameWith();
    for (const phase of ['ready', 'wave'] as const) {
      const one = look({ ...state, wave: 3, phase });
      const card = around(one.looking, one.copy).find(({ id }) => id === 'card');
      const wave = Number(/đợt (\d+):/.exec(card?.says ?? '')?.[1]);
      expect(one.forms()[0]?.says).toContain(`đợt ${phase === 'ready' ? 'sau' : 'này'}, đợt ${wave}:`);
      asked.add(wave);
    }
    expect([...asked]).toEqual([4, 3]);
  });
});

describe('where it stands', () => {
  const lists = (['vi', 'en'] as const).flatMap((locale) => [
    ...KINDS.flatMap((kind) =>
      [{ gold: 500 }, { gold: 12, taken: ['bolt', 'cluster', 'freeze'] as const }].flatMap((ask) => {
        const { copy, forms, looking } = look(gameWith({ kind, ...ask }), locale);
        const own = choicesOf(LEVEL, looking.state, looking.state.towers[0] as Tower);
        return own.map(({ form }) => ({ name: `${locale} ${form} ${ask.gold}`, copy, things: forms(form) }));
      }),
    ),
    ...[...KINDS.map((kind) => ({ kind })), ...FORM_IDS.map((form) => ({ kind: FORMS[form].of, form }))].map(
      (tower) => {
        const { copy, aims } = look(gameWith(tower), locale);
        return { name: `${locale} aim ${tower.kind} ${'form' in tower ? tower.form : ''}`, copy, things: aims() };
      },
    ),
  ]);
  const glasses: { name: string; glass: Glass }[] = GLASSES.flatMap(([width, height, isTouch, insets]) =>
    (['small', 'auto', 'large'] as const).map((size) => ({
      name: `${width} × ${height} ${size} ${insets.top}`,
      glass: { width, height, insets, measure: measureOf(width, height, isTouch, size) },
    })),
  );
  const show = (things: readonly Thing[], glass: Glass, copy: ReturnType<typeof copyFor>, boss = false): Placed[] => {
    const block = { x: glass.width / 3, top: glass.height / 3, low: glass.height / 3 + 60, half: 30 };
    const land = playing(
      {
        ...{
          lives: 20,
          gold: 1500,
          wave: 9,
          waves: 10,
          phase: 'wave',
          speed: 1,
          isStill: false,
          note: '',
          isBook: true,
        },
        ...{ hourOf: () => 'day', coming: [], mapRatio: 0.5 },
        view: { isWhole: false, isNearest: false, hasHome: true, isSettled: true },
        ...(boss && { boss: { kind: 'mother' as const, left: 0.6, marks: [0.5] } }),
      },
      copy,
    );
    return stand([...land, ...things], { glass, widthOf, copy, pages: new Map(), near: { block, way: 'updown' } });
  };
  const textOf = ({ face }: Placed) =>
    face.as === 'lent' ? (face.data as { name?: string; why?: string; take?: string; can?: boolean }) : {};

  it('is all on every glass, in both languages, with room for each word', () => {
    const found: string[] = [];
    for (const { name: glassName, glass } of glasses)
      for (const { name, things, copy } of lists)
        for (const hasBoss of [false, true]) {
          const placed = show(things, glass, copy, hasBoss);
          const where = `${glassName}, ${name}${hasBoss ? ', a boss' : ''}`;
          for (const fault of faults(placed, glass)) found.push(`${where}: ${fault}`);
          const sheet = at(placed, 'facts') as Placed;
          const tiles = placed.filter(({ place }) => place === 'choice');
          expect(tiles).toHaveLength(4);
          for (const one of placed)
            if (['keep', 'time', 'boss'].includes(one.place) && !apart(one.box, sheet.box))
              found.push(`${where}: the sheet lies on ${one.id}`);
          for (const tile of tiles) {
            const { why = '', take, can } = textOf(tile);
            if (!inside(tile.box, sheet.box)) found.push(`${where}: ${tile.id} leaves the sheet`);
            const fit = (text: string, font: Parameters<typeof widthOf>[1], more = 0) => {
              if (widthOf(text, font) + more > tile.box.w) found.push(`${where}: "${text}" is too long`);
            };
            for (const line of tile.lines ?? []) fit(line, FONTS.name);
            fit(why, FONTS.about);
            if (take) fit(take, FONTS.button, can ? 30 + widthOf('200', FONTS.button) : 0);
          }
        }
    expect([...new Set(found)]).toEqual([]);
  });

  it('moves nothing from tile to tile, and keeps what counts for the last', () => {
    for (const { name: glassName, glass } of glasses)
      for (const kind of KINDS) {
        const { forms, copy, looking } = look(gameWith({ kind }));
        const own = choicesOf(LEVEL, looking.state, looking.state.towers[0] as Tower);
        const [first, ...rest] = own.map(({ form }) =>
          show(forms(form), glass, copy).map(({ id, box, parts }) => ({ id, box, parts })),
        );
        for (const other of rest) expect(other, glassName).toEqual(first);
        const parts = first?.find(({ id }) => id === 'facts')?.parts ?? {};
        if (parts.strengths !== undefined) expect(parts.line, `${glassName}: what it does goes last`).toBeDefined();
        // On the phones people hold most all of it is there.
        if (glass.width >= 360 && glass.height >= 640 && glass.measure <= 1.05)
          expect(Object.keys(parts).sort(), glassName).toEqual(['about', 'line', 'note', 'strengths']);
      }
  });

  it('names a tower by its form on the panel too, with what only that form does', async () => {
    await seekForms();
    for (const locale of ['vi', 'en'] as const)
      for (const form of FORM_IDS) {
        const { looking, copy, words } = look(gameWith({ kind: FORMS[form].of, form }), locale);
        const panel = facts(looking, copy)[0];
        expect(panel?.face).toMatchObject({
          title: words.names[form],
          line: words.does(form, aimOf({ form })),
        });
        expect(panel?.says).not.toMatch(/undefined|NaN/);
        for (const { glass } of glasses.filter(({ name }) => /^(360 × 740|390 × 844) auto/.test(name))) {
          const placed = show(facts(looking, copy), glass, copy).filter(({ place }) => place !== 'close');
          expect(faults(placed, glass)).toEqual([]);
        }
      }
    const { looking, copy, words } = look();
    expect(facts(looking, copy)[0]?.face).toMatchObject({
      aheadIs: words.ahead,
      ahead: [{ picture: 'rain' }, { picture: 'bolt' }, { picture: 'owl' }],
    });
  });
});

describe('a touch on it', () => {
  function acting(ask: Ask = {}, isHere = true) {
    const state = gameWith(ask);
    const land = { isOn: false };
    const seek = vi.fn();
    const orders: Command[] = [];
    const rings: string[] = [];
    const said: string[] = [];
    const focus = vi.fn(() => true);
    const one: Acting = createActing({
      ...{ level: LEVEL, me: 0, copy: copyFor('vi'), state: () => state, all: () => [], isOnLand: () => land.isOn },
      settings: {
        get: (id: string) => ({ says: 'worth', touches: 'two', where: 'updown' })[id],
      } as unknown as Settings,
      hud: { boxOf: () => ({ x: 0, y: 0, w: 1, h: 1 }), focus, glide: () => ({ x: 0, y: 0 }) },
      scene: () => ({ arrange: () => {} }) as unknown as LevelScene,
      seek,
      ...{ late: () => (isHere ? late : undefined), isMissing: () => !isHere },
      give(order) {
        orders.push(order);
        if (command(LEVEL, state, order)) one.done(order);
      },
      ...{ say: (text) => void said.push(text), ring: (sound) => void rings.push(sound), changed: () => {} },
    });
    vi.useFakeTimers();
    one.choose(CELL);
    vi.useRealTimers();
    return { one, state, orders, rings, said, focus, land, seek, shown: () => idsOf(one.things()) };
  }
  const order = { player: 0, q: CELL.q, r: CELL.r };

  it('shows a form, and only the amber button takes it', () => {
    const { one, orders, state } = acting();
    one.act('act-form', false);
    expect(one.preview()?.ghost, 'the first is shown at once').toMatchObject({ kind: 'arrow', form: 'rain' });
    for (let i = 0; i < 3; i++) one.act('act-form-owl', false);
    expect(one.preview()).toMatchObject({ ghost: { form: 'owl' }, as: 'mine' });
    expect((one.preview()?.wider ?? 0) > (one.preview()?.range ?? 0), 'it sees farther').toBe(true);
    expect(orders).toEqual([]);
    one.act(TAKE, false);
    expect(orders).toEqual([{ type: 'form', ...order, form: 'owl' }]);
    expect(state.towers[0]?.form).toBe('owl');
    expect(one.chosen, 'now one looks at the tower').toBeUndefined();
  });

  it('takes nothing by the second half of a double click, nor what is too dear', () => {
    const quick = acting();
    quick.one.act('act-form', false);
    quick.one.act(TAKE, true);
    expect(quick.orders).toEqual([]);
    const poor = acting({ gold: 10 });
    poor.one.act('act-form', false);
    poor.one.act(TAKE, false);
    expect(poor.orders).toEqual([]);
    expect(poor.rings.at(-1)).toBe('refused');
  });

  it('sets an aim at once and stays open, so that one can compare', () => {
    const { one, orders, state } = acting({ form: 'owl' });
    one.act('act-aim', false);
    const held = () => one.things().find(({ says = '' }) => says.includes('đang dùng'))?.id;
    expect(held(), 'its form says so').toBe('act-aim-strongest');
    one.act('act-aim-strongest', false);
    expect(orders).toEqual([]);
    for (const aim of AIMS) one.act(`act-aim-${aim}`, false);
    expect(state.towers[0]?.aim).toBe('last');
    expect(held()).toBe('act-aim-last');
    expect(orders).toHaveLength(4);
  });

  it('is a number by the keys, and Escape goes back one step', () => {
    const { one, shown, focus } = acting();
    vi.stubGlobal('document', { activeElement: { id: 'close' } });
    one.actAt(1);
    expect(focus).toHaveBeenLastCalledWith('close');
    one.actAt(2);
    expect(one.preview()?.ghost).toMatchObject({ form: 'bolt' });
    expect(one.stepBack()).toBe(true);
    expect(focus).toHaveBeenLastCalledWith('act-form');
    expect(shown()).toEqual(['act-form', 'act-sell', 'act-aim', 'act-facts', 'card']);
    expect(one.preview()?.ghost, 'nothing is looked at').toBeUndefined();
    vi.unstubAllGlobals();
  });

  it('goes back to the button it was opened by from any part of the sheet, for who plays by keys', () => {
    for (const [opens, tile] of [
      ['form', 'act-form-owl'],
      ['form', TAKE],
      ['aim', 'act-aim-last'],
      ['facts', 'close'],
    ] as const) {
      const { one, focus } = acting();
      one.act(`act-${opens}`, false);
      if (tile !== TAKE) one.act(tile, false);
      vi.stubGlobal('document', { activeElement: { id: tile } });
      one.stepBack();
      expect(focus, tile).toHaveBeenLastCalledWith(`act-${opens}`);
    }
    // Who has the keys elsewhere keeps them there.
    const { one, focus } = acting();
    one.act('act-form', false);
    vi.stubGlobal('document', { activeElement: { id: 'board' } });
    one.stepBack();
    expect(focus).toHaveBeenLastCalledWith('close');
    vi.unstubAllGlobals();
  });

  it('shows a form at work between two waves only, and never under a screen', () => {
    const { one, state, land } = acting();
    one.act('act-form', false);
    const hasFilm = () => one.preview()?.film !== undefined;
    for (const phase of ['ready', 'wave'] as const)
      for (const isOn of [true, false]) {
        [state.phase, land.isOn] = [phase, isOn];
        expect(hasFilm(), `${phase}, ${isOn ? 'on the land' : 'under a screen'}`).toBe(phase === 'ready' && isOn);
        expect(one.preview()?.ghost, 'the pale tower stands there all the same').toMatchObject({ form: 'rain' });
      }
    [state.phase, land.isOn] = ['ready', true];
    one.letGo();
    expect(one.preview(), 'nor without its sheet').toBeUndefined();
  });

  it('asks again for looks that did not come: with a tower that is chosen, and with a sheet', () => {
    const { one, seek } = acting();
    expect(seek).toHaveBeenCalledTimes(1);
    one.act('act-form', false);
    expect(seek).toHaveBeenCalledTimes(2);
    vi.useFakeTimers();
    one.choose(OTHERS[4]);
    vi.useRealTimers();
    expect(seek, 'a free cell needs none').toHaveBeenCalledTimes(2);
  });

  it('waits for what comes after the first picture, and the card says so', () => {
    const { shown, one } = acting({}, false);
    expect(shown()).toEqual(['act-sell', 'act-facts', 'card']);
    expect(one.things().at(-1)?.says).toContain('Chưa tải được, thử lại nhé.');
  });

  it('opens nothing that has not come, and says that too', () => {
    const { one, shown, rings, said } = acting({}, false);
    one.act('act-facts', false);
    expect([one.isBook, shown()]).toEqual([false, ['act-sell', 'act-facts', 'card']]);
    expect([rings.at(-1), said.at(-1)]).toEqual(['refused', 'Chưa tải được, thử lại nhé.']);
  });
});
