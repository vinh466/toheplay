// The lab of the balance: `pnpm --filter @toheplay/game-hex-defense balance`. It finds how strong the enemies of each
// level must be, lets the three players play it, and says which targets are missed.
//
//   --write                      plays the levels that are new, or that changed since they were written down, and writes
//                                what it found: the strength, "Dễ" and "Khó" into the game's own levels, all of it into
//                                test/balance.json; then seal and write down the known games
//   --write --all                every level, after a change of the players' or the rules' code, which it cannot see
//   --quick                      a look at the levels that are new or changed, while their waves take shape: how strong, how
//                                often won, and with or without one kind of tower. It marks what is OUT and writes nothing
//   --try 'shell.armour=16,…'    the same with other numbers, for this run only
//   --only first,nga-ba          these levels only; with --write they are played again, changed or not
//   --open poison                these towers may be built too, though no such land has them yet, for this run only
//
// At the end it names the levels of the game that their maker has not won as they are now: another strength or other
// rules make another level, and only a person can win it (in the Studio, `pnpm lab studio`).
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Crew } from '../bots/crew.ts';
import { type Learnt, learn } from '../bots/practice.ts';
import {
  EASIEST,
  EASY_WINS,
  findStrength,
  gradesFor,
  hardFor,
  roughStrengthFor,
  strengthFor,
  wonOf,
} from '../bots/strength.ts';
import { AS_WISHED, type Measure, missesOf } from '../bots/targets.ts';
import { HEALTH } from '../content/grades.ts';
import { isShooterKind, TOWERS, type TowerKind } from '../content/units.ts';
import { RULES } from '../rules/level.ts';
import { playedWith, type Try, withTowers } from '../test/bench.ts';
import { hire, TRIES } from './crew.ts';
import { unwonIn } from './unwon.ts';

const started = performance.now();
/** What a target is held against is played this often: 100 games tell 85 from 95. */
const GAMES = 100;
/** What only has to be seen roughly. */
const FEW = 50;
const option = (name: string): string | undefined => {
  const at = process.argv.indexOf(name);
  return at < 0 ? undefined : process.argv[at + 1];
};
const percent = (part: number): number => Math.round(100 * part);
/** A whole measure of a large land takes minutes: whoever waits is told that it goes on. */
const tell = (id: string, what: string) =>
  console.error(`${id}: ${what} (${Math.round((performance.now() - started) / 1000)} s)`);

