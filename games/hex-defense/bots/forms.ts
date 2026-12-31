// How a machine player chooses a last form for a tower. By the card: it reads there what each form would do at this cell
// (rules/trial.ts) and weighs that like any other choice. Blindly: it takes one that chance names, and thinks of it as of
// one more such tower on the same cell. The lab holds the two against each other: what the card tells is worth what the
// first does better.
import { type FormId, formOf } from '../content/forms.ts';
import type { TowerKind } from '../content/units.ts';
import { allowed, healthOf, type State, type Tower } from '../rules/game.ts';
import type { Level } from '../rules/level.ts';
import { formsFor } from '../rules/options.ts';
import { createTrials } from '../rules/trial.ts';
import { type LINE_IDS, LINES, type Worth, waveAhead } from '../rules/worth.ts';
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
}

/** `only`: the forms it may take; all the game allows, if not given. */
export function formerOf(level: Level, how: Choosing, draw: () => number, only?: readonly FormId[]): Former {
  const trials = createTrials(level);
  /** What each form was thought to add when it was weighed last, by tower. */
  const thought = new WeakMap<Tower, Map<FormId, Worth>>();
  /** The answers for this list of towers, in this wave. */
  let kept = new Map<string, Worth>();
  let keptFor: { readonly towers: State['towers']; readonly wave: number } | undefined;

  /** By how much more health than now each enemy of a line would come out of its passing. */
  const moreBy = (state: State, tower: Tower, form: FormId): Worth => {
    const wave = waveAhead(level, state);
    if (keptFor?.towers !== state.towers || keptFor.wave !== wave) {
      kept = new Map();
      keptFor = { towers: state.towers, wave };
    }
    const worthOf = (id?: FormId): Worth => {
      const name = `${tower.q},${tower.r},${id}`;
      const known = kept.get(name) ?? trials.worthOf(state, tower, tower.kind, tower.level, id);
      kept.set(name, known);
      return known;
    };
    const [now, then] = [worthOf(), worthOf(form)];
    const of = (line: (typeof LINE_IDS)[number]) =>
      ((then[line] - now[line]) * healthOf(level, wave, LINES[line].enemy)) / LINES[line].count;
    return { crowd: of('crowd'), armour: of('armour'), large: of('large') };
  };

  return {
    posts(tower, post) {
      if (!tower.form) return [post];
      const more = thought.get(tower)?.get(tower.form);
      return more ? [{ ...post, form: { id: tower.form, more } }] : [post, post];
    },
    choices(state, tower, post, { gain }) {
      if (how === 'never' || tower.form) return [];
      const { q, r, kind, player } = tower;
      const rich: State = { ...state, gold: state.gold.map(() => Number.MAX_SAFE_INTEGER) };
      const open = formsFor(kind as TowerKind, state.options).filter(
        (form) => (!only || only.includes(form)) && allowed(level, rich, { type: 'form', player, q, r, form }),
      );
      if (open.length === 0) return [];
      if (how === 'blindly') {
        const form = open[Math.floor(draw() * open.length)] as FormId;
        return [{ form, cost: formOf(form).cost, gain: gain(post) }];
      }
      const worths = new Map(open.map((form) => [form, moreBy(state, tower, form)]));
      thought.set(tower, worths);
      return [...worths].map(([form, more]) => ({
        form,
        cost: formOf(form).cost,
        gain: gain({ ...post, form: { id: form, more } }, post),
      }));
    },
  };
}
