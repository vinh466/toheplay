// The first level teaches by being played: one line at a time, beside what it speaks of, gone as soon as that is done.
// Later a level says the one thing that is new with it, once. All is read off the game as it stands, so nothing of it is
// in the save, no step can hold anybody up, and whoever knows the game already never sees more than what they have not
// done yet. Who has built in a game before is not told how one begins, and after the first lamp the flow no longer asks
// (game.ts).
import { ENEMIES, type EnemyKind, isShooterKind, type TowerKind } from '../content/units.ts';
import { allowed, type State } from '../rules/game.ts';
import { type Hex, hexKey, lengthSquared } from '../rules/hex.ts';
import type { Level } from '../rules/level.ts';
import { isNight } from '../rules/light.ts';

/** What is new with a level after the first. */
type New = 'gates' | 'dark' | 'large' | 'poison' | 'runs';
export interface Lesson {
  readonly step: 'grass' | 'tower' | 'horn' | 'raise' | New;
  /** The cell it speaks of, or else the thing of the HUD by its id. */
  readonly at?: Hex;
  readonly by?: string;
}
export interface Learning {
  /** All there are, in the order they are played. */
  readonly levels: readonly Level[];
  readonly level: Level;
  readonly state: State;
  readonly me: number;
  readonly chosen: Hex | undefined;
  /** The player has had the whole land on the glass. */
  readonly hasSeenAll: boolean;
  /** The player has built a tower, in this game or before it. */
  readonly isBuilder: boolean;
  /** What stands around the chosen cell now, by its id. */
  around(): readonly string[];
}

/** After so many waves nobody is told any more that towers can be raised. */
const LAST_WAVE = 3;
/** How far a first tower sees, about, in cells, squared. */
const NEAR = 4.9;

/** The free cell with the most of the road about it, for a first tower; of several the one nearest to the keep. */
export function goodCell({ map }: Level): Hex | undefined {
  const road = [...new Map(map.roads.flatMap(({ cells }) => cells.map((cell) => [hexKey(cell), cell]))).values()];
  let best: { hex: Hex; sees: number; far: number } | undefined;
  for (const { q, r, ground } of map.cells) {
    if (ground !== 'grass') continue;
    const sees = road.filter((cell) => lengthSquared(cell.q - q, cell.r - r) <= NEAR).length;
    const far = lengthSquared(map.keep.q - q, map.keep.r - r);
    if (!best || sees > best.sees || (sees === best.sees && far < best.far)) best = { hex: { q, r }, sees, far };
  }
  return best?.hex;
}

export function lessonOf(learning: Learning): Lesson | undefined {
  const { levels, level, state } = learning;
  if (state.phase !== 'ready') return undefined;
  return (level === levels[0] ? ofBuilding(learning) : undefined) ?? ofNews(learning);
}

function ofBuilding({ level, state, me, chosen, isBuilder, around }: Learning): Lesson | undefined {
  const { towers, wave } = state;
  if (towers.length === 0 && wave === 0) {
    if (!chosen) {
      const at = isBuilder ? undefined : goodCell(level);
      return at && { step: 'grass', at };
    }
    // Once a tower is looked at, its card says what the next touch does.
    const things = around();
    const by = things.find((id) => id.startsWith('act-'));
    return by && !things.includes('card') ? { step: 'tower', by } : undefined;
  }
  if (chosen) return undefined;
  if (wave === 0) return { step: 'horn', by: 'wave' };
  if (wave >= LAST_WAVE || towers.some((tower) => tower.level > 0)) return undefined;
  const raised = towers.find(({ q, r }) => allowed(level, state, { type: 'upgrade', player: me, q, r }));
  return raised && { step: 'raise', at: { q: raised.q, r: raised.r } };
}

interface News {
  readonly step: New;
  /** The thing of the HUD it stands beside. */
  readonly by: 'coming' | 'whole';
  /** The first level that has it tells of it, and no other. */
  has(level: Level): boolean;
  /** Now it helps, and the player has not shown yet that they know. */
  isDue(learning: Learning): boolean;
}

/** More cells than a phone shows at a height at which one can choose one. */
const LARGE = 350;
const lights = (kind: TowerKind) => !isShooterKind(kind);
/** The one whose armour the words tell of. */
const isShell = (kind: EnemyKind) => kind === 'shell';
const runs = (kind: EnemyKind) => ENEMIES[kind].deed?.does === 'runs';
/** The next wave is the first with one of these. */
const comes = ({ level, state }: Learning, isIt: (kind: EnemyKind) => boolean): boolean =>
  level.waves.findIndex(({ groups }) => groups.some(({ enemy }) => isIt(enemy))) === state.wave;
const lacks = ({ state }: Learning, isIt: (kind: TowerKind) => boolean): boolean =>
  !state.towers.some(({ kind }) => isIt(kind));
const isStart = ({ state }: Learning): boolean => state.wave === 0;

const NEWS: readonly News[] = [
  { step: 'gates', by: 'coming', has: ({ map }) => map.gates.length > 1, isDue: isStart },
  {
    step: 'dark',
    by: 'coming',
    has: ({ look }) => look.hours.some(({ hour }) => hour === 'night'),
    isDue: (now) => {
      const { look, towers } = now.level;
      const falls = isNight(look, now.state.wave + 1) && !isNight(look, now.state.wave);
      return falls && towers.some(lights) && lacks(now, lights);
    },
  },
  {
    step: 'large',
    by: 'whole',
    has: ({ map }) => map.cells.length > LARGE,
    isDue: (now) => isStart(now) && lacks(now, () => true) && !now.hasSeenAll,
  },
  {
    step: 'poison',
    by: 'coming',
    has: ({ towers }) => towers.includes('poison'),
    isDue: (now) => comes(now, isShell) && lacks(now, (kind) => kind === 'poison'),
  },
  {
    step: 'runs',
    by: 'coming',
    has: ({ waves }) => waves.some(({ groups }) => groups.some(({ enemy }) => runs(enemy))),
    isDue: (now) => comes(now, runs),
  },
];

/** What is new with this level, when it is about to matter. Nothing stands over a cell that one looks at. */
function ofNews(learning: Learning): Lesson | undefined {
  const { levels, level, chosen } = learning;
  if (chosen) return undefined;
  const news = NEWS.find(({ has, isDue }) => levels.find(has) === level && isDue(learning));
  return news && { step: news.step, by: news.by };
}
