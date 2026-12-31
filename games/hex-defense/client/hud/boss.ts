// The boss of a wave as the HUD tells of it: who it is, before and while it is here, and how much of it is left.
import { type EnemyKind, isBoss } from '../../content/units.ts';
import { marksOf } from '../../rules/deeds.ts';
import type { State } from '../../rules/game.ts';
import type { Level } from '../../rules/level.ts';

export interface Boss {
  readonly kind: EnemyKind;
  /** How much of its health is left, 0 to 1: 0 before it comes and once it is gone. */
  readonly left: number;
  /** At which parts of its health something happens. */
  readonly marks: readonly number[];
}

/** Who leads a wave, if a boss does. */
export const leaderOf = ({ waves }: Pick<Level, 'waves'>, wave: number): EnemyKind | undefined =>
  waves[wave - 1]?.groups.find(({ enemy }) => isBoss(enemy))?.enemy;

/** The boss whose bar stands on the glass. Its place is free from the start of its wave, so that nothing moves for it. */
export function bossOf({ foes, phase, wave }: State, level: Pick<Level, 'waves'>): Boss | undefined {
  if (phase !== 'wave') return undefined;
  const here = foes.find(({ kind }) => isBoss(kind));
  const kind = here?.kind ?? leaderOf(level, wave);
  return kind && { kind, left: here ? here.health / here.maxHealth : 0, marks: marksOf(kind) };
}
