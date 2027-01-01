// The figures (client/hud/figures.ts): what they say is what the towers did, they hold still where a finger is, and they
// find their place on every glass.
import { describe, expect, it } from 'vitest';
import { actionsOf } from '../client/hud/actions.ts';
import { IS_COUNT } from '../client/hud/brush.ts';
import { around, type Looking } from '../client/hud/chosen.ts';
import { facts } from '../client/hud/facts.ts';
import { createFigures, FRESH_MS, ORDER_MS, secondsOf, told } from '../client/hud/figures.ts';
import type { Row } from '../client/hud/figures-paint.ts';
import { playing, type Seen, type Thing } from '../client/hud/what.ts';
import { broken, FONTS, MORE, measureOf, type Placed, stand } from '../client/hud/where.ts';
import type { ValueOf } from '../client/settings/list.ts';
import { copyFor } from '../client/ui/copy.ts';
import { LEVELS } from '../content/levels.ts';
import { isShooterKind, STEPS_PER_SECOND, TOWERS, type TowerKind } from '../content/units.ts';
import { command, newGame, type State, step } from '../rules/game.ts';
import { type Hex, hexKey } from '../rules/hex.ts';
import type { Level } from '../rules/level.ts';
import { createTrials } from '../rules/trial.ts';
import { inTheThick, spots } from './bot.ts';
import { faults, widthOf } from './standing.ts';

const LEVEL = LEVELS[0] as Level;
/** With every tower. */
const ALL: Level = { ...LEVEL, towers: Object.keys(TOWERS) as TowerKind[] };
type How = ValueOf<'meter'>;
const copy = copyFor('vi');

const seenOf = (state: State): Seen => ({
  ...{ lives: 20, gold: 12_345, wave: state.wave, waves: 40, phase: state.phase, speed: 1, hourOf: () => 'day' },
  coming: [
    { enemy: 'walker', count: 18 },
    { enemy: 'shell', count: 6 },
  ],
  ...{ isStill: false, note: '', mapRatio: 0.8 },
  view: { isWhole: false, isNearest: false, hasHome: true, isSettled: true },
});
/** What stands at a tower: its buttons and its card, or its panel. */
function atTower(state: State, cell: Hex, isBook: boolean, words = copy): Thing[] {
  const actions = actionsOf(LEVEL, state, 0, cell, words);
  const looking = { level: LEVEL, state, cell, actions, isReady: false, isPointed: false, says: 'worth' } as const;
  const seen: Looking = { ...looking, trials: createTrials(LEVEL) };
  return isBook ? facts(seen, words) : around(seen, words);
}

function open(words = copy) {
  const hand = { now: 10_000, isHeld: false };
  const figures = createFigures({ me: 0, copy: words, isHeld: () => hand.isHeld, clock: () => hand.now });
  return { hand, figures };
}
const rowsIn = (list: readonly Thing[]): { id: string; row: Row }[] =>
  list.flatMap(({ id, face }) =>
    face.as === 'lent' && id.startsWith('tower-') ? [{ id, row: face.data as Row }] : [],
  );
const the = (list: readonly Thing[], id: string): Thing => {
  const found = list.find((thing) => thing.id === id);
  if (!found) throw new Error(`no ${id}`);
  return found;
};
/** Plays on, and says what the towers dealt in each step. */
function go(state: State, steps: number, after: () => void = () => {}): number[] {
  return Array.from({ length: steps }, () => {
    const events = step(LEVEL, state);
    after();
    return events.reduce((sum, event) => sum + (event.type === 'hit' ? event.took : 0), 0);
  });
}
const countOf = (thing: Thing) => (thing.face.as === 'lent' ? (thing.face.data as { count: string }).count : '');

describe('a number', () => {
  it('is one word, however large, and kept letter by letter as the other counts are', () => {
    expect([0, 7.4, 9999, 14_171, 1_234_567].map(told)).toEqual([
      '0',
      '7',
      '9999',
      '14\u00a0171',
      '1\u00a0234\u00a0567',
    ]);
    for (const value of [14_171, 1_234_567]) {
      expect(broken(`Tháp đã đánh ${told(value)}`, 1, FONTS.about, widthOf).at(-1)).toBe(told(value));
      expect(told(value)).toMatch(IS_COUNT);
    }
  });
});

