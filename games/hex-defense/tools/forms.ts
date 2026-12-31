// The lab of the last forms: `node tools/forms.ts`. How much more health the enemies may have before the good player
// loses, with each form alone and with all of them, on every level of the game and every land of the bench. No level
// needs to open forms for it: here all of them do.
//
//   --try 'rain.damage=30,…'     with other numbers, for this run only
//   --only first,nga-ba          these levels only
//   --forms rain,bolt            these forms only, and not all of them together
//   --late                       only the waves from the seventh on are made stronger. Most games are lost in the fifth or
//                                the sixth, where a form of a dear tower has hardly come; this tells what it does later
//   --any                        any number of towers may take the same form, and not one for each player
//   --games 40                   so many games for each number, and not 24
import type { Crew } from '../bots/crew.ts';
import type { Rules } from '../bots/player.ts';
import { bestOf, hurriesFor, practise } from '../bots/practice.ts';
import { findStrength, wonOf } from '../bots/strength.ts';
import { FORM_IDS, type FormId, formOf } from '../content/forms.ts';
import { isShooterKind, type ShooterKind } from '../content/units.ts';
import type { MapOptions } from '../rules/options.ts';
import { hire, TRIES } from './crew.ts';

const option = (name: string): string | undefined => {
  const at = process.argv.indexOf(name);
  return at < 0 ? undefined : process.argv[at + 1];
};
const GAMES = Number(option('--games') ?? 24);
const WITHIN = 0.02;
/** So many waves at the start are as strong as the level says, whatever the others are. */
const SPARED = process.argv.includes('--late') ? 6 : 0;
/** So many games it practises with each way to think of a form. */
const PRACTICE = 14;
/** The first game that counts: it has not practised with that one or those after it. */
const UNSEEN = 1000;
const options: MapOptions = { forms: 3, each: process.argv.includes('--any') ? 'any' : 'once', aims: false, open: [] };
const asked = option('--forms')?.split(',') as FormId[] | undefined;

/** What is played: with no form, with each alone, and with all, chosen by the card and blindly. */
const WAYS: Readonly<Record<string, Rules>> = {
  none: {},
  ...Object.fromEntries((asked ?? FORM_IDS).map((id) => [id, { options, forms: [id] }])),
  ...(!asked && { card: { options, by: 'card' }, blindly: { options, by: 'blindly' } }),
};
const NAMES = Object.keys(WAYS);

const mean = (all: readonly number[]): number => all.reduce((sum, one) => sum + one, 0) / all.length;
/** How sure a mean is: half of the width in which it lies two times of three. */
const doubt = (all: readonly number[]): number => {
  const middle = mean(all);
  return Math.sqrt(all.reduce((sum, one) => sum + (one - middle) ** 2, 0) / Math.max(1, all.length - 1) / all.length);
};

interface Found {
  readonly id: string;
  readonly place: string;
  /** For each way, how strong the enemies may be in each game before it is lost. */
  readonly holds: Readonly<Record<string, readonly number[]>>;
  /** For each way, the wave of each form taken in each game, where the enemies are as strong as they may be without. */
  readonly waves: Readonly<Record<string, readonly (readonly number[])[]>>;
}

async function measure(crew: Crew, { id, place, level }: (typeof TRIES)[number]): Promise<Found> {
  const play = (at: number, games: number, rules: Rules, first = 0) =>
    crew.play(id, at, 'good', games, { ...rules, spared: SPARED }, first);
  const half = async (rules: Rules, within: number) =>
    findStrength(async (at) => wonOf(await play(at, 10, rules)), 0.5, within);
  // It has practised where it wins every other game, as in balance.ts, and does so once: what it learnt of the towers is
  // the same for every form, or chance in the practice would be taken for the worth of a form.
  const match = await half({}, 0.1);
  const own = await practise(level, level.towers, (lean) => play(match, 10, { lean }));
  const middle = await half({ lean: own }, 0.05);
  const [least, most] = [Math.round(middle * 0.6), Math.round(middle * 2.5)];
  /** The same game, stronger and weaker, until it is known where it is lost. */
  const holds = (rules: Rules, seed: number) =>
    findStrength(async (at) => wonOf(await play(at, 1, rules, seed)), 1, WITHIN, least, most);
  /**
   * Whether it pays here to finish one tower before others, and of which kind, it has practised as well, with the forms
   * and without. Or what is good of that habit would be taken for the worth of a form.
   */
  const learnt = async ({ forms, ...rules }: Rules, also: readonly Rules[] = []): Promise<Rules> => {
    const kinds = forms ? [...new Set(forms.map((form) => formOf(form).of))] : level.towers.filter(isShooterKind);
    const ways = hurriesFor(kinds).map((hurry): Rules => ({ ...rules, ...(forms && { forms }), hurry, lean: own }));
    return bestOf(level, [...ways, ...also], (way) => play(middle, PRACTICE, way));
  };
  const without = await learnt({});
  const all = await Promise.all(
    NAMES.map(async (name) => {
      const way = WAYS[name] as Rules;
      // Whoever has the form may still do as without it.
      const rules = way.options ? await learnt(way, [without, { ...way, ...without }]) : without;
      const played = await play(middle, GAMES, rules, UNSEEN);
      return {
        name,
        waves: played.map(({ forms = [] }) => forms.map(({ wave }) => wave)),
        holds: await Promise.all(played.map((_, i) => holds(rules, UNSEEN + i))),
      };
    }),
  );
  return {
    ...{ id, place },
    holds: Object.fromEntries(all.map((one) => [one.name, one.holds])),
    waves: Object.fromEntries(all.map((one) => [one.name, one.waves])),
  };
}