async function measure({ play }: Crew, one: Try): Promise<Measure> {
  const { id, place, wish, level, isByHand } = one;
  const kinds = level.towers;
  const strength = isByHand ? level.strength : await strengthFor((at, games) => play(id, at, 'ordinary', games), wish);
  const at = (id: keyof typeof HEALTH) => (percent: number) => ({ grade: { id, percent } });
  tell(id, `strength ${strength}; now "Dễ" and "Khó"`);
  const grades = await gradesFor(
    async (percent) => wonOf(await play(id, strength, 'weak', GAMES, at('easy')(percent))),
    async (percent) => wonOf(await play(id, strength, 'ordinary', GAMES, at('hard')(percent))),
  );
  const [easy, hard] = [at('easy')(grades.easy), at('hard')(grades.hard)];
  tell(id, `"Dễ" ${grades.easy} and "Khó" ${grades.hard} percent of it; now with and without each kind of tower`);

  /**
   * How strong the enemies may be for the good player with these kinds. It practises where it wins every other game as it
   * judges by itself: much below that every way wins, much above it none does, and it would learn nothing.
   */
  const good = async (only: readonly TowerKind[]): Promise<number> => {
    const holds = (known: Learnt, games: number, within: number) =>
      findStrength(async (at) => wonOf(await play(id, at, 'good', games, { only, ...known })), 0.5, within);
    const match = await holds({ lean: {} }, 6, 0.15);
    const known = await learn(level, only, (one) => play(id, match, 'good', 6, { only, ...one }));
    return holds(known, 10, 0.05);
  };
  const byKind = async (ask: (kind: TowerKind) => Promise<number>) =>
    Object.fromEntries(await Promise.all(kinds.map(async (kind) => [kind, await ask(kind)]))) as Partial<
      Record<TowerKind, number>
    >;

  const but = (kind: TowerKind) => kinds.filter((other) => other !== kind);
  const [ordinary, weak, weakAtEasy, ordinaryAtHard, alone, lacking, aloneAtHard, all, less] = await Promise.all([
    play(id, strength, 'ordinary', GAMES),
    play(id, strength, 'weak', FEW),
    play(id, strength, 'weak', GAMES, easy),
    play(id, strength, 'ordinary', GAMES, hard),
    byKind(async (kind) => percent(wonOf(await play(id, strength, 'ordinary', FEW, { only: [kind] })))),
    // What lights has a target of its own for this (targets.ts).
    byKind(async (kind) =>
      percent(wonOf(await play(id, strength, 'ordinary', isShooterKind(kind) ? FEW : GAMES, { only: but(kind) }))),
    ),
    byKind(async (kind) => percent(wonOf(await play(id, strength, 'good', 20, { ...hard, only: [kind] })))),
    good(kinds),
    byKind(async (kind) => await good(but(kind))),
  ]);
  tell(id, 'the kinds are played; last, the good player once it has practised');
  // Whoever wins every time has played this level at this strength before, too.
  const known = await learn(level, kinds, (one) => play(id, strength, 'good', 6, one));
  const knownAtHard = await learn(level, kinds, (one) => play(id, strength, 'good', 6, { ...one, ...hard }));
  const won = ordinary.filter((game) => game.won);
  const lost = ordinary.filter((game) => !game.won);
  return {
    id,
    with: playedWith(one),
    place,
    wish,
    strength,
    grades,
    wins: {
      weakAtEasy: percent(wonOf(weakAtEasy)),
      weak: percent(wonOf(weak)),
      ordinary: percent(wonOf(ordinary)),
      ordinaryAtHard: percent(wonOf(ordinaryAtHard)),
      good: percent(wonOf(await play(id, strength, 'good', GAMES, known))),
      goodAtHard: percent(wonOf(await play(id, strength, 'good', GAMES, { ...knownAtHard, ...hard }))),
    },
    clean: percent(won.filter(({ livesLost }) => livesLost === 0).length / Math.max(1, won.length)),
    toBoss: percent(lost.filter(({ isBossThrough }) => isBossThrough).length / Math.max(1, lost.length)),
    alone,
    lacking,
    aloneAtHard,
    without: await byKind(async (kind) => Math.round((100 * (less[kind] ?? 0)) / all) / 100),
    ...known,
    minutes: Math.round((10 * ordinary.reduce((sum, { steps }) => sum + steps, 0)) / ordinary.length / 1200) / 10,
  };
}