describe('the meter', () => {
  it('tells what was dealt a second over the last five seconds', () => {
    const state = inTheThick(LEVEL, 9, 5, 40);
    const { hand, figures } = open();
    figures.hear(state);
    const said: number[] = [];
    for (let i = 0; i < 6; i++) {
      const dealt = go(state, 5 * STEPS_PER_SECOND, () => figures.hear(state));
      if (state.phase !== 'wave') break;
      hand.now += FRESH_MS;
      const sum = dealt.reduce((all, one) => all + one, 0);
      const now = Number(countOf(the(figures.with([], state, 'small', undefined), 'meter')));
      expect(now).toBe(Math.round(sum / 5));
      said.push(now);
    }
    expect(Math.max(...said), 'something was dealt').toBeGreaterThan(20);
  });

  it('shows the same for half a second, so that it can be read', () => {
    const state = inTheThick(LEVEL, 9, 5, 200);
    const { hand, figures } = open();
    const shown = new Set<string>();
    for (let i = 0; i < 40; i++) {
      go(state, 1, () => figures.hear(state));
      hand.now += 50;
      shown.add(JSON.stringify(figures.with([], state, 'open', undefined)));
    }
    // Two seconds of a wave, forty looks at it.
    expect(shown.size).toBeGreaterThan(1);
    expect(shown.size).toBeLessThanOrEqual(2000 / FRESH_MS + 1);
  });

  it('is there only for who has towers and wants it, and in a game that is counted', () => {
    const thick = inTheThick(LEVEL, 3, 2, 100);
    const { figures } = open();
    const ids = (state: State, how: How) => figures.with([], state, how, undefined).map(({ id }) => id);
    expect(ids(thick, 'small')).toEqual(['meter']);
    expect(ids(thick, 'open')).toHaveLength(5);
    expect(ids(thick, 'after')).toEqual([]);
    expect(ids(thick, 'off')).toEqual([]);
    const { tally: _tally, ...uncounted } = thick;
    expect(ids(uncounted, 'open')).toEqual([]);
    const bare = newGame(LEVEL);
    expect(ids(bare, 'open'), 'before the first wave').toEqual([]);
    command(LEVEL, bare, { type: 'wave', player: 0 });
    go(bare, 30);
    expect(ids(bare, 'open'), 'without a tower').toEqual([]);
    const { towers } = thick;
    const lit = { ...thick, towers: towers.map((tower) => ({ ...tower, kind: 'lamp' as const })) };
    for (const how of ['small', 'open'] as const) expect(ids(lit, how), 'with nothing that shoots').toEqual([]);
    expect(ids({ ...lit, towers: [...lit.towers, ...towers.slice(0, 1)] }, 'small')).toEqual(['meter']);
  });

  it('opens and folds by a touch, and begins as the setting says', () => {
    const state = inTheThick(LEVEL, 3, 2, 100);
    const { figures } = open();
    const isOpen = (how: How) => figures.with([], state, how, undefined).length > 1;
    expect(isOpen('small')).toBe(false);
    expect(figures.press('meter')).toBe('folded');
    expect(isOpen('small')).toBe(true);
    figures.press('meter');
    expect(isOpen('small')).toBe(false);
    expect(isOpen('open')).toBe(true);
    figures.press('meter');
    expect(isOpen('open')).toBe(false);
    expect(figures.press('pause')).toBeUndefined();
  });

  it('does not open by itself between two waves, for then one builds', () => {
    const state = inTheThick(LEVEL, 3, 2, 100_000);
    const { figures } = open();
    const count = () => figures.with([], state, 'open', undefined).length;
    expect([state.phase, count()]).toEqual(['ready', 1]);
    figures.press('meter');
    expect(count()).toBeGreaterThan(1);
  });
});