const tweak = Object.fromEntries(
  (option('--try') ?? '')
    .split(',')
    .filter(Boolean)
    .map((one) => one.split('='))
    .map(([name, value]) => [name as string, Number.isNaN(Number(value)) ? (value as string) : Number(value)]),
);
const only = option('--only')?.split(',');
const crew = hire(tweak);
const started = performance.now();
const found = await Promise.all(TRIES.filter(({ id }) => !only || only.includes(id)).map((one) => measure(crew, one)));
await crew.dismiss();

const percent = (part: number): string => `${part >= 0 ? '+' : ''}${(100 * part).toFixed(1)}`;
/** How much more than without forms, on one land. */
const gainOn = ({ holds }: Found, name: string): number =>
  mean(holds[name] as readonly number[]) / mean(holds.none as readonly number[]) - 1;
const ways = NAMES.filter((name) => name !== 'none');
const row = (cells: readonly (string | number)[]) => console.log(`| ${cells.join(' | ')} |`);
row(['', 'Level', 'Without', ...ways]);
row(['', '', '', ...ways].map(() => '---'));
for (const one of found)
  row([one.place, one.id, mean(one.holds.none ?? []).toFixed(0), ...ways.map((name) => percent(gainOn(one, name)))]);
row(['', 'mean', '', ...ways.map((name) => percent(mean(found.map((one) => gainOn(one, name)))))]);
row(['', 'give or take', '', ...ways.map((name) => (100 * doubt(found.map((one) => gainOn(one, name)))).toFixed(1))]);

/** How often a form was taken, of a hundred games, and in which wave on average. */
const taken = (all: readonly (readonly number[])[]): string => {
  const first = all.flatMap(([wave]) => wave ?? []);
  return first.length === 0 ? '0' : `${Math.round((100 * first.length) / all.length)} @${mean(first).toFixed(1)}`;
};
console.log('\nTaken in so many of 100 games, the first in this wave:');
row(['', 'Level', ...ways]);
row(['', '', ...ways].map(() => '---'));
for (const one of found) row([one.place, one.id, ...ways.map((name) => taken(one.waves[name] ?? []))]);
row(['', 'all', ...ways.map((name) => taken(found.flatMap(({ waves }) => waves[name] ?? [])))]);
console.log('');

/** By how much one way holds more than another in the same games, and how sure that is. */
const ahead = ({ holds }: Found, name: string, other: string) => {
  const apart = (holds[name] ?? []).map((one, seed) => one / (holds[other]?.[seed] ?? 1) - 1);
  return { by: mean(apart), give: doubt(apart) };
};
const kinds = [...new Set(FORM_IDS.map((id) => formOf(id).of))] as ShooterKind[];
for (const kind of kinds) {
  const its = ways.filter((name) => FORM_IDS.includes(name as FormId) && formOf(name as FormId).of === kind);
  if (its.length < 2) continue;
  // It leads alone where chance hardly explains how far it is ahead of each of the others.
  const leads = found.map((one) =>
    its.find((name) =>
      its.every((other) => {
        const { by, give } = ahead(one, name, other);
        return other === name || by > Math.max(0.01, 2 * give);
      }),
    ),
  );
  const count = (name: string) => leads.filter((lead) => lead === name).length;
  console.log(`${kind}: leads alone on ${its.map((name) => `${name} ${count(name)}`).join(', ')} of ${found.length}`);
}
if (!asked) {
  const gain = found.map((one) => gainOn(one, 'card') - gainOn(one, 'blindly'));
  console.log(`by the card more than blindly: ${percent(mean(gain))}, give or take ${(100 * doubt(gain)).toFixed(1)}`);
  const all = found.flatMap(({ waves }) => waves.card ?? []);
  const first = all.flatMap(([wave]) => wave ?? []);
  console.log(
    `forms in a game: ${mean(all.map(({ length }) => length)).toFixed(1)}; the first at wave ${mean(first).toFixed(1)}`,
  );
}
console.log(`${Math.round((performance.now() - started) / 1000)} s`);
