// The film of a last form (rules/film.ts), as it is seen: pale figures on the real road. It runs by the clock on the wall,
// for between two waves the game has no steps, and ends when nobody asks for it.
import { Color, type Material, MathUtils, type Object3D, type Texture } from 'three';
import { type EnemyKind, STEPS_PER_SECOND } from '../../content/units.ts';
import type { Film } from '../../rules/film.ts';
import type { Foe, GameEvent, State } from '../../rules/game.ts';
import { UNIT } from '../../rules/hex.ts';
import type { Road } from '../../rules/map.ts';
import type { Crowd } from './crowd.ts';
import { plain } from './enemies/plain.ts';
import { lookOf } from './formed.ts';
import { ENEMY_LOOKS } from './looks.ts';
import { type Monster, momentOf } from './monsters.ts';
import type { Pieces } from './pieces.ts';
import { alongRoad, SQRT3, toWorld } from './place.ts';
import type { Workings, Workshop } from './workings.ts';

/** A light of their own that takes most of their colour: one does not take them for those of the next wave. */
const PALE = { transparent: true, opacity: 0.62, emissive: new Color('#8f9fd6') };
const WHITE = new Color('#ffffff');
const COLD = new Color(0.6, 1.4, 2.2);
const [HEALTH, BACK] = [new Color('#8fe6b0'), new Color('#4c5878')];
/** How long a step is, and the longest gap between two pictures that counts. */
const [STEP_MS, GAP_MS] = [1000 / STEPS_PER_SECOND, 100];
/** The most of one kind in one film. */
const MOST = 12;

/** What the film needs beside what the forms at work do. */
export interface FilmOf {
  readonly pieces: Pieces;
  readonly smooth: Material;
  readonly walking: (moves: Texture) => Material;
  /** Shows what a step did as if it were one of the game. */
  readonly show: (events: readonly GameEvent[], now: number) => void;
  /** To be given back with the scene. */
  readonly own: (thing: { dispose(): void }) => void;
}
type Needs = FilmOf & Pick<Workshop, 'map' | 'calm' | 'crowdOf'> & { readonly wear: Workings['wear'] };

/** One who fell in it, or walks. */
interface Figure {
  readonly foe: Foe;
  readonly turn: number;
}