describe('the list of the towers', () => {
  it('has the strongest first, in the numbers of the tally, and leads to each', () => {
    const state = inTheThick(LEVEL, 12, 6, 500);
    const { figures } = open();
    const rows = rowsIn(figures.with([], state, 'open', undefined));
    const worth = ({ id }: { id: string }) => state.tally?.towers[id.slice('tower-'.length)]?.wave ?? Number.NaN;
    expect(rows).toHaveLength(12);
    expect(rows.map(worth)).toEqual(rows.map(worth).toSorted((a, b) => b - a));
    expect(rows.map(({ row }) => row.count)).toEqual(rows.map((row) => told(worth(row))));
    expect(rows[0]?.row.share).toBe(1);
    for (const { id } of rows) expect(`tower-${hexKey(figures.press(id) as Hex)}`).toBe(id);
  });

  it('moves no row within two seconds, nor while a finger or a mouse is on it', () => {
    const state = inTheThick(LEVEL, 12, 6, 200);
    const { hand, figures } = open();
    const orders: { at: number; isHeld: boolean; order: string }[] = [];
    let counts = '';
    for (let i = 0; i < 400; i++) {
      go(state, 1, () => figures.hear(state));
      hand.now += 50;
      hand.isHeld = i > 200 && i < 320;
      const rows = rowsIn(figures.with([], state, 'open', undefined));
      const order = rows.map(({ id }) => id).join(' ');
      if (orders.at(-1)?.order !== order) orders.push({ at: hand.now, isHeld: hand.isHeld, order });
      const said = rows.map(({ row }) => row.count).join(' ');
      if (i === 201) counts = said;
      if (i === 319) expect(said, 'its numbers go on').not.toBe(counts);
    }
    expect(orders.length, 'the order does change').toBeGreaterThan(2);
    expect(orders.filter(({ isHeld }) => isHeld)).toEqual([]);
    orders.forEach(({ at }, i) => {
      if (i > 0) expect(at - (orders[i - 1]?.at ?? 0)).toBeGreaterThanOrEqual(ORDER_MS);
    });
  });

  it('keeps its order when a tower comes or goes', () => {
    const state = inTheThick(LEVEL, 8, 6, 400);
    const { figures } = open();
    const order = () => rowsIn(figures.with([], state, 'open', undefined)).map(({ id }) => id);
    const before = order();
    const [, second = ''] = before;
    const { q, r } = figures.press(second) as Hex;
    command(LEVEL, state, { type: 'sell', player: 0, q, r });
    expect(order()).toEqual(before.filter((id) => id !== second));
    const free = spots(LEVEL.map).at(-1) as Hex;
    command(LEVEL, state, { type: 'build', player: 0, q: free.q, r: free.r, kind: 'arrow' });
    expect(order()).toEqual([...before.filter((id) => id !== second), `tower-${hexKey(free)}`]);
  });

  it('gives way to a chosen cell and to the panel of a tower', () => {
    const state = inTheThick(LEVEL, 5, 4, 200);
    const { figures } = open();
    const cell = state.towers[0] as Hex;
    const ids = (things: Thing[], chosen?: Hex) => figures.with(things, state, 'open', chosen).map(({ id }) => id);
    expect(ids(atTower(state, cell, false), cell)).toContain('meter');
    expect(ids(atTower(state, cell, false), cell)).not.toContain('meter-sheet');
    // It would open nothing there, so it is no button, and does not say it is one.
    const meterAt = (chosen?: Hex) => the(figures.with([], state, 'open', chosen), 'meter');
    expect(meterAt(cell)).toMatchObject({ press: 'off', says: expect.stringMatching(/mỗi giây\.$/) });
    expect(meterAt()).toMatchObject({ press: 'on', says: expect.stringMatching(/Thu lại$/) });
    expect(ids(atTower(state, cell, true), cell)).toEqual(['facts', 'close']);
  });
});

