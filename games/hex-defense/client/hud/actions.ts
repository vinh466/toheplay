// What can be done at a chosen cell, and what a tower is, as plain lists. Buttons, keys, the card and what is spoken
// read the same ones, and none of them knows a tower by name: a new tower, or another thing to do, is a line here or in
// content/units.ts.
import { isShooter, STEPS_PER_SECOND, TOWERS, type TowerKind } from '../../content/units.ts';
import { allowed, type Command, type State, sellValue, towerAt, upgradeCost } from '../../rules/game.ts';
import { type Hex, hexKey, UNIT } from '../../rules/hex.ts';
import type { Level } from '../../rules/level.ts';
import type { Copy } from '../ui/copy.ts';

/** A tower at one of its levels, from 0. */
export interface Form {
  readonly kind: TowerKind;
  readonly level: number;
}

export interface Action {
  readonly id: `act-${string}`;
  /** What builds or raises is above the block, as many as have room there, and the rest below it. */
  readonly side: 'above' | 'below';
  readonly name: string;
  /** What it takes, or gives back. */
  readonly price?: number;
  readonly gain?: number;
  /** `dear`: not yet, for want of gold. It can be looked at all the same. */
  readonly can: 'yes' | 'dear';
  /** How much gold is missing. */
  readonly missing: number;
  /** What it does. Without one it opens something. */
  readonly order?: Command;
  /** What will stand there. */
  readonly form?: Form;
  /** One touch is never enough: what it does cannot be taken back. */
  readonly asks?: true;
}

/** So many stand above a block, in a line or in a ring, and leave the land beside it free. */
const MOST_ABOVE = 3;

export function actionsOf(level: Level, state: State, me: number, { q, r }: Hex, copy: Copy): Action[] {
  const words = copy.act;
  const gold = state.gold[me] ?? 0;
  const at = { player: me, q, r };
  const priced = (order: Command, price: number) => ({
    price,
    order,
    can: allowed(level, state, order) ? ('yes' as const) : ('dear' as const),
    missing: Math.max(0, price - gold),
  });
  const tower = towerAt(state, { q, r });
  if (!tower) {
    if (level.map.byKey.get(hexKey({ q, r }))?.ground !== 'grass') return [];
    return level.towers.map((kind, i) => ({
      id: `act-${kind}`,
      side: i < MOST_ABOVE ? 'above' : 'below',
      name: copy.towers[kind],
      form: { kind, level: 0 },
      ...priced({ type: 'build', ...at, kind }, TOWERS[kind][0]?.cost ?? 0),
    }));
  }
  const list: Action[] = [];
  const price = upgradeCost(tower);
  const isMine = tower.player === me;
  if (isMine && price !== undefined) {
    const form = { kind: tower.kind, level: tower.level + 1 };
    list.push({
      id: 'act-raise',
      side: 'above',
      name: words.raise,
      form,
      ...priced({ type: 'upgrade', ...at }, price),
    });
  }
  if (isMine) {
    const [gain, order] = [sellValue(tower), { type: 'sell', ...at } as const];
    list.push({ id: 'act-sell', side: 'below', name: copy.sell, gain, can: 'yes', missing: 0, order, asks: true });
  }
  list.push({ id: 'act-facts', side: 'below', name: words.facts, can: 'yes', missing: 0 });
  return list;
}

/** The towers that stand on a cell, or may next: what is around it keeps clear of the highest of them. */
export function formsAt(level: Level, state: State, cell: Hex): Form[] {
  const tower = towerAt(state, cell);
  if (!tower) return level.towers.map((kind) => ({ kind, level: 0 }));
  const { kind } = tower;
  return [tower.level, tower.level + 1].filter((at) => at < TOWERS[kind].length).map((at) => ({ kind, level: at }));
}

/** A number with one place behind the point at most, and none where it says nothing. */
export function told(value: number, copy: Pick<Copy, 'point'>): string {
  const text = value < 9.95 ? value.toFixed(1).replace(/\.0$/, '') : String(Math.round(value));
  return text.replace('.', copy.point);
}

/** The plain numbers of a tower by name, only those that apply. The first three are the ones to compare. */
export function factsOf({ kind, level }: Form, copy: Copy): (readonly [name: string, value: string])[] {
  const data = TOWERS[kind][level];
  if (!data) return [];
  const words = copy.act.fact;
  const cells = (length: number) => words.cells(told(length / UNIT, copy));
  const seconds = (steps: number) => words.seconds(told(steps / STEPS_PER_SECOND, copy));
  if (!isShooter(data)) return [[words.light, cells(data.light)]];
  return [
    [words.damage, String(data.damage)],
    // It rests so many steps, and shoots at the one after them.
    [words.pace, words.shots(told(STEPS_PER_SECOND / (data.wait + 1), copy))],
    [words.range, cells(data.range)],
    [words.hits, data.splash > 0 ? words.group(told(data.splash / UNIT, copy)) : words.one],
    ...(data.slow > 0 ? [[words.slow, seconds(data.slow)] as const] : []),
    ...(data.onIce > 100 ? [[words.onIce, `+${data.onIce - 100}%`] as const] : []),
  ];
}
