// A wave that a test sets out itself: enemies where it wants them on the first road of the crossroads, towers beside it,
// and nobody else to come.
import { FORM_IDS, type FormId, formOf } from '../content/forms.ts';
import { type EnemyKind, type ShooterKind, TOWERS, type TowerKind } from '../content/units.ts';
import { command, type GameEvent, newGame, type State, step } from '../rules/game.ts';
import { type Hex, lengthSquared, UNIT } from '../rules/hex.ts';
import type { Level } from '../rules/level.ts';
import type { MapOptions } from '../rules/options.ts';
import { spots } from './bot.ts';
import { CROSSROADS } from './known.ts';

export const ALL: MapOptions = { forms: 3, each: 'any', aims: true, open: [] };
/** Every tower, every form. */
export const LEVEL: Level = { ...CROSSROADS, options: ALL, towers: Object.keys(TOWERS) as TowerKind[] };
export const FIRST = LEVEL.map.roads[0]?.cells ?? [];
export const away = (a: Hex, b: Hex): number => lengthSquared(a.q - b.q, a.r - b.r);
/** Where towers may stand, those beside the middle of the first road before the others. */
const middle = FIRST[6] as Hex;
export const SPOTS: readonly Hex[] = spots(LEVEL.map).sort((a, b) => away(a, middle) - away(b, middle));
export const at = (hex: Hex, player = 0) => ({ player, q: hex.q, r: hex.r });

export const rich = (level = LEVEL, players = 1): State => {
  const state = newGame(level, players);
  state.gold = state.gold.map(() => 100_000);
  return state;
};
/** A tower of the highest level, of a form if one is named. */
export function raise(state: State, hex: Hex, kind: TowerKind, form?: FormId, level = LEVEL): void {
  command(level, state, { type: 'build', ...at(hex), kind });
  for (let i = 1; i < TOWERS[kind].length; i++) command(level, state, { type: 'upgrade', ...at(hex) });
  if (form && !command(level, state, { type: 'form', ...at(hex), form })) throw new Error(`${form} was refused`);
}
export const HEALTH = 1_000_000;
export interface Standing {
  readonly kind?: EnemyKind;
  /** In cells along the first road. */
  readonly along: number;
  readonly health?: number;
}
/** A wave under way with these on the first road, and nobody else to come. */
export function field(
  foes: readonly Standing[],
  towers: readonly (readonly [Hex, FormId | ShooterKind])[] = [],
): State {
  const state = rich();
  Object.assign(state, { phase: 'wave', wave: 1, step: 100_000 });
  state.foes = foes.map(({ kind = 'walker', along, health = HEALTH }, i) => ({
    ...{ id: i + 1, kind, road: 0, maxHealth: health, health, moved: 0, slow: 0 },
    distance: Math.round(along * UNIT),
  }));
  for (const [hex, what] of towers) {
    const form = FORM_IDS.find((id) => id === what);
    raise(state, hex, form ? formOf(form).of : (what as ShooterKind), form);
  }
  return state;
}
/** Steps until something of this kind happened, and what that step did. */
export function until(state: State, type: GameEvent['type'], most = 400): GameEvent[] {
  for (let i = 0; i < most; i++) {
    const events = step(LEVEL, state);
    if (events.some((event) => event.type === type)) return events;
  }
  throw new Error(`no ${type}`);
}
export type Hit = Extract<GameEvent, { type: 'hit' }>;
export const hitsIn = (events: readonly GameEvent[]) => events.filter((event): event is Hit => event.type === 'hit');
/** Where along the first road the tower's cell is nearest to it. */
export const nearest = (hex: Hex): number =>
  FIRST.reduce((best, cell, i) => (away(cell, hex) < away(FIRST[best] as Hex, hex) ? i : best), 0);