describe('what a tower did', () => {
  const state = inTheThick(LEVEL, 9, 6, 500);
  /** One that can still be raised, with ice or without. */
  const towerOf = (isHelping: boolean): Hex => {
    const found = state.towers.find(
      ({ kind, level }) => (kind === 'frost') === isHelping && level + 1 < TOWERS[kind].length,
    );
    if (!found) throw new Error('no such tower');
    return found;
  };

  it('stands on its card where nothing else has to be said', () => {
    const { figures } = open();
    const cell = towerOf(false);
    const hintOf = (list: readonly Thing[]) => {
      const { face } = the(list, 'card');
      return face.as === 'card' ? face.hint : '';
    };
    const plain = atTower(state, cell, false);
    expect(hintOf(plain)).toBe('');
    expect(hintOf(figures.with(plain, state, 'off', cell))).toMatch(/^Đang đánh \d+\/giây$/);
    expect(the(figures.with(plain, state, 'off', cell), 'card').says).toMatch(/Đang đánh \d+\/giây$/);
    const said = plain.map((thing) =>
      thing.face.as === 'card' ? { ...thing, face: { ...thing.face, hint: 'Còn thiếu 5 vàng' } } : thing,
    );
    expect(hintOf(figures.with(said, state, 'off', cell))).toBe('Còn thiếu 5 vàng');
  });

  it('stands on the card of the highest level too, in place of the words that say so, which its panel has', () => {
    const [cell] = spots(LEVEL.map).slice(-1) as [Hex];
    const both = structuredClone(state);
    both.gold[0] = 100_000;
    command(LEVEL, both, { type: 'build', player: 0, q: cell.q, r: cell.r, kind: 'frost' });
    while (command(LEVEL, both, { type: 'upgrade', player: 0, q: cell.q, r: cell.r }));
    const { figures } = open();
    const [card, book] = [atTower(both, cell, false), atTower(both, cell, true)];
    // Until the figures are there, and before the first wave, it says what it always said.
    expect(the(card, 'card').face).toMatchObject({ hint: copy.highest });
    expect(the(figures.with(card, both, 'small', cell), 'card').face).toMatchObject({
      hint: expect.stringMatching(/^Đang đánh \d+\/giây, cả nhờ băng$/),
    });
    expect(the(card, 'card').says).toContain(copy.highest);
    expect(the(figures.with(card, both, 'small', cell), 'card').says).toContain(copy.highest);
    const glass = { width: 412, height: 763, insets: { top: 0, right: 0, bottom: 0, left: 0 }, measure: 1 };
    const near = { block: { x: 200, top: 300, low: 360, half: 30 }, way: 'updown' } as const;
    const placed = stand(figures.with(book, both, 'small', cell), { glass, widthOf, copy, pages: new Map(), near });
    expect(placed.find(({ id }) => id === 'facts')).toMatchObject({
      face: { ahead: [], aheadIs: copy.highest },
      parts: { did: expect.any(Number), aheadIs: expect.any(Number) },
    });
  });

  it('begins at nothing for a tower built where another was sold, and in each wave', () => {
    const running = inTheThick(LEVEL, 9, 6, 0);
    const { hand, figures } = open();
    go(running, 20 * STEPS_PER_SECOND, () => figures.hear(running));
    const works = Object.entries(running.tally?.towers ?? {});
    const [key] = works.toSorted(([, a], [, b]) => b.wave - a.wave)[0] ?? ['', undefined];
    const cell = running.towers.find((tower) => hexKey(tower) === key) as Hex;
    const now = () => {
      hand.now += FRESH_MS;
      const { face } = the(figures.with(atTower(running, cell, true), running, 'small', cell), 'facts');
      return Number((face.as === 'facts' ? face.did?.rows : undefined)?.find(([name]) => name === 'Mỗi giây')?.[1]);
    };
    expect(now(), 'the one before it did a lot').toBeGreaterThan(5);
    command(LEVEL, running, { type: 'sell', player: 0, q: cell.q, r: cell.r });
    command(LEVEL, running, { type: 'build', player: 0, q: cell.q, r: cell.r, kind: 'arrow' });
    expect(now()).toBe(0);
    for (let i = 0; i < 5 && running.phase === 'wave'; i++) {
      go(running, STEPS_PER_SECOND, () => figures.hear(running));
      // Over five seconds, or half a second more: it looks twice a second.
      const all = running.tally?.towers[key]?.wave ?? 0;
      const said = now();
      expect(said).toBeGreaterThanOrEqual(Math.floor(all / 5.5));
      expect(said).toBeLessThanOrEqual(Math.ceil(all / 5));
    }
    expect(running.tally?.towers[key]?.wave, 'the new one dealt something').toBeGreaterThan(0);
  });

  it("does not take what a friend's tower did in the last wave for less than nothing in this one", () => {
    // Only the friend builds, so one's own sum stands at nothing from wave to wave.
    const both = newGame(LEVEL, 2);
    const [cell] = spots(LEVEL.map) as [Hex];
    const { hand, figures } = open();
    command(LEVEL, both, { type: 'build', player: 1, q: cell.q, r: cell.r, kind: 'arrow' });
    command(LEVEL, both, { type: 'wave', player: 0 });
    while (both.phase === 'wave') go(both, 1, () => figures.hear(both));
    expect(both.tally?.towers[hexKey(cell)]?.wave).toBeGreaterThan(0);
    command(LEVEL, both, { type: 'wave', player: 0 });
    go(both, 1, () => figures.hear(both));
    hand.now += FRESH_MS;
    expect(the(figures.with(atTower(both, cell, true), both, 'small', cell), 'facts').says).toContain('Mỗi giây 0,');
  });

  it('says of a tower with ice that what it made possible counts for it', () => {
    const { figures } = open();
    const [helps, plain] = [towerOf(true), towerOf(false)];
    const did = (cell: Hex) => {
      const { face } = the(figures.with(atTower(state, cell, true), state, 'off', cell), 'facts');
      return face.as === 'facts' ? face.did : undefined;
    };
    const work = state.tally?.towers[hexKey(helps)];
    expect(did(helps)?.about).toContain('băng giúp tháp khác');
    expect(Object.fromEntries(did(helps)?.rows ?? [])).toMatchObject({
      'Đợt này': told(work?.wave ?? 0),
      'Cả ván': told(work?.all ?? 0),
      'Đã hạ': `${work?.felled} con`,
      'Giữ chậm': `${told(secondsOf(work?.held ?? 0))} giây`,
      'Nhờ băng': told(work?.added ?? 0),
    });
    expect(work?.held, 'it held someone').toBeGreaterThan(0);
    expect(did(plain)?.about).not.toContain('băng');
    expect(did(plain)?.rows.map(([name]) => name)).toEqual(['Mỗi giây', 'Đợt này', 'Cả ván', 'Đã hạ']);
  });

  it('leaves a card and a panel alone before the first wave', () => {
    const { figures } = open();
    const fresh = newGame(LEVEL);
    const cell = spots(LEVEL.map)[0] as Hex;
    command(LEVEL, fresh, { type: 'build', player: 0, q: cell.q, r: cell.r, kind: 'arrow' });
    for (const isBook of [true, false]) {
      const list = atTower(fresh, cell, isBook);
      expect(figures.with(list, fresh, 'small', cell)).toEqual(list);
    }
  });
});

