// Machines that play a whole game by the game's own rules. All of them judge alike (judge.ts); what makes one good and
// one weak is how often they look, how far they misjudge, how far ahead they think and how much gold they let lie.
// They compare levels and numbers. They do not say what is fun.
import type { FormId } from '../content/forms.ts';
import { isBoss, isShooter, isShooterKind, TOWERS, type TowerKind } from '../content/units.ts';
import { type Command, command, type State, sellValue, start, step, type Tower } from '../rules/game.ts';
import type { Grade } from '../rules/grade.ts';
import { type Hex, hexKey, lengthSquared } from '../rules/hex.ts';
import type { Level } from '../rules/level.ts';
import type { MapOptions } from '../rules/options.ts';
import { waveAhead } from '../rules/worth.ts';
import { chance } from './chance.ts';
import { CHOOSES, type Choosing, type Former, formerOf } from './forms.ts';
import { type Field, fieldAt, fieldOf, judge, type Post } from './judge.ts';

export interface Skill {
  /** Steps between two looks at the land, about. */
  readonly every: number;
  /** How far it misjudges: 0 never, 1 takes the worst for twice as good as it is. */
  readonly blur: number;
  /** How many free cells beside the road come to its mind at a look. */
  readonly places: number;
  /** How many waves ahead it thinks. */
  readonly ahead: number;
  /** The part of its gold it forgets it has. */
  readonly idle: number;
  /** Whether it sells a tower to build a better one in its place. */
  readonly swaps: boolean;
  /** How many kinds of tower that shoot it cares to use. One that lights is no weapon, and comes on top. */
  readonly kinds: number;
  /** How many times more than it is worth it may think of a kind it likes, and less of one it does not. */
  readonly taste: number;
}

export const SKILLS = {
  good: { every: 16, blur: 0.1, places: 40, ahead: 3, idle: 0, swaps: true, kinds: 9, taste: 1 },
  ordinary: { every: 50, blur: 1, places: 8, ahead: 2, idle: 0.35, swaps: false, kinds: 9, taste: 1.3 },
  weak: { every: 120, blur: 4, places: 2, ahead: 2, idle: 0.35, swaps: false, kinds: 2, taste: 2 },
} as const satisfies Record<string, Skill>;
export type Who = keyof typeof SKILLS;

export interface Outcome {
  readonly won: boolean;
  /** The last wave it saw. */
  readonly wave: number;
  readonly livesLost: number;
  readonly steps: number;
  /** Gold put into each kind. */
  readonly spent: Readonly<Partial<Record<TowerKind, number>>>;
  /** A boss reached the keep. */
  readonly isBossThrough: boolean;
  /** The last forms it took, in their order, and before or in which wave; only if it took any. */
  readonly forms?: readonly { readonly form: FormId; readonly wave: number }[];
}

/** Longer than any game that goes forward: whoever gets here is stuck. */
const LIMIT = 20 * 60 * 60;
/** Who thinks of this many cells or more thinks of the best: those that see most of the roads. */
const SEES_ALL = 40;

interface Choice {
  /** One order, or two: to sell what stands there, and to build. */
  readonly orders: readonly Command[];
  readonly kind: TowerKind;
  /** What it takes from the purse. */
  readonly cost: number;
  readonly rate: number;
}

/** For a kind, by how much its worth is multiplied; 1 if it is not named. */
export type Lean = Readonly<Partial<Record<TowerKind, number>>>;
/** The same for the next step of one tower of a kind, the one that is highest, until it is finished. */
export type Hurry = Lean;

export interface Rules {
  /** The kinds it may build; all the level opens, if not given. */
  readonly only?: readonly TowerKind[];
  /** What it knows of this level from having played it: which kinds do better here than they look, and worse. */
  readonly lean?: Lean;
  /** Of these kinds it raises one tower to the end before others, and gives it a last form if it may. */
  readonly hurry?: Hurry;
  /** How strong the enemies are at "Vừa", in place of what the level says. */
  readonly strength?: number;
  /** The game is played at this strength, with this number whatever the level says of it. */
  readonly grade?: Grade;
  /** The enemies of so many waves at the start are as strong as the level says all the same. */
  readonly spared?: number;
  /** What the game allows, in place of what the level says. */
  readonly options?: MapOptions;
  /** The last forms it may take, and how it chooses; if not given, all the game allows, and as such a player does. */
  readonly forms?: readonly FormId[];
  readonly by?: Choosing;
  /** Told every order as it is given, with the state just before it. */
  readonly tape?: (state: State, order: Command) => void;
}

