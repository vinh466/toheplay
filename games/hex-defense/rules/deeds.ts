// What an enemy does besides walking: bosses do. One function for each deed, asked once a step after the blows have
// fallen; which enemy does what stands in content/units.ts, and nothing here knows one by name. Whole numbers, no chance.
import { CALM } from '../content/forms.ts';
import { type Deed, ENEMIES, type EnemyKind } from '../content/units.ts';
import type { Foe } from './game.ts';

type DeedOf<Does extends Deed['does']> = Extract<Deed, { does: Does }>;
/** Another enemy comes onto a road, so far along it. */
export type Join = (kind: EnemyKind, road: number, distance: number) => void;

const lostOf = ({ maxHealth, health }: Foe): number => maxHealth - Math.max(0, health);

/** Others come out about it, each time a part of its health is gone; the last of them when it falls. */
function calls({ kind, count, parts, apart }: DeedOf<'calls'>, foe: Foe, join: Join): number {
  const before = foe.done ?? 0;
  const due = Math.floor((lostOf(foe) * parts) / foe.maxHealth);
  for (let call = before; call < due; call++)
    for (let i = 0; i < count; i++) {
      // In a row with it in the middle. Every other row is moved by half a step: struck through two parts at once it
      // calls twice, and nobody stands in another.
      const halves = 2 * i - (count - 1) + (call % 2);
      join(kind, foe.road, foe.distance + Math.floor((halves * apart) / 2));
    }
  if (due > before) foe.done = due;
  return due - before;
}

/** From so much health on it walks faster, to the end of its road. */
function runs({ below }: DeedOf<'runs'>, foe: Foe): number {
  if (foe.done || foe.health <= 0 || foe.health * 100 > foe.maxHealth * below) return 0;
  foe.done = 1;
  return 1;
}

/** Does what is due. Says how often it did something now. */
export function act(foe: Foe, join: Join): number {
  const { deed } = ENEMIES[foe.kind];
  if (!deed) return 0;
  return deed.does === 'calls' ? calls(deed, foe, join) : runs(deed, foe);
}

/** How often one of this kind does its deed at most. */
export function timesOf(kind: EnemyKind): number {
  const { deed } = ENEMIES[kind];
  return deed ? (deed.does === 'calls' ? deed.parts : 1) : 0;
}

/** How far it walks in a step while nothing holds it. */
export function paceOf({ kind, done }: Foe): number {
  const { speed, deed } = ENEMIES[kind];
  return done && deed?.does === 'runs' ? Math.floor((speed * deed.pace) / 100) : speed;
}

/** How far it comes in so many steps, if nothing more befalls it: where frost stopped it, then in ice, and then freely. */
export function wayOf(foe: Foe, steps: number): number {
  const pace = paceOf(foe);
  const stands = Math.min(steps, Math.max(0, (foe.still ?? 0) - CALM));
  const slow = Math.max(stands, Math.min(steps, foe.slow));
  return (slow - stands) * (pace >> 1) + (steps - slow) * pace;
}

/** At which parts of its health, 0 to 1, something happens that its bar tells of beforehand. That it falls is known. */
export function marksOf(kind: EnemyKind): number[] {
  const { deed } = ENEMIES[kind];
  if (!deed) return [];
  if (deed.does === 'runs') return [deed.below / 100];
  return Array.from({ length: deed.parts - 1 }, (_, i) => (i + 1) / deed.parts);
}

/** Whom one of this kind calls in all if it is struck down, and how far from each other they come. */
export function calledBy(kind: EnemyKind): Pick<DeedOf<'calls'>, 'kind' | 'count' | 'apart'> | undefined {
  const { deed } = ENEMIES[kind];
  return deed?.does === 'calls' ? { ...deed, count: deed.count * deed.parts } : undefined;
}