describe('where the figures stand', () => {
  const none = { top: 0, right: 0, bottom: 0, left: 0 };
  const side = { top: 0, right: 47, bottom: 21, left: 47 };
  const GLASSES = [
    [320, 568, true, none],
    [360, 640, true, none],
    [390, 844, true, { top: 47, right: 0, bottom: 34, left: 0 }],
    [412, 763, true, none],
    [484, 1070, true, none],
    [568, 320, true, none],
    [667, 300, true, side],
    [740, 285, true, none],
    [740, 360, true, none],
    [844, 390, true, side],
    [500, 500, false, none],
    [768, 1024, true, none],
    [1024, 600, false, none],
    [1366, 700, false, none],
    [1920, 1000, false, none],
  ] as const;
  const running = inTheThick(LEVEL, 20, 9, 400);
  const resting = inTheThick(LEVEL, 20, 6, 100_000);

  /** What a row and the meter say fits into them. */
  function overflows(placed: readonly Placed[]): string[] {
    return placed.flatMap(({ id, box, face }) => {
      if (face.as !== 'lent') return [];
      if (id === 'meter') {
        const { count, unit } = face.data as { count: string; unit: string };
        const wide = 24 + widthOf(count, FONTS.tile) + widthOf(unit, FONTS.about);
        return wide + 12 > box.w ? [`${id}: ${count}${unit}`] : [];
      }
      if (!id.startsWith('tower-')) return [];
      // Its level is left out where that is too long.
      const { short, count } = face.data as Row;
      const wide = widthOf(short, FONTS.about) + widthOf(count, FONTS.value);
      return wide + 6 > box.w - 53 ? [`${id}: ${short} ${count}`] : [];
    });
  }

  for (const [width, height, isTouch, insets] of GLASSES)
    it(`${width} × ${height}: nothing on another, nothing off the glass, and at least a row`, () => {
      for (const size of ['small', 'auto', 'large'] as const)
        for (const locale of ['vi', 'en'] as const)
          for (const isWhole of [true, false])
            for (const state of [running, resting]) {
              const words = copyFor(locale);
              const glass = { width, height, insets, measure: measureOf(width, height, isTouch, size) };
              const seen = seenOf(state);
              const base = playing({ ...seen, view: { ...seen.view, isWhole } }, words);
              const { figures } = open(words);
              figures.with(base, state, 'small', undefined);
              figures.press('meter');
              const at = (things: readonly Thing[]) => stand(things, { glass, widthOf, copy: words, pages: new Map() });
              const placed = at(figures.with(base, state, 'small', undefined));
              const what = `${size} ${locale} ${isWhole} ${state.phase}`;
              expect({ what, faults: [...faults(placed, glass), ...overflows(placed)] }).toEqual({ what, faults: [] });
              const rows = placed.filter(({ id }) => id.startsWith('tower-')).length;
              // Only on the smallest phones with everything made large there may be none for the list.
              const isTight = Math.min(width, height) <= 320 && size === 'large';
              const meter = placed.find(({ id }) => id === 'meter');
              expect({ what, isRight: rows >= 1 || (isTight && meter?.press === 'off') }).toEqual({
                what,
                isRight: true,
              });
              // At a tower its card has the room, and the meter stays where it was.
              const cell = state.towers[0] as Hex;
              const folded = at(figures.with(base, state, 'small', cell));
              const [open_, shut] = [placed, folded].map((one) => one.find(({ id }) => id === 'meter')?.box);
              expect([shut?.x, shut?.y]).toEqual([open_?.x, open_?.y]);
            }
    });

  it('leaves the corner of the small map free until that comes, so that nothing moves then', () => {
    for (const [width, height, isTouch, insets] of GLASSES)
      for (const how of ['small', 'open'] as const) {
        const { figures } = open();
        const glass = { width, height, insets, measure: measureOf(width, height, isTouch, 'auto') };
        const at = (isMapLate: boolean) => {
          const list = figures.with(playing({ ...seenOf(running), isMapLate }, copy), running, how, undefined);
          return stand(list, { glass, widthOf, copy, pages: new Map() }).map(({ id, box }) => ({ id, box }));
        };
        const what = `${width} × ${height} ${how}`;
        expect({ what, placed: at(true) }).toEqual({ what, placed: at(false).filter(({ id }) => id !== 'map') });
      }
  });

  it('turns to the towers there is no room for', () => {
    const { figures } = open();
    const glass = { width: 412, height: 763, insets: none, measure: 1 };
    const list = figures.with(playing(seenOf(running), copy), running, 'open', undefined);
    const shown = (page: number) =>
      stand(list, { glass, widthOf, copy, pages: new Map([[`${MORE}meter`, page]]) }).map(({ id }) => id);
    expect(shown(0)).toContain(`${MORE}meter`);
    const seen = new Set([0, 1, 2, 3, 4].flatMap(shown));
    for (const { id } of rowsIn(list)) expect(seen).toContain(id);
  });

  it('tells of the last wave after it: below who comes next, or by the meter where that line has no room', () => {
    const plain = playing(seenOf(resting), copy);
    const told: Record<string, boolean> = {};
    for (const [width, height, isTouch, insets] of GLASSES)
      for (const size of ['small', 'auto', 'large'] as const) {
        const { figures } = open();
        const glass = { width, height, insets, measure: measureOf(width, height, isTouch, size) };
        const at = (things: readonly Thing[]) => stand(things, { glass, widthOf, copy, pages: new Map() });
        const [before, placed] = [at(plain), at(figures.with(plain, resting, 'after', undefined))];
        const coming = (list: readonly Placed[]) => list.find(({ id }) => id === 'coming');
        const isTold = coming(placed)?.row?.past !== undefined;
        const what = `${width} × ${height} ${size}`;
        // Without room it moves nothing.
        if (!isTold) expect({ what, box: coming(placed)?.box }).toEqual({ what, box: coming(before)?.box });
        const meters = placed.filter(({ id }) => id.startsWith('meter')).map(({ id }) => id);
        expect({ what, meters, faults: faults(placed, glass) }).toEqual({
          what,
          meters: isTold ? [] : ['meter'],
          faults: [],
        });
        told[what] = isTold;
      }
    expect(told).toMatchObject({ '412 × 763 auto': true, '844 × 390 auto': false, '1366 × 700 auto': true });
    const { figures } = open();
    const list = figures.with(plain, resting, 'after', undefined);
    expect(the(list, 'coming').says).toMatch(/Đợt 6: tháp đánh [\d\s]+, /);
    expect(countOf(the(list, 'meter'))).toMatch(/^[\d\s]+$/);
    const ids = figures.with(playing(seenOf(running), copy), running, 'after', undefined).map(({ id }) => id);
    expect(ids, 'not while a wave runs').not.toContain('meter');
  });

  const PHONES = [
    [360, 640, none],
    [375, 667, none],
    [412, 763, none],
    [844, 390, side],
    [932, 430, side],
  ] as const;
  for (const [width, height, insets] of PHONES)
    it(`${width} × ${height}: stands in the panel of a tower, for every kind and level`, () => {
      const glass = { width, height, insets, measure: measureOf(width, height, true, 'auto') };
      const near = { block: { x: width / 2, top: height / 2, low: height / 2 + 60, half: 30 }, way: 'updown' } as const;
      const free = spots(LEVEL.map).at(-1) as Hex;
      for (const locale of ['vi', 'en'] as const)
        for (const kind of Object.keys(TOWERS) as TowerKind[])
          TOWERS[kind].forEach((_, level) => {
            const words = copyFor(locale);
            const state = structuredClone(running);
            state.gold[0] = 100_000;
            command(ALL, state, { type: 'build', player: 0, q: free.q, r: free.r, kind });
            for (let i = 0; i < level; i++) command(ALL, state, { type: 'upgrade', player: 0, q: free.q, r: free.r });
            const above = playing({ ...seenOf(state), isBook: true }, words);
            const things = [...above, ...atTower(state, free, true, words)];
            const at = (list: readonly Thing[]) => {
              const placed = stand(list, { glass, widthOf, copy: words, pages: new Map(), near });
              // What closes the panel lies on it on purpose.
              const alone = placed.filter(({ place }) => place !== 'close');
              const parts = placed.find(({ id }) => id === 'facts')?.parts;
              return { faults: faults(alone, glass), did: parts?.did !== undefined };
            };
            const what = `${locale} ${kind} ${level}`;
            const counted = at(open(words).figures.with(things, state, 'small', free));
            expect({ what, ...counted }).toEqual({ what, faults: at(things).faults, did: isShooterKind(kind) });
          });
    });
});