/** A player for one level: it looks at the land once and then plays as many games as asked. */
export function playerOf(level: Level) {
  const field = fieldOf(level);
  return (who: Who, seed: number, rules: Rules = {}): Outcome =>
    play(fieldAt(field, rules.strength ?? level.strength, rules.spared), SKILLS[who], chance(seed), {
      by: CHOOSES[who],
      ...rules,
    });
}

function play(field: Field, skill: Skill, draw: () => number, rules: Rules): Outcome {
  const { only, lean, hurry = {}, tape, options, forms, by = 'never', grade } = rules;
  const level: Level = {
    ...field.level,
    ...(options && { options }),
    ...(grade && { grades: { [grade.id]: grade.percent } }),
  };
  const state = start(level, grade ? { grade: grade.id } : {}, 1, false);
  // It sees how strong they are, as a player does who chose it.
  const seen = grade ? fieldAt(field, (level.strength * grade.percent) / 100) : field;
  const former = formerOf(level, by, draw, forms);
  const taken: { form: FormId; wave: number }[] = [];
  const spent: Partial<Record<TowerKind, number>> = {};
  const open = level.towers.filter((kind) => !only || only.includes(kind));
  const drawn = open
    .map((kind) => ({ kind, by: draw() }))
    .sort((a, b) => a.by - b.by)
    .map(({ kind }) => kind);
  const kinds = [...drawn.filter(isShooterKind).slice(0, skill.kinds), ...drawn.filter((kind) => !isShooterKind(kind))];
  const likes: Partial<Record<TowerKind, number>> = {};
  // From as much less to as much more, and as often one as the other.
  for (const kind of kinds) {
    const by = 1 + (skill.taste - 1) * Math.abs(2 * draw() - 1);
    likes[kind] = (lean?.[kind] ?? 1) * (draw() < 0.5 ? by : 1 / by);
  }
  let isBossThrough = false;
  let look = 0;
  let wish: Choice | undefined;
  while (state.phase !== 'won' && state.phase !== 'lost' && state.step < LIMIT) {
    if (state.step >= look || state.phase === 'ready') {
      look = state.step + Math.round(skill.every * (0.6 + 0.8 * draw()));
      for (;;) {
        const purse = (state.gold[0] as number) * (1 - skill.idle);
        // Nothing it was waiting for is weighed again before it can pay for it.
        if (wish && wish.cost > purse) break;
        const next = wish ?? choose(seen, state, kinds, likes, hurry, skill, draw, former);
        wish = undefined;
        if (!next) break;
        if (next.cost > purse) {
          wish = next;
          break;
        }
        let isDone = true;
        for (const order of next.orders) {
          tape?.(state, order);
          isDone &&= command(level, state, order);
          if (isDone && order.type === 'form') taken.push({ form: order.form, wave: waveAhead(level, state) });
        }
        if (!isDone) break;
        spent[next.kind] = (spent[next.kind] ?? 0) + next.cost;
        // In a wave there is time for one thing at a look.
        if (state.phase === 'wave') break;
      }
      if (state.phase === 'ready') {
        wish = undefined;
        command(level, state, { type: 'wave', player: 0 });
      }
    }
    for (const event of step(level, state)) isBossThrough ||= event.type === 'leak' && isBoss(event.kind);
  }
  const { phase, wave, lives, step: steps } = state;
  const outcome = { won: phase === 'won', wave, livesLost: level.lives - lives, steps, spent, isBossThrough };
  return taken.length > 0 ? { ...outcome, forms: taken } : outcome;
}

