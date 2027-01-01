// The moments a person or an agent wants to begin at, as saves (packet dev-form, V9). A bot plays up to them by the
// game's own rules, so a change of the rules or of a level, which drops every game under way, costs one command:
//
//   node apps/play/dev/scenes/make.ts hex-defense
import { playerOf } from '../../../../games/hex-defense/bots/player.ts';
import type { Lamps } from '../../../../games/hex-defense/client/campaign.ts';
import { readSave, writeSave } from '../../../../games/hex-defense/client/save.ts';
import { LEVELS } from '../../../../games/hex-defense/content/levels.ts';
import { ENEMIES, type EnemyKind, isBoss } from '../../../../games/hex-defense/content/units.ts';
import { paceOf } from '../../../../games/hex-defense/rules/deeds.ts';
import {
  type Command,
  command,
  type GameEvent,
  newGame,
  type State,
  step,
} from '../../../../games/hex-defense/rules/game.ts';
import type { Level } from '../../../../games/hex-defense/rules/level.ts';
import { isNight } from '../../../../games/hex-defense/rules/light.ts';

/** Steps in a second. */
const SECOND = 20;

/**
 * The fine picture, as if the player had chosen it. After a whole wave the game asks how many pictures a second there
 * were, and the agent's clock makes ten (player/screen.ts): it would take the machine for a weak phone, turn to the simple
 * picture and draw everything anew, and whoever judges the looks would judge the wrong ones.
 */
const FINE = { all: { 'picture.touch': 'fine', 'picture.mouse': 'fine' }, maps: {} };

/** A save of a player who is in this game, and held the islands before it. */
function saveOf(game: State): unknown {
  const before = LEVELS.slice(
    0,
    LEVELS.findIndex(({ id }) => id === game.level),
  );
  const lamps: Lamps = Object.fromEntries(before.map(({ id }) => [id, ['held']]));
  return writeSave({ ...readSave(undefined, LEVELS), settings: FINE, lamps, game }, LEVELS);
}

/** Asked after every step, and before every order with what is about to be done. */
type Seen = (state: State, events: readonly GameEvent[], order?: Command) => boolean;

/**
 * Plays a level as the good bot does and stops as soon as `isIt` says so, or `early` steps before. With another seed
 * the bot may lose first; then somebody has to look at it.
 */
function playedTo(level: Level, isIt: Seen, early = 0, seed = 1): State {
  const found = soughtIn(level, isIt, early, seed);
  if (!found) throw new Error(`${level.id} was over before the moment came`);
  return found;
}

/** The last wave when most are on the road and the towers shoot. */
function lastCrowd(level: Level): State {
  const inLast = ({ wave, shots }: State) => wave === level.waves.length && shots.length > 0;
  let most = 0;
  soughtIn(level, (state) => {
    if (inLast(state)) most = Math.max(most, state.foes.length);
    return false;
  });
  return playedTo(level, (state) => inLast(state) && state.foes.length === most);
}

function soughtIn(level: Level, isIt: Seen, early = 0, seed = 1): State | undefined {
  const orders: [at: number, order: Command][] = [];
  playerOf(level)('good', seed, { tape: ({ step: at }, order) => orders.push([at, order]) });
  // The same game once more, by its orders: the bot's own keeps no tally, and the player's does.
  const state = newGame(level);
  const past: State[] = [];
  for (;;) {
    while (orders[0]?.[0] === state.step) {
      const [, order] = orders.shift() as [number, Command];
      if (isIt(state, [], order)) return state;
      command(level, state, order);
    }
    // It blows the horn as soon as it has built, and tells nobody.
    if (state.phase === 'ready') command(level, state, { type: 'wave', player: 0 });
    past.push(structuredClone(state));
    if (isIt(state, step(level, state))) return past.at(-1 - early) as State;
    if (past.length > early) past.shift();
    if (state.phase === 'won' || state.phase === 'lost') return undefined;
  }
}

const levelWith = (isIt: (level: Level) => boolean): Level => {
  const found = LEVELS.find(isIt);
  if (!found) throw new Error('no level has what this moment needs');
  return found;
};

