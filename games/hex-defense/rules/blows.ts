// What happens where a shot comes down: whom it strikes, how hard, and what is left of them. A part of the step (game.ts).
import { ENEMIES, type Shooter, TOWERS } from '../content/units.ts';
import type { GameEvent, State } from './game.ts';
import { hexKey, isNear } from './hex.ts';
import type { Level } from './level.ts';
import { cellOn, inTheDark, isNight, litBy } from './light.ts';
import { placeOf, roadOf } from './map.ts';
import { noteFree, noteHit, noteIce } from './tally.ts';

/** The shots whose time has come fall. */
export function land({ map, look }: Level, state: State, events: GameEvent[]): void {
  if (state.shots.length === 0) return;
  // By day and at dusk all of it is lit.
  const lit = isNight(look, state.wave) ? litBy(map, state.towers) : undefined;
  const byId = new Map(state.foes.map((foe) => [foe.id, foe]));
  for (const shot of state.shots) {
    const target = byId.get(shot.target);
    const level = TOWERS[shot.kind][shot.level] as Shooter;
    if (level.splash === 0 && target && target.health > 0) shot.at = placeOf(map, target);
    if (shot.lands > state.step) continue;
    events.push({ type: 'landed', kind: shot.kind, at: shot.at, splash: level.splash });
    const hit =
      level.splash > 0
        ? state.foes.filter((foe) => isNear(placeOf(map, foe), shot.at, level.splash))
        : target
          ? [target]
          : [];
    for (const foe of hit) {
      if (foe.health <= 0) continue;
      // Where it stands now counts, not where it was aimed at.
      const isDark = lit !== undefined && !lit.has(hexKey(cellOn(roadOf(map, foe), foe.distance)));
      const seen = (damage: number) => (isDark ? inTheDark(damage) : damage);
      // Ice first, then the light, then armour: what breaks ice is worth most against those who wear plate.
      const plain = seen(level.damage);
      const damage = foe.slow > 0 ? seen(Math.floor((level.damage * level.onIce) / 100)) : plain;
      const { armour } = ENEMIES[foe.kind];
      const at = placeOf(map, foe);
      const took = Math.min(foe.health, Math.max(1, damage - armour));
      const added = Math.max(0, took - Math.max(1, plain - armour));
      foe.health -= Math.max(1, damage - armour);
      noteHit(state, shot, foe, took, added);
      const [brokeIce, isBlunted, isFall] = [damage > plain, 2 * armour > damage, foe.health <= 0];
      const [{ kind, from, player }, { id, kind: enemy }] = [shot, foe];
      events.push({ type: 'hit', kind, from, player, id, enemy, at, took, added, brokeIce, isBlunted, isDark, isFall });
      const slow = Math.floor((level.slow * ENEMIES[foe.kind].hold) / 100);
      if (slow > foe.slow) noteIce(state, shot, foe);
      foe.slow = Math.max(foe.slow, slow);
      if (foe.health > 0) continue;
      noteFree(state, foe);
      state.gold[shot.player] = (state.gold[shot.player] ?? 0) + ENEMIES[foe.kind].gold;
      events.push({ type: 'kill', id: foe.id, kind: foe.kind, at });
    }
  }
  state.shots = state.shots.filter((shot) => shot.lands > state.step);
}
