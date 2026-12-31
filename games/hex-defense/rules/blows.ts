// What falls on the enemies: shots where they come down, and what burns on the road. Whom it strikes, how hard, and what is
// left of them. A part of the step (game.ts).
import { CALM, formOf, type LastForm, statsOf } from '../content/forms.ts';
import { ENEMIES, type Shooter } from '../content/units.ts';
import type { Foe, GameEvent, Shot, State } from './game.ts';
import { hexKey, isInTheWay, isNear, UNIT } from './hex.ts';
import type { Level } from './level.ts';
import { cellOn, inTheDark, isNight, litBy } from './light.ts';
import { placeOf, roadOf } from './map.ts';
import { noteFree, noteHit, noteIce } from './tally.ts';

/** Whose a blow is. */
type By = Pick<Shot, 'kind' | 'player' | 'from' | 'fired' | 'form'>;
/** What of a tower's numbers one who is struck feels. */
type Blow = Pick<LastForm, 'damage' | 'onIce' | 'slow' | 'pierces' | 'stops' | 'brittle'>;

/**
 * What burns strikes first, and then the shots whose time has come. So a fire that a shot leaves now burns for the first
 * time `every` steps later, and for the last time when it has burnt for as long as it lasts.
 */
export function fall({ map, look }: Level, state: State, events: GameEvent[]): void {
  const { fires = [], shots } = state;
  if (shots.length === 0 && fires.length === 0) return;
  // By day and at dusk all of it is lit.
  const lit = isNight(look, state.wave) ? litBy(map, state.towers) : undefined;

  const strike = (by: By, blow: Blow, foe: Foe, isFire = false): void => {
    if (foe.health <= 0) return;
    const { kind, from, player, form } = by;
    const { hold, armour: plate, gold } = ENEMIES[foe.kind];
    // Where it stands now counts, not where it was aimed at.
    const isDark = lit !== undefined && !lit.has(hexKey(cellOn(roadOf(map, foe), foe.distance)));
    const seen = (damage: number) => (isDark ? inTheDark(damage) : damage);
    const more = (damage: number, percent: number) => Math.floor((damage * percent) / 100);
    // Ice first, then the light, then armour: what breaks ice is worth most against those who wear plate.
    const worn = foe.brittle ?? 0;
    const plain = seen(blow.damage);
    const damage = foe.slow > 0 ? seen(more(more(blow.damage, blow.onIce), 100 + worn)) : plain;
    const armour = blow.pierces ? 0 : plate;
    const at = placeOf(map, foe);
    const took = Math.min(foe.health, Math.max(1, damage - armour));
    const added = Math.max(0, took - Math.max(1, plain - armour));
    foe.health -= Math.max(1, damage - armour);
    noteHit(state, by, foe, took, added);
    const [brokeIce, isBlunted, isFall] = [damage > plain, 2 * armour > damage, foe.health <= 0];
    events.push({
      ...{ type: 'hit', kind, from, player, id: foe.id, enemy: foe.kind, at, took, added },
      ...{ brokeIce, isBlunted, isDark, isFall },
      ...(form && { form }),
      ...(isFire && { isFire }),
    });
    const slow = more(blow.slow, hold);
    const brittle = slow > 0 ? (blow.brittle ?? 0) : 0;
    // The ice is theirs who made it more brittle, or else who holds it longer.
    if (brittle > worn || (brittle === worn && slow > foe.slow)) noteIce(state, by, foe);
    if (brittle > worn) foe.brittle = brittle;
    foe.slow = Math.max(foe.slow, slow);
    const stop = more(blow.stops ?? 0, hold);
    if (stop > 0 && !foe.still) foe.still = stop + CALM;
    if (foe.health > 0) return;
    noteFree(state, foe);
    state.gold[player] = (state.gold[player] ?? 0) + gold;
    events.push({ type: 'kill', id: foe.id, kind: foe.kind, at });
  };

  for (const fire of fires) {
    const { splash, fire: burns } = formOf(fire.form);
    if (!burns || (fire.until - state.step) % burns.every !== 0) continue;
    const blow = { damage: burns.damage, onIce: 100, slow: 0, pierces: true } as const;
    for (const foe of state.foes) if (isNear(placeOf(map, foe), fire.at, splash)) strike(fire, blow, foe, true);
  }
  const burning = fires.filter(({ until }) => until > state.step);

  const byId = new Map(state.foes.map((foe) => [foe.id, foe]));
  for (const shot of shots) {
    const target = byId.get(shot.target);
    const stats = statsOf(shot) as Shooter & Partial<LastForm>;
    const { splash, line, fire } = stats;
    if (splash === 0 && target && target.health > 0) shot.at = placeOf(map, target);
    if (shot.lands > state.step) continue;
    const { kind, player, from, fired, form, at } = shot;
    events.push({ type: 'landed', kind, at, splash, ...(form && { form }) });
    const start = { q: from.q * UNIT, r: from.r * UNIT };
    const isHit = (place: ReturnType<typeof placeOf>) =>
      line ? isInTheWay(place, start, at, line, splash) : isNear(place, at, splash);
    const hit = splash > 0 ? state.foes.filter((foe) => isHit(placeOf(map, foe))) : target ? [target] : [];
    for (const foe of hit) strike(shot, stats, foe);
    if (fire && form) burning.push({ kind, form, player, from, at, fired, until: state.step + fire.lasts });
  }
  state.shots = shots.filter((shot) => shot.lands > state.step);
  if (burning.length > 0) state.fires = burning;
  else if (state.fires) delete state.fires;
}