/** What a level's waves are changed for, over and over, before it is worth a whole measure. */
async function glance({ play }: Crew, { id, place, wish, level, isByHand }: Try): Promise<void> {
  const strength = isByHand
    ? level.strength
    : Math.round(await roughStrengthFor((at, games) => play(id, at, 'ordinary', games), wish, level.strength));
  const rate = async (who: 'ordinary' | 'good', games: number, rules: Parameters<Crew['play']>[4]) =>
    percent(wonOf(await play(id, strength, who, games, rules)));
  // "Khó" comes with the waves as well: what is written in the level was found for those before.
  const at = (percent: number) => ({ grade: { id: 'hard', percent } }) as const;
  const hard = await hardFor(async (percent) => wonOf(await play(id, strength, 'ordinary', 20, at(percent))), 0.05);
  const each = async (ask: (kind: TowerKind) => Promise<number>) =>
    await Promise.all(level.towers.map(async (kind) => [kind, await ask(kind)] as const));
  const but = (kind: TowerKind) => level.towers.filter((other) => other !== kind);
  const [all, weak, alone, aloneAtHard, lacking] = await Promise.all([
    play(id, strength, 'ordinary', FEW),
    play(id, strength, 'weak', 30, { grade: { id: 'easy', percent: EASIEST } }),
    each((kind) => rate('ordinary', 20, { only: [kind] })),
    // As often as the whole measure plays it: one game of these twenty is a miss.
    each((kind) => rate('good', 20, { ...at(hard), only: [kind] })),
    each((kind) => rate('ordinary', isShooterKind(kind) ? 20 : FEW, { only: but(kind) })),
  ]);
  const lost = all.filter(({ won }) => !won);
  const wins = percent(wonOf(all));
  const ofWeak = percent(wonOf(weak));
  const minutes = all.reduce((sum, { steps }) => sum + steps, 0) / all.length / 1200;
  const list = (found: readonly (readonly [TowerKind, number])[]) => found.map((one) => one.join(' ')).join(', ');
  const say = (isOut: boolean, what: string, bounds: string) =>
    console.log(`  ${isOut ? 'OUT ' : 'ok  '}${what}    (${bounds})`);
  console.log(`${place} ${id}: strength ${strength}, "Khó" ${hard} percent of it`);
  say(Math.abs(wins - wish) > AS_WISHED, `of 100 games an ordinary player wins ${wins}`, `wished ${wish}`);
  say(ofWeak < 100 * EASY_WINS, `a weak player at the easiest "Dễ": ${ofWeak}`, `at least ${100 * EASY_WINS}`);
  const half = wins / 2;
  say(
    alone.some(([, rate]) => rate > half),
    `with one kind alone: ${list(alone)}`,
    `each at most ${Math.floor(half)}`,
  );
  say(
    aloneAtHard.some(([, rate]) => rate > 0),
    `a good player at "Khó" with one kind alone: ${list(aloneAtHard)}`,
    'each 0',
  );
  // What shoots is held against all levels together (targets.ts): here it only shows what these waves ask for.
  say(
    lacking.some(([kind, rate]) => !isShooterKind(kind) && rate > wins - 10),
    `without one kind: ${list(lacking)}`,
    `a light at most ${wins - 10}; the others: the lower, the more these waves ask for it`,
  );
  say(minutes < 5 || minutes > 20, `minutes: ${minutes.toFixed(1)}`, '5 to 20');
  console.log(`  lost to a boss: ${lost.filter(({ isBossThrough }) => isBossThrough).length} of ${lost.length}`);
}

const row = (cells: readonly (string | number)[]): string => `| ${cells.join(' | ')} |`;
function print(all: readonly Measure[]): void {
  const every = [...new Set(all.flatMap(({ alone }) => Object.keys(alone)))] as TowerKind[];
  const kinds = every.join(' / ');
  const by = (record: Measure['alone']): string => every.map((kind) => record[kind] ?? '-').join(' / ');
  const names = ['', 'Level', 'Health', '"Dễ" / "Khó"', 'Weak at "Dễ"', 'Weak / ordinary / good'];
  names.push(
    'Ordinary / good at "Khó"',
    'Without a loss',
    'Lost to a boss',
    `Ordinary with one: ${kinds}`,
    `Ordinary without: ${kinds}`,
    `Good at "Khó" with one`,
    `Good without: ${kinds}`,
    'Minutes',
  );
  console.log(row(names));
  console.log(row(names.map(() => '---')));
  for (const one of all) {
    const { wins, grades } = one;
    const who = `${wins.weak} / ${wins.ordinary} / ${wins.good}`;
    const atHard = `${wins.ordinaryAtHard} / ${wins.goodAtHard}`;
    const cells = [one.place, one.id, one.strength, `${grades.easy} / ${grades.hard}`, wins.weakAtEasy, who, atHard];
    const { alone, lacking, aloneAtHard, without } = one;
    console.log(
      row([...cells, one.clean, one.toBoss, by(alone), by(lacking), by(aloneAtHard), by(without), one.minutes]),
    );
  }
}