const hasPoison = ({ towers }: Level): boolean => towers.includes('poison');

const canRun = (kind: EnemyKind): boolean => ENEMIES[kind].deed?.does === 'runs';

/** Of every island but the first: nobody has touched it, `<id>`, and its last wave at its fullest, `<id>-dot-cuoi`. */
const ofEach: readonly (readonly [string, () => unknown])[] = LEVELS.slice(1).flatMap((level) => [
  [level.id, () => saveOf(newGame(level))],
  [`${level.id}-dot-cuoi`, () => saveOf(lastCrowd(level))],
]);

/** Each scene by its name. */
export const MOMENTS: Readonly<Record<string, () => unknown>> = {
  ...Object.fromEntries(ofEach),

  /** An island nobody has touched: no tower, no wave. */
  'dao-moi': () => saveOf(newGame(levelWith(() => true))),

  /** The fifth wave of the first island, with a crowd on the road and towers that shoot. */
  'giua-dot': () =>
    saveOf(
      playedTo(
        levelWith(() => true),
        ({ wave, foes, shots }) => wave === 5 && foes.length >= 6 && shots.length > 0,
      ),
    ),

  /** A night with lamps: a crowd comes out of the dark, and some of it is lit. */
  'dem-den': () => {
    const level = levelWith(({ towers }) => towers.includes('lamp'));
    const isLit = ({ towers }: State) => towers.some(({ kind }) => kind === 'lamp');
    return saveOf(
      playedTo(
        level,
        (state) => isNight(level.look, state.wave) && state.foes.length >= 6 && state.shots.length > 0 && isLit(state),
      ),
    );
  },

  /** Two seconds more, and the first boss there is comes through its gate. */
  'trum-toi': () =>
    saveOf(
      playedTo(
        levelWith(({ waves }) => waves.some(({ groups }) => groups.some(({ enemy }) => isBoss(enemy)))),
        (_, events) => events.some(({ type }) => type === 'came'),
        2 * SECOND,
      ),
    ),

  /** Between two waves: a tower is of the highest level, and there is the gold for its last form, the first of the game. */
  'truoc-dang-cuoi': () =>
    saveOf(
      playedTo(
        levelWith(({ options }) => options !== undefined),
        (_, _events, order) => order?.type === 'form',
      ),
    ),

  /** The last wave, with enemies on the road, five last forms at work and a fire that burns. */
  'nhieu-dang-cuoi': () =>
    saveOf(
      playedTo(
        levelWith(({ options }) => options !== undefined),
        ({ towers, foes, shots, fires }) =>
          towers.filter(({ form }) => form).length >= 5 && foes.length >= 7 && shots.length > 1 && !!fires?.length,
        0,
        // In this game the five are of all three kinds, and the road is not empty yet when the fifth is there.
        4,
      ),
    ),

  /** Enemies with poison in them, one of them in armour and one just before frost catches it, among six towers or more. */
  'quai-trung-doc': () =>
    saveOf(
      playedTo(levelWith(hasPoison), ({ towers, foes }) => {
        const sick = foes.filter(({ poison }) => poison);
        const isArmoured = sick.some(({ kind }) => ENEMIES[kind].armour > 0);
        return sick.length >= 4 && isArmoured && sick.some(({ slow }) => slow > 0) && towers.length >= 6;
      }),
    ),

  /** Đá Tảng has lost half its health and begins to run, with four kinds of tower about it and last forms at work. */
  'da-tang-chay': () =>
    saveOf(
      playedTo(
        levelWith(({ waves }) => waves.some(({ groups }) => groups.some(({ enemy }) => canRun(enemy)))),
        ({ towers, foes }) =>
          foes.some((foe) => canRun(foe.kind) && paceOf(foe) > ENEMIES[foe.kind].speed) &&
          towers.some(({ form }) => form) &&
          new Set(towers.map(({ kind }) => kind)).size >= 4,
      ),
    ),
};

/** Why the game would not go on from this save, by the very reader it has; `undefined` when it does. */
export const whyNot = (save: unknown): string | undefined =>
  readSave(save, LEVELS).game
    ? undefined
    : 'it has no game under way, or one of other rules or of a level that changed';
