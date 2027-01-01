// What can be done at a chosen cell, and what a tower is, as plain lists. Buttons, keys, the card and what is spoken
// read the same ones, and none of them knows a tower by name: a new tower, or another thing to do, is a line here or in
// content/units.ts.
import { type FormId, type LastForm, statsOf } from '../../content/forms.ts';
import { isShooter, STEPS_PER_SECOND, TOWERS, type TowerKind, type TowerLevel } from '../../content/units.ts';
import { allowed, type Command, type State, sellValue, type Tower, towerAt, upgradeCost } from '../../rules/game.ts';
import { type Hex, hexKey, UNIT } from '../../rules/hex.ts';
import type { Level } from '../../rules/level.ts';
import { formsFor } from '../../rules/options.ts';
import type { Copy } from '../ui/copy.ts';
import type { FormsWords } from '../ui/forms-words.ts';

/** A tower at one of its levels, from 0, or with a last form. */
export interface Form {
  readonly kind: TowerKind;
  readonly level: number;
  readonly form?: FormId;
}
/** What a tower is now, without what it did and cost. */
export const formIn = ({ kind, level, form }: Pick<Tower, 'kind' | 'level' | 'form'>): Form => ({
  kind,
  level,
  ...(form && { form }),
});

/** The panel at a tower: all there is to know, which last form it takes, or whom it aims at. */
export type Panel = 'facts' | 'form' | 'aim';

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
  /** What it does, or else which panel it opens. */
  readonly order?: Command;
  readonly opens?: Panel;
  /** What will stand there. */
  readonly form?: Form;
  /** One touch is never enough: what it does cannot be taken back. */
  readonly asks?: true;
}

/** A button behind which there is more, with so much gold missing for what it leads to. */
export const opening = (panel: Panel, name: string, missing = 0): Action => ({
  ...{ id: `act-${panel}`, side: panel === 'form' ? 'above' : 'below', name, opens: panel },
  ...{ can: missing > 0 ? 'dear' : 'yes', missing },
});

/** So many stand above a block, in a line or in a ring, and leave the land beside it free. */
const MOST_ABOVE = 3;

/** `more`: what else its own tower offers, which comes after the first picture (choices.ts). */
export function actionsOf(
  level: Level,
  state: State,
  me: number,
  { q, r }: Hex,
  copy: Copy,
  more?: (level: Level, state: State, tower: Tower) => Action[],
): Action[] {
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
  const choices = isMine ? (more?.(level, state, tower) ?? []) : [];
  list.push(...choices.filter(({ side }) => side === 'above'));
  if (isMine) {
    const [gain, order] = [sellValue(tower), { type: 'sell', ...at } as const];
    list.push({ id: 'act-sell', side: 'below', name: copy.sell, gain, can: 'yes', missing: 0, order, asks: true });
  }
  list.push(...choices.filter(({ side }) => side === 'below'), opening('facts', words.facts));
  return list;
}

/** The towers that stand on a cell, or may next: what is around it keeps clear of the highest of them. */
export function formsAt(level: Level, state: State, cell: Hex): Form[] {
  const tower = towerAt(state, cell);
  if (!tower) return level.towers.map((kind) => ({ kind, level: 0 }));
  const { kind } = tower;
  if (tower.form) return [formIn(tower)];
  if (upgradeCost(tower) !== undefined) return [tower.level, tower.level + 1].map((at) => ({ kind, level: at }));
  return [formIn(tower), ...formsFor(kind, state.options).map((form) => ({ kind, level: tower.level, form }))];
}

/** A number with one place behind the point at most, and none where it says nothing. */
export function told(value: number, copy: Pick<Copy, 'point'>): string {
  const text = value < 9.95 ? value.toFixed(1).replace(/\.0$/, '') : String(Math.round(value));
  return text.replace('.', copy.point);
}

/** What a tower is called: by its last form, once the words of those are here, or by its kind and level. */
export const calledOf = ({ kind, level, form }: Form, copy: Pick<Copy, 'level' | 'towers'>, forms?: FormsWords) =>
  (form && forms?.names[form]) ?? copy.level(copy.towers[kind], level + 1);

/**
 * The plain numbers of a tower by name, only those that apply. The first three are the ones to compare. `forms`: the
 * words for what only a last form does.
 */
export function factsOf(form: Form, copy: Copy, forms?: FormsWords): (readonly [name: string, value: string])[] {
  const data: TowerLevel & Partial<LastForm> = statsOf(form);
  const words = copy.act.fact;
  const cells = (length: number) => words.cells(told(length / UNIT, copy));
  const seconds = (steps: number) => words.seconds(told(steps / STEPS_PER_SECOND, copy));
  if (!isShooter(data)) return [[words.light, cells(data.light)]];
  return [
    data.poison
      ? [words.poison, words.each(told((data.poison.damage * STEPS_PER_SECOND) / data.poison.every, copy))]
      : [words.damage, String(data.damage)],
    // It rests so many steps, and shoots at the one after them.
    [words.pace, words.shots(told(STEPS_PER_SECOND / (data.wait + 1), copy))],
    [words.range, cells(data.range)],
    [
      words.hits,
      (form.form && forms?.hits(data)) ?? (data.splash > 0 ? words.group(told(data.splash / UNIT, copy)) : words.one),
    ],
    ...(data.poison ? [[words.lasts, seconds(data.poison.lasts)] as const] : []),
    ...(data.slow > 0 ? [[words.slow, seconds(data.slow)] as const] : []),
    ...(data.onIce > 100 ? [[words.onIce, `+${data.onIce - 100}%`] as const] : []),
    ...((form.form && forms?.more(data, seconds, cells)) || []),
  ];
}
