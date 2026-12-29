// The games this version of the rules is known by. Each is played by the bot and folded into one number, every hundredth
// step of it, so a difference anywhere shows. known.json holds the numbers; Node checks them in known.test.ts, Chromium
// and WebKit in engines.ts. No Node or DOM here: the same file runs in all three.
import { LEVELS } from '../content/levels.ts';
import type { TowerKind } from '../content/units.ts';
import { command, fingerprint, newGame, step } from '../rules/game.ts';
import { type Level, RULES, readLevel } from '../rules/level.ts';
import { playBot } from './bot.ts';
import crossroads from './levels/crossroads.json' with { type: 'json' };

const read = readLevel(crossroads);
if (!read.level) throw new Error(`crossroads: ${JSON.stringify(read.faults)}`);
/** Two gates: one road joins another, and one gate has two ways. No level of the game has both yet. */
export const CROSSROADS: Level = read.level;

const PLANS: Readonly<Record<string, readonly [plan: readonly TowerKind[], width: number]>> = {
  mixed: [['arrow', 'cannon', 'frost'], 6],
  bows: [['arrow'], 99],
  cannons: [['cannon', 'frost'], 4],
};

/** The whole game in one number. */
function trace(level: Level, plan: readonly TowerKind[], width: number): number {
  const { log } = playBot(level, plan, width);
  const state = newGame(level);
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
    step(level, state);
    if (state.step % 100 === 0) fold();
  }
  fold();
  return sum;
}

export interface Known {
  readonly rules: number;
  readonly games: Readonly<Record<string, number>>;
}

export const playKnown = (): Known => ({
  rules: RULES,
  games: Object.fromEntries(
    [...LEVELS, CROSSROADS].flatMap((level) =>
      Object.entries(PLANS).map(([name, [plan, width]]) => [`${level.id}, ${name}`, trace(level, plan, width)]),
    ),
  ),
});
