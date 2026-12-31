// How a machine player chooses a last form for a tower. By the card: it weighs a form like any other tower, by its
// numbers (judge.ts), and corrects that by the card (rules/trial.ts), which knows what the form's deeds do at this cell.
// Blindly: it takes one that chance names, and thinks of it as of one more such tower on the same cell. The lab holds the
// two against each other (tools/forms.ts): what the card tells is worth what the first does better.
import { type FormId, formOf } from '../content/forms.ts';
import type { TowerKind } from '../content/units.ts';
import { allowed, type State, type Tower } from '../rules/game.ts';
import type { Level } from '../rules/level.ts';
import { formsFor } from '../rules/options.ts';
import { createTrials } from '../rules/trial.ts';
import { type Line, type Worth, waveAhead } from '../rules/worth.ts';
import type { Judge, Post } from './judge.ts';
import type { Who } from './player.ts';

export type Choosing = 'card' | 'blindly' | 'never';
/** The weak one does not read what is on a card. It takes what shines, whatever it is, as people do who play so. */
export const CHOOSES: Readonly<Record<Who, Choosing>> = { good: 'card', ordinary: 'card', weak: 'blindly' };

export interface Forming {
  readonly form: FormId;
  readonly cost: number;
  readonly gain: number;
}
export interface Former {
  /** What the forms that were taken add, for the judge: each tower with a form as a post, or as two. */
  readonly posts: (tower: Tower, post: Post) => readonly Post[];
  /** The forms this tower could take at the cost of gold alone, each with what it would add. */
  readonly choices: (state: State, tower: Tower, post: Post, judge: Judge) => readonly Forming[];
  /** The forms that one more tower of this kind could take once it is of the highest level. */
  readonly open: (state: State, kind: TowerKind, player: number) => readonly FormId[];
}

/** `only`: the forms it may take; all the game allows, if not given. */
export function formerOf(level: Level, how: Choosing, draw: () => number, only?: readonly FormId[]): Former {
  const trials = createTrials(level);
  /** How many times what its numbers say each form was thought to do, by tower. It reads a card once in a wave. */
  const thought = new WeakMap<Tower, { readonly wave: number; readonly times: Map<FormId, Worth> }>();

  /**
   * The card of the form against that of the tower as it is, over the same by the judge's sum. So what that sum gets wrong
   * of this cell is no gain of the form.
   */
  const timesOf = (state: State, tower: Tower, post: Post, form: FormId, { onLine }: Judge): Worth => {
    const card = (id?: FormId) => trials.worthOf(state, tower, tower.kind, tower.level, id);
    const [now, then] = [card(), card(form)];
    const of = (line: Line): number => {
      const [was, will] = [onLine(line, post, post), onLine(line, { ...post, form: { id: form } }, post)];
      return now[line] > 0 && was > 0 && will > 0 ? (then[line] / now[line]) * (was / will) : 1;
    };
    return { crowd: of('crowd'), armour: of('armour'), large: of('large') };
  };

  const open = ({ towers, options }: State, kind: TowerKind, player: number): FormId[] =>
    how === 'never'
      ? []
      : formsFor(kind, options).filter(
          (form) =>
            (!only || only.includes(form)) &&
            (options?.each !== 'once' || !towers.some((other) => other.player === player && other.form === form)),
        );

  return {
    open,
    posts(tower, post) {
      if (!tower.form) return [post];
      const times = thought.get(tower)?.times.get(tower.form);
      return times ? [{ ...post, form: { id: tower.form, times } }] : [post, post];
    },
    choices(state, tower, post, judge) {
      const { q, r, kind, player } = tower;
      const rich: State = { ...state, gold: state.gold.map(() => Number.MAX_SAFE_INTEGER) };
      const its = open(state, kind, player).filter((form) =>
        allowed(level, rich, { type: 'form', player, q, r, form }),
      );
      if (its.length === 0) return [];
      if (how === 'blindly') {
        const form = its[Math.floor(draw() * its.length)] as FormId;
        return [{ form, cost: formOf(form).cost, gain: judge.gain(post) }];
      }
      const wave = waveAhead(level, state);
      const old = thought.get(tower);
      const times = old?.wave === wave ? old.times : new Map<FormId, Worth>();
      thought.set(tower, { wave, times });
      return its.map((form) => {
        const own = times.get(form) ?? timesOf(state, tower, post, form, judge);
        times.set(form, own);
        const gain = judge.gain({ ...post, form: { id: form, times: own } }, post);
        return { form, cost: formOf(form).cost, gain };
      });
    },
  };
}
