// What can be done at a chosen cell, and how it is told. Where it stands is asked in near.test.ts, about every land.
import { describe, expect, it } from 'vitest';
import { actionsOf, factsOf } from '../client/hud/actions.ts';
import { around } from '../client/hud/chosen.ts';
import { facts } from '../client/hud/facts.ts';
import type { Thing } from '../client/hud/what.ts';
import { copyFor } from '../client/ui/copy.ts';
import { FIRST_LEVEL, LEVELS } from '../content/levels.ts';
import {
  isShooterKind,
  lightOf,
  type Poison,
  type Shooter,
  STEPS_PER_SECOND,
  TOWERS,
  type TowerKind,
} from '../content/units.ts';
import { allowed, command, newGame, type State } from '../rules/game.ts';
import { type Hex, hexKey } from '../rules/hex.ts';
import type { Level } from '../rules/level.ts';
import { litBy } from '../rules/light.ts';
import { roadSeen } from '../rules/worth.ts';
import { spots } from './bot.ts';
import { copy, FULL, free, lookingAt, stateOf } from './cell.ts';

describe('what can be done at a cell', () => {
  const [cell] = free(FIRST_LEVEL) as unknown as [Hex];

  it('is what the rules allow, and what is too dear says by how much', () => {
    for (const gold of [0, 60, 500])
      for (const isBuilt of [false, true]) {
        const state = { ...stateOf(FIRST_LEVEL, cell, isBuilt), gold: [gold] };
        for (const { order, can, missing, price = 0 } of actionsOf(FIRST_LEVEL, state, 0, cell, copy)) {
          if (!order) continue;
          expect(can === 'yes').toBe(allowed(FIRST_LEVEL, state, order));
          expect(missing).toBe(can === 'yes' ? 0 : price - gold);
        }
      }
  });

  it('is nothing on a road, and only to read at a friend’s tower', () => {
    const road = FIRST_LEVEL.map.cells.find(({ ground }) => ground === 'road') as Hex;
    expect(actionsOf(FIRST_LEVEL, newGame(FIRST_LEVEL), 0, road, copy)).toEqual([]);
    const state = stateOf(FIRST_LEVEL, cell, true);
    const friend = { ...state, gold: [500, 500], towers: state.towers.map((tower) => ({ ...tower, player: 1 })) };
    expect(actionsOf(FIRST_LEVEL, friend, 0, cell, copy).map(({ id }) => id)).toEqual(['act-facts']);
  });

  it('has a name, words and facts for every tower and level, in both languages', () => {
    for (const words of [copy, copyFor('en')])
      for (const kind of Object.keys(TOWERS) as TowerKind[])
        TOWERS[kind].forEach((_, level) => {
          const told = factsOf({ kind, level }, words);
          expect(told.length).toBeGreaterThan(isShooterKind(kind) ? 3 : 0);
          for (const [name, value] of told) expect(name && value).not.toMatch(/undefined|NaN/);
        });
  });

  it('is for one that poisons what an enemy loses each second and for how long, for its dart takes nothing', () => {
    const told = Object.fromEntries(factsOf({ kind: 'poison', level: 0 }, copy));
    const { damage, every, lasts } = (TOWERS.poison[0] as Shooter).poison as Poison;
    expect(told).toMatchObject({
      'Mất máu': `${(damage * STEPS_PER_SECOND) / every}/giây`,
      'Ngấm trong': `${lasts / STEPS_PER_SECOND} giây`,
    });
    expect(told).not.toHaveProperty('Mỗi phát');
  });

  it('tells on the card set to numbers how long poison works, in one line with what it takes, before and after', () => {
    const [low, high] = TOWERS.poison as unknown as readonly [Shooter, Shooter];
    const each = ({ poison }: Shooter) => {
      const { damage, every } = poison as Poison;
      return (damage * STEPS_PER_SECOND) / every;
    };
    const state = { ...stateOf(FIRST_LEVEL, cell, true), gold: [900] };
    state.towers = state.towers.map((one) => ({ ...one, kind: 'poison', level: 0 }));
    for (const [words, line] of [
      [copy, 'Ngấm 8 giây'],
      [copyFor('en'), 'Drains for 8 s'],
    ] as const) {
      const numbersOf = (by?: string) => {
        const looking = { ...lookingAt(FIRST_LEVEL, state, cell, by), says: 'numbers' } as const;
        const face = around(looking, words).find(({ id }) => id === 'card')?.face;
        return face?.as === 'card' ? face.numbers : undefined;
      };
      const unit = words.act.fact.each('').trim();
      expect(numbersOf()?.[0]).toEqual([line, `${each(low)}${unit}`]);
      expect(numbersOf('act-raise')?.[0]).toEqual([line, `${each(low)} → ${each(high)}${unit}`]);
      expect(numbersOf()).toHaveLength(3);
    }
  });

  it('is for one that lights how much of the road it lights, for it fells nobody', () => {
    const at = spots(FULL.map)[0] as Hex;
    const plain = stateOf(FULL, at, true);
    const state = { ...plain, towers: plain.towers.map((one) => ({ ...one, kind: 'lamp', level: 0 }) as const) };
    const road = ['Soi đường', `${roadSeen(FULL, at, lightOf(TOWERS.lamp[0]))} ô`];
    const faceOf = (list: readonly Thing[], id: string) => list.find((thing) => thing.id === id)?.face;
    for (const says of ['worth', 'numbers'] as const) {
      const cardOf = (by?: string) => faceOf(around({ ...lookingAt(FULL, state, at, by), says }, copy), 'card');
      expect(cardOf()).toMatchObject({ numbers: [road, ['Soi xa', '2 ô']] });
      expect(cardOf('act-raise')).toMatchObject({
        numbers: [
          ['Soi thêm', expect.stringMatching(/^\d+ ô$/)],
          ['Soi xa', '2 → 2,7 ô'],
        ],
      });
      expect(cardOf('act-raise')).not.toHaveProperty('strengths');
    }
    expect(faceOf(facts(lookingAt(FULL, state, at), copy), 'facts')).toMatchObject({
      ...{ about: '', strengths: [] },
      rows: [['Soi xa', '2 ô'], road],
    });
  });

  it('counts of the road only what is dark without it: beside the keep and other lamps that may be nothing', () => {
    const dark = LEVELS.find(({ look: { hours } }) => hours.some(({ hour }) => hour === 'night')) as Level;
    const state: State = { ...newGame(dark), gold: [100_000] };
    const roadLit = () => {
      const lit = litBy(dark.map, state.towers);
      return dark.map.cells.filter((cell) => cell.ground === 'road' && lit.has(hexKey(cell))).length;
    };
    /** What the card says, and then what the order does. */
    const compare = ({ q, r }: Hex, by: 'act-lamp' | 'act-raise') => {
      const card = around(lookingAt(dark, state, { q, r }, by), copy).find(({ id }) => id === 'card')?.face;
      const said = card?.as === 'card' ? card.numbers?.[0] : undefined;
      const [before, towers] = [roadLit(), state.towers];
      const at = { player: 0, q, r };
      const order =
        by === 'act-raise' ? ({ type: 'upgrade', ...at } as const) : ({ type: 'build', ...at, kind: 'lamp' } as const);
      expect(command(dark, state, order)).toBe(true);
      expect(said, `${by} at ${q},${r}`).toEqual(['Soi thêm', `${roadLit() - before} ô`]);
      return { more: roadLit() - before, undo: () => Object.assign(state, { towers }) };
    };
    const more = spots(dark.map).map((cell) => {
      const { more, undo } = compare(cell, 'act-lamp');
      undo();
      return more;
    });
    expect(Math.min(...more), 'beside the keep').toBe(0);
    expect(Math.max(...more)).toBeGreaterThan(5);
    const some = spots(dark.map).filter((_, i) => i % 9 === 0);
    for (const cell of some) for (const by of ['act-lamp', 'act-raise', 'act-raise'] as const) compare(cell, by);
  });

  it('is spoken as it is seen: old and new, what is missing, and what the next touch does', () => {
    const state = { ...stateOf(FIRST_LEVEL, cell, true), gold: [60] };
    const list = around(lookingAt(FIRST_LEVEL, state, cell, 'act-raise'), copy);
    const says = (id: string) => list.find((thing) => thing.id === id)?.says;
    expect(says('act-raise')).toBe('Nâng, 160 vàng, Còn thiếu 100 vàng');
    expect(says('card')).toContain('Lính từ 7,4 lên 7,4');
    expect(says('card')).toContain('Còn thiếu 100 vàng');
    const sell = around(lookingAt(FIRST_LEVEL, state, cell, 'act-sell'), copy).find(({ id }) => id === 'act-sell');
    expect(sell?.says).toBe('Bán thật?, được lại 133 vàng');
  });
});
