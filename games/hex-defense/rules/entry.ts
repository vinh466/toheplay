// Through which gates a wave comes. On a land with one gate there is nothing to tell. The land shows it with arrows
// (client/scene/way.ts), the plates say it (client/hud/what.ts).
import type { State } from './game.ts';
import type { Level } from './level.ts';

/** How a gate is called, as one sees it on the land. */
export type Side = 'left' | 'middle' | 'right';
const SIDES: Readonly<Record<number, readonly Side[]>> = { 2: ['left', 'right'], 3: ['left', 'middle', 'right'] };

export interface Entry {
  /** Those of the land's gates, by their place in its list, in the order in which the first of each comes. */
  readonly gates: readonly number[];
  /** What they are called, from the left to the right; nothing where there are too many to tell them apart by a word. */
  readonly sides: readonly Side[];
  readonly isAll: boolean;
}

/** The gates of a wave, counted from 1. */
export function entryOf({ map, waves }: Pick<Level, 'map' | 'waves'>, wave: number): Entry | undefined {
  const groups = waves[wave - 1]?.groups;
  if (!groups || map.gates.length < 2) return undefined;
  const gates = [...new Set(groups.toSorted((a, b) => a.after - b.after).map(({ gate }) => gate))];
  const across = ({ q, r }: { q: number; r: number }) => q + r / 2;
  const order = [...map.gates.keys()].sort((a, b) => across(map.gates[a] as never) - across(map.gates[b] as never));
  const names = SIDES[map.gates.length] ?? [];
  const sides = names.filter((_, i) => gates.includes(order[i] as number));
  return { gates, sides, isAll: gates.length === map.gates.length };
}

/** The roads to show as those the next wave comes by: only while the game waits for the horn. */
export const leadsOf = (
  level: Pick<Level, 'map' | 'waves'>,
  { phase, wave }: Pick<State, 'phase' | 'wave'>,
): number[] =>
  phase === 'ready'
    ? (entryOf(level, wave + 1)?.gates ?? []).flatMap((gate) => level.map.gates[gate]?.roads ?? [])
    : [];
