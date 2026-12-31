// The first level teaches by being played: one line at a time, beside what it speaks of, gone as soon as that is done.
// So does the first one with a night, before it falls. It is read off the game as it stands, so nothing of it is in the
// save, no step can hold anybody up, and whoever knows the game already never sees more than what they have not done yet.
// After the first lamp the flow no longer asks (game.ts).
import { isShooterKind, type TowerKind } from '../content/units.ts';
import { allowed, type State } from '../rules/game.ts';
import { type Hex, hexKey, lengthSquared } from '../rules/hex.ts';
import type { Level } from '../rules/level.ts';
import { isNight } from '../rules/light.ts';

export interface Lesson {
  readonly step: 'grass' | 'tower' | 'horn' | 'raise' | 'dark';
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
  return (level === levels[0] ? ofBuilding(learning) : undefined) ?? ofNight(learning);
}

function ofBuilding({ level, state, me, chosen, around }: Learning): Lesson | undefined {
  const { towers, wave } = state;
  if (towers.length === 0 && wave === 0) {
    if (!chosen) {
      const at = goodCell(level);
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

const lights = (kind: TowerKind) => !isShooterKind(kind);

/** Just before the first night there is. Whoever has built a light already knows. */
function ofNight({ levels, level, state, chosen }: Learning): Lesson | undefined {
  const { look, towers } = level;
  const isFirst = level === levels.find(({ look: { hours } }) => hours.some(({ hour }) => hour === 'night'));
  if (chosen || !isFirst || !isNight(look, state.wave + 1) || isNight(look, state.wave)) return undefined;
  if (!towers.some(lights) || state.towers.some(({ kind }) => lights(kind))) return undefined;
  return { step: 'dark', by: 'coming' };
}
