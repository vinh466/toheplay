// The games this version of the rules is known by. Each is played by the bot and folded into one number, every hundredth
// step of it, so a difference anywhere shows. known.json holds the numbers; Node checks them in known.test.ts, Chromium
// and WebKit in engines.ts. No Node or DOM here: the same file runs in all three.
import { LEVELS } from '../content/levels.ts';
import type { TowerKind } from '../content/units.ts';
import { command, fingerprint, newGame, type State, step } from '../rules/game.ts';
import { type Level, RULES, readLevel } from '../rules/level.ts';
import { type Habits, playBot } from './bot.ts';
import crossroads from './levels/crossroads.json' with { type: 'json' };
import withForms from './levels/crossroads-with-forms.json' with { type: 'json' };
import withPoison from './levels/crossroads-with-poison.json' with { type: 'json' };

function read(file: { readonly id: string }): Level {
  const { level, faults } = readLevel(file);
  if (!level) throw new Error(`${file.id}: ${JSON.stringify(faults)}`);
  return level;
}
/** Two gates: one road joins another, and one gate has two ways, one longer. No level of the game has these yet. */
export const CROSSROADS = read(crossroads);
/** The same land by day and by night, with last forms and aims: no level of the game has both a night and these. */
export const WITH_FORMS = read(withForms);
/** And with the tower that poisons: no level of the game has it together with a night. */
export const WITH_POISON = read(withPoison);

/** A changed plan gets a new name: under an old name, another game means other rules. */
const PLANS: Readonly<Record<string, readonly [plan: readonly TowerKind[], width: number, habits?: Habits]>> = {
  mixed: [['arrow', 'cannon', 'frost'], 6],
  bows: [['arrow'], 99],
  cannons: [['cannon', 'frost'], 4],
  trader: [['arrow', 'frost', 'cannon'], 5, { sells: true }],
  lights: [['arrow', 'cannon', 'lamp', 'frost'], 8],
  forms: [['arrow', 'cannon', 'frost'], 9, { forms: true }],
  poison: [['poison', 'arrow', 'frost', 'cannon'], 9, { forms: true, sells: true }],
};
/** A plan is played where all of its kinds may be built, and one with last forms where there are any. */
const plansOf = ({ towers, options }: Level) =>
  Object.entries(PLANS).filter(
    ([, [plan, , habits]]) => plan.every((kind) => towers.includes(kind)) && (options || !habits?.forms),
  );

/** The whole game in one number. */
function trace(level: Level, plan: readonly TowerKind[], width: number, habits?: Habits): number {
  const { log } = playBot(level, plan, width, habits);
  let state = newGame(level);
  let next = 0;
  let sum = 0x811c9dc5;
  const fold = () => {
    sum = Math.imul(sum ^ fingerprint(state), 0x01000193) >>> 0;
  };
  while (state.phase !== 'won' && state.phase !== 'lost') {
    for (let order = log[next]; order?.[0] === state.step; order = log[next]) {
      command(level, state, order[1]);
      next += 1;
    }
    const isDeed = step(level, state).some(({ type }) => type === 'deed');
    // Saved in the middle of what a boss does, of a fire or while poison works, and read again, a game goes on the same.
    const isAtWork = state.fires !== undefined || state.foes.some(({ poison }) => poison);
    if (isDeed || (isAtWork && state.step % 7 === 0)) state = JSON.parse(JSON.stringify(state)) as State;
    if (state.step % 100 === 0) fold();
  }
  fold();
  return sum;
}

export interface Known {
  readonly rules: number;
  /** By the level's id. The hash says which content of the level was played. */
  readonly levels: Readonly<
    Record<string, { readonly hash: string; readonly games: Readonly<Record<string, number>> } | undefined>
  >;
}

export const playKnown = (): Known => ({
  rules: RULES,
  levels: Object.fromEntries(
    [...LEVELS, CROSSROADS, WITH_FORMS, WITH_POISON].map((level) => [
      level.id,
      {
        hash: level.hash,
        games: Object.fromEntries(
          plansOf(level).map(([name, [plan, width, habits]]) => [name, trace(level, plan, width, habits)]),
        ),
      },
    ]),
  ),
});

/**
 * The lands on which something is played that no level of the game has yet: until one has it, games there may change.
 * From then on their numbers are kept, as all others are.
 */
const UNOPENED = [
  ...(LEVELS.some(({ options }) => options) ? [] : [WITH_FORMS.id]),
  ...(LEVELS.some(({ towers }) => towers.includes('poison')) ? [] : [WITH_POISON.id]),
];

/**
 * The games that are played in another way though their level is the same: the rules changed. A changed level needs no
 * new version of the rules, because a save names its level's content too.
 */
export const changedByRules = (old: Known, now: Known, unopened: readonly string[] = UNOPENED): string[] =>
  Object.entries(now.levels).flatMap(([id, level]) => {
    const before = old.levels[id];
    if (!level || before?.hash !== level.hash || unopened.includes(id)) return [];
    return Object.keys(level.games)
      .filter((name) => name in before.games && before.games[name] !== level.games[name])
      .map((name) => `${id}, ${name}`);
  });
