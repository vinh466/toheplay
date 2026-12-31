// Whom a tower takes, and its shot. A part of the step (game.ts).
import { ENEMIES, isShooterKind, type Shooter, TOWERS } from '../content/units.ts';
import type { Foe, GameEvent, State } from './game.ts';
import { isNear, UNIT } from './hex.ts';
import { type GameMap, placeOf, roadOf } from './map.ts';

/** Whether frost would change how this one walks. */
const holds = (foe: Foe): boolean => foe.slow === 0 && ENEMIES[foe.kind].hold > 0;

/** Every tower that has rested takes one of those in its reach and shoots. */
export function shoot(map: GameMap, state: State, events: GameEvent[]): void {
  if (state.foes.length === 0) {
    for (const tower of state.towers) if (tower.cooldown > 0) tower.cooldown -= 1;
    return;
  }
  const places = state.foes.map((foe) => ({
    foe,
    at: placeOf(map, foe),
    // Roads differ in length, so who is nearest to the keep is counted from the keep.
    left: roadOf(map, foe).length - foe.distance,
  }));
  for (const tower of state.towers) {
    if (tower.cooldown > 0) {
      tower.cooldown -= 1;
      continue;
    }
    const { kind } = tower;
    if (!isShooterKind(kind)) continue;
    const level = TOWERS[kind][tower.level] as Shooter;
    const from = { q: tower.q * UNIT, r: tower.r * UNIT };
    // The one nearest to the keep; frost first takes one that still walks at full speed and that it can hold.
    let best: (typeof places)[number] | undefined;
    for (const place of places) {
      if (!isNear(place.at, from, level.range)) continue;
      const fresh = kind === 'frost' && holds(place.foe);
      const bestFresh = kind === 'frost' && best !== undefined && holds(best.foe);
      if (!best || (fresh && !bestFresh) || (fresh === bestFresh && place.left < best.left)) best = place;
    }
    if (!best) continue;
    tower.cooldown = level.wait;
    state.shots.push({
      kind,
      level: tower.level,
      player: tower.player,
      from: { q: tower.q, r: tower.r },
      target: best.foe.id,
      at: best.at,
      fired: state.step,
      lands: state.step + level.flight,
    });
    events.push({ type: 'shot', kind, from: { q: tower.q, r: tower.r } });
  }
}
