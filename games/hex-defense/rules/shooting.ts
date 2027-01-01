// Whom a tower takes, and its shot. A part of the step (game.ts).
import { type Aim, type FormId, formOf, type LastForm, statsOf } from '../content/forms.ts';
import { ENEMIES, isShooterKind, type Shooter } from '../content/units.ts';
import { wayOf } from './deeds.ts';
import type { Foe, GameEvent, State } from './game.ts';
import { type Hex, isNear, lengthSquared, UNIT } from './hex.ts';
import { type GameMap, placeOf, roadOf } from './map.ts';

/** What says whom a tower aims at. */
export interface Aiming {
  readonly aim?: Aim | undefined;
  readonly form?: FormId | undefined;
}
/** Whom a tower takes first: as its player said, or else its form, or else who is nearest to the keep. */
export const aimOf = ({ aim, form }: Aiming): Aim => aim ?? (form && formOf(form).aim) ?? 'keep';

interface Place {
  readonly foe: Foe;
  readonly at: Hex;
  /** How far it still has to the keep. */
  readonly left: number;
}
/** Of two in reach the one with less of this is taken; of two with the same, who is nearer to the keep. */
const RANKS: Readonly<Record<Aim, (place: Place, from: Hex) => number>> = {
  keep: ({ left }) => left,
  // By what it came with: who is nearly felled is not let go for a fresh one.
  strongest: ({ foe }) => -foe.maxHealth,
  tower: ({ at }, from) => lengthSquared(at.q - from.q, at.r - from.r),
  last: ({ left }) => -left,
};

/** Whether frost would change how this one walks. */
const holds = (foe: Foe): boolean => foe.slow === 0 && ENEMIES[foe.kind].hold > 0;
/**
 * Whom a tower that poisons lets pass: who is too quick for frost is so for a dart too, and in who is at the keep before
 * it worked once it would be wasted.
 */
const escapes = ({ foe, left }: Place, { poison, flight }: Shooter): boolean =>
  poison !== undefined && (ENEMIES[foe.kind].hold === 0 || wayOf(foe, flight + poison.every) >= left);
/** In whom there is poison, or soon will be: of two towers that loaded together one would else waste its dart. */
const poisonedIn = ({ foes, shots }: State): Set<number> =>
  new Set([
    ...foes.filter(({ poison }) => poison).map(({ id }) => id),
    ...shots.filter((shot) => (statsOf(shot) as Shooter).poison).map(({ target }) => target),
  ]);

/** Every tower that has rested takes one of those in its reach, or several, and shoots. */
export function shoot(map: GameMap, state: State, events: GameEvent[]): void {
  if (state.foes.length === 0) {
    for (const tower of state.towers) if (tower.cooldown > 0) tower.cooldown -= 1;
    return;
  }
  const places = state.foes.map(
    (foe): Place => ({
      foe,
      at: placeOf(map, foe),
      // Roads differ in length, so who is nearest to the keep is counted from the keep.
      left: roadOf(map, foe).length - foe.distance,
    }),
  );
  /** Asked for when a tower is ready that poisons, and kept for the others of this step. */
  let poisoned: Set<number> | undefined;
  for (const tower of state.towers) {
    if (tower.cooldown > 0) {
      tower.cooldown -= 1;
      continue;
    }
    const { kind, level, player, form } = tower;
    if (!isShooterKind(kind)) continue;
    const stats = statsOf(tower) as Shooter & Partial<LastForm>;
    const { targets = 1, parts, isAround } = stats;
    const middle = { q: tower.q * UNIT, r: tower.r * UNIT };
    const rankOf = RANKS[aimOf(tower)];
    const taken: Place[] = [];
    if (stats.poison) poisoned ??= poisonedIn(state);
    for (let n = 0; n < targets; n++) {
      let best: Place | undefined;
      let bestRank = 0;
      let bestFresh = false;
      for (const place of places) {
        if (!isNear(place.at, middle, stats.range) || (n > 0 && taken.includes(place))) continue;
        if (escapes(place, stats)) continue;
        // Whatever its aim, frost first takes those who still walk at full speed and that it can hold, and poison those
        // in whom there is none.
        const fresh = stats.poison ? !poisoned?.has(place.foe.id) : stats.slow > 0 && holds(place.foe);
        const rank = rankOf(place, middle);
        if (best) {
          if (fresh !== bestFresh ? bestFresh : rank > bestRank) continue;
          if (fresh === bestFresh && rank === bestRank && place.left >= best.left) continue;
        }
        best = place;
        bestRank = rank;
        bestFresh = fresh;
      }
      if (!best) break;
      taken.push(best);
    }
    if (taken.length === 0) continue;
    tower.cooldown = stats.wait;
    const from = { q: tower.q, r: tower.r };
    const send = (target: number, at: Hex) =>
      state.shots.push({
        ...{ kind, level, player, from, target, at, fired: state.step, lands: state.step + stats.flight },
        ...(form && { form }),
      });
    for (const { foe, at } of taken) {
      if (stats.poison) poisoned?.add(foe.id);
      if (!parts) send(foe.id, isAround ? middle : at);
      // What would come down before the gate or in the keep is lost.
      for (let i = 0; parts && i < parts.count; i++) {
        const distance = foe.distance + Math.floor(((2 * i - parts.count + 1) * parts.apart) / 2);
        if (distance >= 0 && distance < roadOf(map, foe).length) send(foe.id, placeOf(map, { ...foe, distance }));
      }
    }
    events.push({ type: 'shot', kind, from, ...(form && { form }) });
  }
}