/** The best thing to do by this player's judgement, whether it can pay for it now or must wait. */
function choose(
  field: Field,
  state: State,
  kinds: readonly TowerKind[],
  likes: Lean,
  hurry: Hurry,
  skill: Skill,
  draw: () => number,
  former: Former,
): Choice | undefined {
  const posts: Post[] = state.towers.map(({ q, r, kind, level }) => ({
    at: field.placeOf.get(hexKey({ q, r })) as number,
    kind,
    level,
  }));
  const taken = new Set(posts.map(({ at }) => at));
  // Between waves the next one counts, during a wave the one under way.
  const thinking = judge(
    field,
    state.towers.flatMap((tower, i) => former.posts(tower, posts[i] as Post)),
    state.phase === 'wave' ? state.wave - 1 : state.wave,
    skill.ahead,
  );
  const { gain } = thinking;
  const choices: Choice[] = [];
  const weigh = (orders: readonly Command[], kind: TowerKind, cost: number, worth: number, price = cost) => {
    const rate = (worth / price) * (likes[kind] ?? 1) * (1 + skill.blur * draw());
    if (rate > 0) choices.push({ orders, kind, cost, rate });
  };
  /** By how much more the next step of a tower counts for who hurries to finish one of its kind. */
  const pushOf = (kind: TowerKind, tower?: Tower): number => {
    const more = hurry[kind] ?? 1;
    if (more === 1) return 1;
    const its = state.towers.filter((one) => one.kind === kind);
    // It is finished with a form, or at the highest level where it can have none.
    const isDone = (one: Tower) =>
      one.form !== undefined || (one.level === TOWERS[kind].length - 1 && former.open(state, kind, 0).length === 0);
    if (its.some(isDone)) return 1;
    return tower ===
      its.reduce<Tower | undefined>((best, one) => (best && best.level >= one.level ? best : one), undefined)
      ? more
      : 1;
  };
  for (const kind of kinds) {
    const first = TOWERS[kind][0];
    if (!first) continue;
    const push = pushOf(kind);
    const cells = isShooter(first) ? cellsBySight(field, first.range) : cellsBeside(field, first.light, posts);
    for (const at of cellsInMind(cells, skill.places, draw)) {
      if (taken.has(at)) continue;
      const { q, r } = field.free[at] as { q: number; r: number };
      weigh([{ type: 'build', player: 0, q, r, kind }], kind, first.cost, push * gain({ at, kind, level: 0 }));
    }
  }
  for (const [i, post] of posts.entries()) {
    const cost = TOWERS[post.kind][post.level + 1]?.cost;
    if (cost === undefined) continue;
    const { q, r } = field.free[post.at] as { q: number; r: number };
    const worth = pushOf(post.kind, state.towers[i]) * gain({ ...post, level: post.level + 1 }, post);
    weigh([{ type: 'upgrade', player: 0, q, r }], post.kind, cost, worth);
  }
  for (const [i, tower] of state.towers.entries()) {
    const { q, r, kind } = tower;
    for (const { form, cost, gain } of former.choices(state, tower, posts[i] as Post, thinking))
      weigh([{ type: 'form', player: 0, q, r, form }], kind, cost, gain * pushOf(kind, tower));
  }
  // A better kind where another stands, which gives a part of its price back. Weighed by the whole price of the new one,
  // or a swap of two that cost about the same would look like a gift, and be made again and again.
  for (const [i, tower] of skill.swaps ? state.towers.entries() : []) {
    const post = posts[i] as Post;
    const at = { player: 0, q: tower.q, r: tower.r } as const;
    for (const kind of kinds) {
      const price = TOWERS[kind][0]?.cost ?? 0;
      const cost = price - sellValue(tower);
      if (kind === tower.kind || cost <= 0) continue;
      const worth = gain({ ...post, kind, level: 0 }, post);
      weigh(
        [
          { type: 'sell', ...at },
          { type: 'build', ...at, kind },
        ],
        kind,
        cost,
        worth,
        price,
      );
    }
  }
  return choices.reduce<Choice | undefined>((best, one) => (!best || one.rate > best.rate ? one : best), undefined);
}

/** The best cells for who sees all; for others some that chance brings to mind. */
function cellsInMind(cells: readonly number[], places: number, draw: () => number): readonly number[] {
  if (places >= SEES_ALL || cells.length === 0) return cells.slice(0, places);
  return Array.from({ length: places }, () => cells[Math.floor(draw() * cells.length)] as number);
}

/** Whoever wants a light wants it for the towers there are: of the cells that see a road, those near one that shoots. */
const cellsBeside = (field: Field, light: number, posts: readonly Post[]): readonly number[] => {
  const shooters = posts.filter(({ kind }) => isShooterKind(kind)).map(({ at }) => field.free[at] as Hex);
  return cellsBySight(field, light).filter((at) => {
    const { q, r } = field.free[at] as Hex;
    return shooters.some((one) => lengthSquared(one.q - q, one.r - r) <= BESIDE * BESIDE);
  });
};
/** In cells. */
const BESIDE = 3;

const cellsKept = new WeakMap<Field['free'], Map<number, readonly number[]>>();
/** The free cells that see a road at this reach, those that see most of all roads first. */
function cellsBySight(field: Field, range: number): readonly number[] {
  const kept = cellsKept.get(field.free) ?? new Map<number, readonly number[]>();
  cellsKept.set(field.free, kept);
  const known = kept.get(range);
  if (known) return known;
  const best = field
    .seen(range)
    .map((roads, at) => ({ at, sees: roads.reduce((sum, places) => sum + places.length, 0) }))
    .filter(({ sees }) => sees > 0)
    .sort((a, b) => b.sees - a.sees || a.at - b.at)
    .map(({ at }) => at);
  kept.set(range, best);
  return best;
}