const tweak = Object.fromEntries(
  (option('--try') ?? '')
    .split(',')
    .filter(Boolean)
    .map((one) => one.split('='))
    .map(([name, value]) => [name as string, Number(value)]),
);
const only = option('--only')?.split(',');
const open = (option('--open')?.split(',') ?? []) as TowerKind[];
const nobodys = open.filter((kind) => !Object.hasOwn(TOWERS, kind));
if (nobodys.length > 0) throw new Error(`no tower ${nobodys.join(', ')}`);
const write = process.argv.includes('--write');
const isQuick = process.argv.includes('--quick');
if (write && isQuick) throw new Error('--quick only looks; --write needs the whole measure');
if (write && (open.length > 0 || Object.keys(tweak).length > 0))
  throw new Error('--write takes the numbers as they are');
const unknown = only?.filter((id) => !TRIES.some((one) => one.id === id)) ?? [];
if (unknown.length > 0) throw new Error(`no level ${unknown.join(', ')}`);

const record = fileURLToPath(new URL('../test/balance.json', import.meta.url));
const before = JSON.parse(readFileSync(record, 'utf8')) as {
  readonly rules: number;
  readonly levels: readonly Measure[];
};
/** What is written down of a level, if it is still true. */
const known = (one: Try): Measure | undefined =>
  before.rules === RULES
    ? before.levels.find(({ id, with: played }) => id === one.id && played === playedWith(one))
    : undefined;
const asked = TRIES.filter((one) =>
  only ? only.includes(one.id) : !(write || isQuick) || process.argv.includes('--all') || !known(one),
);
if (asked.length === 0) console.log('every level is written down as it is now');

const crew = hire(tweak, open);
if (isQuick) {
  for (const one of asked) await glance(crew, { ...one, level: withTowers(one.level, open) });
  await crew.dismiss();
  console.log(`\n${Math.round((performance.now() - started) / 1000)} s`);
  process.exit();
}
const found = await Promise.all(asked.map((one) => measure(crew, { ...one, level: withTowers(one.level, open) })));
await crew.dismiss();
print(found);
console.log('');
// Some targets ask for all levels together: those that were not played count as they are written down.
const all = TRIES.flatMap((one) => found.find(({ id }) => id === one.id) ?? known(one) ?? []);
const others = all.filter((one) => !found.includes(one)).map(({ place, id }) => `${place} ${id}:`);
const isOurs = (line: string) => !others.some((other) => line.startsWith(other));
const { fresh, known: old } = missesOf(all);
const [wrong, left] = [fresh.filter(isOurs), old.filter(isOurs)];
for (const line of left) console.log(`known, and left: ${line}`);
for (const line of wrong) console.log(`MISSED: ${line}`);
console.log(
  wrong.length === 0
    ? 'no new miss'
    : `${wrong.length} new: \`pnpm check\` is red until the waves, or who gave the work, settle it`,
);
console.log(`\n${Math.round((performance.now() - started) / 1000)} s`);

if (write) {
  for (const { id, strength, grades } of found) {
    const file = fileURLToPath(new URL(`../content/levels/${id}.json`, import.meta.url));
    if (!existsSync(file)) continue;
    const own = (Object.keys(HEALTH) as (keyof typeof HEALTH)[])
      .filter((grade) => grades[grade] !== HEALTH[grade])
      .map((grade) => `"${grade}": ${grades[grade]}`);
    const text = readFileSync(file, 'utf8')
      .replace(/("strength"\s*:\s*)\d+/, `$1${strength}`)
      .replace(/^ {2}"grades": .*\n/m, '')
      .replace(/^ {2}"play": /m, `${own.length > 0 ? `  "grades": { ${own.join(', ')} },\n` : ''}$&`);
    writeFileSync(file, text);
  }
  writeFileSync(record, `${JSON.stringify({ rules: RULES, levels: all }, null, 2)}\n`);
  for (const tool of ['seal', 'known']) {
    const { status } = spawnSync(process.execPath, [fileURLToPath(new URL(`${tool}.ts`, import.meta.url))], {
      stdio: 'inherit',
    });
    if (status !== 0) throw new Error(`tools/${tool}.ts failed: what the lab found is written, the rest is not`);
  }
}

const unwon = unwonIn(fileURLToPath(new URL('../content/', import.meta.url)));
if (unwon.length > 0) console.log(`\nnot won as they are now, under rules ${RULES}: ${unwon.join(', ')}`);