export function createFilm({ map, pieces, calm, smooth, walking, crowdOf, show, own, wear }: Needs) {
  const crowds = new Map<EnemyKind, Crowd>();
  /** Made when the first film with them runs: most games see none. */
  function crowdFor(kind: EnemyKind): Crowd {
    const known = crowds.get(kind);
    if (known) return known;
    const monster = pieces.monsters[kind];
    let crowd: Crowd;
    if (monster) {
      const moves = monster.moves();
      const pale = Object.assign(walking(moves), PALE);
      for (const each of [moves, pale]) own(each);
      crowd = crowdOf(monster.shape(), pale, MOST, true);
    } else crowd = crowdOf(plain(ENEMY_LOOKS[kind].paint), smooth, MOST);
    crowds.set(kind, crowd);
    return crowd;
  }
  let film: Film | undefined;
  /** When the last picture was, and how far it was between two steps. */
  let [last, between] = [0, 1];
  /** The state whose figures these are: another one begins with nobody lying there. */
  let shown: State | undefined;
  let fallen: (Figure & { readonly born: number })[] = [];
  const looked = new Map<number, Figure>();

  function go(now: number): void {
    if (!film) return;
    if (calm) film.hold();
    // Drawn without a time (a new size): as in the last picture.
    if (now === 0) return;
    between += Math.min(last === 0 ? 0 : now - last, GAP_MS) / STEP_MS;
    last = now;
    for (; between > 1; between--) {
      const events = film.next();
      if (film.state !== shown) fallen = [];
      shown = film.state;
      for (const event of events) {
        const was = event.type === 'kill' && looked.get(event.id);
        if (was) fallen.push({ ...was, born: film.state.step });
      }
      show(
        events.filter(({ type }) => type !== 'kill'),
        now,
      );
    }
  }

  function drawFigure({ foe, turn }: Figure, size: number, pose: (monster: Monster) => number) {
    const monster = pieces.monsters[foe.kind];
    const distance = Math.max(0, foe.distance - foe.moved * (1 - between));
    const place = alongRoad(map, map.roads[foe.road] as Road, distance);
    const { x, y, z } = place;
    const colour = foe.slow > 0 ? COLD : WHITE;
    crowdFor(foe.kind).add(x, y, z, colour, size, size, turn, monster ? pose(monster) : 0);
    wear(foe, x, y, z, size, turn, film ? film.state.step - 1 + between : 0);
    return place;
  }

  return {
    /** Goes on with it, or with another. Without one nothing is left of it. */
    run(next: Film | undefined, now: number): void {
      if (next !== film) {
        [film, last, between, shown, fallen] = [next, 0, 1, undefined, []];
        looked.clear();
      }
      go(now);
    },
    /** `head`: what turns on the pale tower. */
    draw(head: Object3D | undefined, bars: Crowd): void {
      if (!film) return;
      const { state } = film;
      const time = state.step - 1 + between;
      const [tower] = state.towers;
      const shot = state.shots.at(-1);
      const spins = tower && lookOf(tower)?.turns?.spins;
      if (head && spins) head.rotation.y = calm ? 0 : time * spins * 2 * Math.PI;
      else if (head && shot) {
        const [from, to] = [toWorld(shot.from.q, shot.from.r), toWorld(shot.at.q / UNIT, shot.at.r / UNIT)];
        head.rotation.y = Math.atan2(to.x - from.x, to.z - from.z);
      }
      looked.clear();
      for (const foe of state.foes) {
        const road = map.roads[foe.road] as Road;
        const [here, next] = [foe.distance, Math.min(road.length, foe.distance + UNIT * 0.4)].map((distance) =>
          alongRoad(map, road, distance),
        );
        if (!here || !next) continue;
        const figure = { foe, turn: Math.atan2(next.x - here.x, next.z - here.z) * 0.6 };
        looked.set(foe.id, figure);
        const size = ENEMY_LOOKS[foe.kind].size * film.sizeOf(foe);
        const { x, y, z } = drawFigure(figure, size, ({ walk, stride }) => {
          const rounds = ((foe.distance / UNIT) * SQRT3) / (stride * ENEMY_LOOKS[foe.kind].size) + foe.id * 0.37;
          return momentOf(walk, calm ? 0 : rounds - Math.floor(rounds));
        });
        const left = Math.max(0.06, foe.health / foe.maxHealth);
        if (left >= 1) continue;
        const [wide, top] = [0.5 + size, y + size * (pieces.monsters[foe.kind]?.top ?? 1) + 0.38];
        bars.add(x, top, z, BACK, wide + 0.06, 1.5);
        bars.add(x - (wide * (1 - left)) / 2, top + 0.02, z + 0.02, HEALTH, wide * left, 1);
      }
      for (const { born, ...figure } of fallen) {
        const age = (time - born) * STEP_MS;
        const { size } = ENEMY_LOOKS[figure.foe.kind];
        const fallMs = pieces.monsters[figure.foe.kind]?.fallMs ?? 1;
        const gone = MathUtils.clamp((age - fallMs) / 400, 0, 1);
        if (gone < 1)
          drawFigure({ ...figure, foe: { ...figure.foe, slow: 0 } }, size * (1 - gone), ({ fall }) =>
            momentOf(fall, Math.min(1, age / fallMs)),
          );
      }
    },
    /** How far the picture is between its last step and the next. */
    get between() {
      return between;
    },
    /** It needs the next picture too. */
    get busy() {
      return film !== undefined && !calm;
    },
  };
}
