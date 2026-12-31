// The lab of the last forms: `node tools/forms.ts`. How much more health the enemies may have before the good player
// loses, with each form alone and with all of them, on every level of the game and every land of the bench. No level
// needs to open forms for it: here all of them do.
//
//   --try 'rain.damage=30,…'     with other numbers, for this run only
//   --only first,nga-ba          these levels only
//   --forms rain,bolt            these forms only, and not all of them together
//   --any                        any number of towers may take the same form, and not one for each player
//   --games 40                   so many games for each number, and not 24
import type { Crew } from '../bots/crew.ts';
import type { Rules } from '../bots/player.ts';
import { practise } from '../bots/practice.ts';
import { findStrength, wonOf } from '../bots/strength.ts';
import { FORM_IDS, type FormId, formOf } from '../content/forms.ts';
import type { ShooterKind } from '../content/units.ts';
import type { MapOptions } from '../rules/options.ts';
import { hire, TRIES } from './crew.ts';

const option = (name: string): string | undefined => {
  const at = process.argv.indexOf(name);
  return at < 0 ? undefined : process.argv[at + 1];
};
const GAMES = Number(option('--games') ?? 24);
const WITHIN = 0.02;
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
  /** Of the games with all forms at the strength at which none wins half: how many forms, and when the first one came. */
  readonly forms: readonly number[];
  readonly firstWaves: readonly number[];
}

async function measure({ play }: Crew, { id, place, level }: (typeof TRIES)[number]): Promise<Found> {
  const half = async (rules: Rules, within: number) =>
    findStrength(async (at) => wonOf(await play(id, at, 'good', 10, rules)), 0.5, within);
  // It has practised where it wins every other game, as in balance.ts, and does so once: what it learnt is the same for
  // every form, or chance in the practice would be taken for the worth of a form.
  const match = await half({}, 0.1);
  const lean = await practise(level, level.towers, (one) => play(id, match, 'good', 10, { lean: one }));
  const middle = await half({ lean }, 0.05);
  const [least, most] = [Math.round(middle * 0.6), Math.round(middle * 2)];
  /** The same game, stronger and weaker, until it is known where it is lost. */
  const holds = (rules: Rules, seed: number) =>
    findStrength(async (at) => wonOf(await play(id, at, 'good', 1, { ...rules, lean }, seed)), 1, WITHIN, least, most);
  const seeds = Array.from({ length: GAMES }, (_, seed) => seed);
  const all = await Promise.all(
    NAMES.map(async (name) => {
      const rules = WAYS[name] as Rules;
      return [name, await Promise.all(seeds.map((seed) => holds(rules, seed)))] as const;
    }),
  );
  const games = asked ? [] : await play(id, middle, 'good', GAMES, { ...WAYS.card, lean });
  return {
    ...{ id, place, holds: Object.fromEntries(all) },
    forms: games.map(({ forms = [] }) => forms.length),
    firstWaves: games.flatMap(({ forms = [] }) => forms[0]?.wave ?? []),
  };
}

const tweak = Object.fromEntries(
  (option('--try') ?? '')
    .split(',')
    .filter(Boolean)
    .map((one) => one.split('='))
    .map(([name, value]) => [name as string, Number(value)]),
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

const kinds = [...new Set(FORM_IDS.map((id) => formOf(id).of))] as ShooterKind[];
for (const kind of kinds) {
  const its = ways.filter((name) => FORM_IDS.includes(name as FormId) && formOf(name as FormId).of === kind);
  if (its.length < 2) continue;
  const leads = found.map((one) => its.reduce((best, name) => (gainOn(one, name) > gainOn(one, best) ? name : best)));
  const count = (name: string) => leads.filter((lead) => lead === name).length;
  console.log(`${kind}: leads on ${its.map((name) => `${name} ${count(name)}`).join(', ')} of ${found.length}`);
}
if (!asked) {
  const gain = found.map((one) => gainOn(one, 'card') - gainOn(one, 'blindly'));
  console.log(`by the card more than blindly: ${percent(mean(gain))}, give or take ${(100 * doubt(gain)).toFixed(1)}`);
  const [count, first] = [found.flatMap(({ forms }) => forms), found.flatMap(({ firstWaves }) => firstWaves)];
  console.log(`forms in a game: ${mean(count).toFixed(1)}; the first at wave ${mean(first).toFixed(1)}`);
}
console.log(`${Math.round((performance.now() - started) / 1000)} s`);
