// Everything that comes, goes or moves: towers, enemies, shots and bursts. All instanced, so the draw calls stay the
// same however full the map is. What each looks like is in looks.ts; nothing here asks for a kind by name.
import {
  BoxGeometry,
  type BufferGeometry,
  Color,
  type Material,
  MathUtils,
  PlaneGeometry,
  type Scene,
  SphereGeometry,
} from 'three';
import type { EnemyKind, TowerKind } from '../../content/units.ts';
import type { GameEvent, State } from '../../rules/game.ts';
import { type Hex, hexKey, sameHex, UNIT } from '../../rules/hex.ts';
import { MAX_WAVE } from '../../rules/level.ts';
import type { GameMap, Road } from '../../rules/map.ts';
import { TILT } from './camera.ts';
import { ICE } from './colours.ts';
import { type Crowd, createCrowd } from './crowd.ts';
import type { ShotLook } from './look.ts';
import { ENEMY_LOOKS, TOWER_LOOKS } from './looks.ts';
import type { Lamps, Materials } from './materials.ts';
import type { Pieces } from './pieces.ts';
import { alongRoad, SQRT3, surfaceAt, toWorld } from './place.ts';

const WHITE = new Color('#ffffff');
const HEALTH = new Color('#5be07a');
const HEALTH_LOW = new Color('#ff6a50');
const SHADE = new Color('#0b1024');
const HEALTH_BACK = new Color('#141a30');
/** A slowed enemy: more than white in blue, so it turns cold and keeps something of its own colour. */
const COLD = new Color(0.75, 1.25, 1.9);
/** How long a burst is seen. */
export const PUFF_MS = 320;

interface Puff {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly size: number;
  readonly colour: Color;
  readonly born: number;
}

/** The most of each that can be in one picture of a map. */
export function roomOn(map: GameMap): Readonly<Record<'towers' | 'foes' | 'shots' | 'puffs', number>> {
  const towers = map.cells.filter((cell) => cell.ground === 'grass').length;
  // A wave begins when the last has gone. A shot lands before its tower fires again; twice, for one that was sold and
  // built again meanwhile. A burst is shorter than the rest between two shots, at any speed.
  return { towers, foes: MAX_WAVE, shots: 2 * towers, puffs: 2 * towers + MAX_WAVE };
}

/** What the view adds to a picture. */
export interface Eye {
  /** How far a cell is out of the land. */
  liftOf(hex: Hex): number;
  /** The tower of this cell is not drawn: something else is shown in its place. */
  readonly without?: Hex | undefined;
  /** Whether a place, or its lamplight, may be on the screen. */
  sees(x: number, z: number): boolean;
}
const ALL: Eye = { liftOf: () => 0, sees: () => true };

export interface Actors {
  /** Takes note of what a step did. */
  show(events: readonly GameEvent[], now: number): void;
  draw(state: State, between: number, now: number, eye?: Eye): void;
  /** A burst is still in the picture. */
  readonly busy: boolean;
  dispose(): void;
}

export function createActors(
  scene: Scene,
  map: GameMap,
  pieces: Pieces,
  materials: Omit<Materials, 'ground' | 'pale'>,
  lamps: Lamps,
): Actors {
  const room = roomOn(map);
  const crowds: Crowd[] = [];
  const crowd = (geometry: BufferGeometry, material: Material, most: number): Crowd => {
    const made = createCrowd(scene, geometry, material, most);
    crowds.push(made);
    return made;
  };
  const standing = (geometry: BufferGeometry, material: Material, most: number): Crowd => {
    const made = crowd(geometry, material, most);
    made.mesh.receiveShadow = true;
    return made;
  };
  const eachLook = <K extends string, L, R>(looks: Readonly<Record<K, L>>, make: (look: L) => R) =>
    Object.fromEntries(Object.entries<L>(looks).map(([kind, look]) => [kind, make(look)])) as Record<K, R>;

  const towers: Record<TowerKind, { stands: Crowd; turns: Crowd | undefined }[]> = eachLook(TOWER_LOOKS, ({ forms }) =>
    forms.map(({ stands, turns }) => {
      const made = {
        stands: standing(stands(pieces), materials.stone, room.towers),
        turns: turns && standing(turns.model(pieces), materials.stone, room.towers),
      };
      // Shadows are kept from picture to picture (sky.ts), so only what stands still throws one.
      made.stands.mesh.castShadow = true;
      return made;
    }),
  );
  const foes: Record<EnemyKind, Crowd> = eachLook(ENEMY_LOOKS, ({ model }) =>
    standing(model(), materials.smooth, room.foes),
  );
  const shades = crowd(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), materials.shade, room.foes);
  // The bars and halos face the camera; the pools lie on the ground.
  const bars = crowd(new PlaneGeometry(1, 0.13).rotateX(-TILT), materials.flat, 2 * room.foes);
  const shots: Record<ShotLook['shape'], Crowd> = {
    ball: crowd(new SphereGeometry(0.13, 8, 6), materials.flat, room.shots),
    bolt: crowd(new BoxGeometry(0.05, 0.05, 0.55), materials.flat, room.shots),
  };
  const puffs = crowd(new SphereGeometry(1, 10, 8), materials.flat, room.puffs);
  const pools = crowd(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), materials.glowing, room.towers);
  const lights = room.towers + room.foes + room.shots + room.puffs;
  const halos = crowd(new PlaneGeometry(1, 1).rotateX(-TILT), materials.glowing, lights);
  shades.mesh.renderOrder = pools.mesh.renderOrder = halos.mesh.renderOrder = 1;

  const tint = new Color();
  const dim = (colour: Color, power: number) => tint.copy(colour).multiplyScalar(power * lamps.value);
  /** Where a point in the rules' fixed point is, on the ground there. */
  const at = (point: Hex) => {
    const here = { q: point.q / UNIT, r: point.r / UNIT };
    return { ...toWorld(here.q, here.r), y: surfaceAt(map, here) };
  };
  let alive: Puff[] = [];
  /** Where each tower last aimed, by cell. */
  const aims = new Map<string, number>();

  function drawTowers(state: State, { liftOf, sees, without }: Eye): void {
    for (const shot of state.shots) {
      const from = toWorld(shot.from.q, shot.from.r);
      const to = at(shot.at);
      aims.set(hexKey(shot.from), Math.atan2(to.x - from.x, to.z - from.z));
    }
    for (const tower of state.towers) {
      const look = TOWER_LOOKS[tower.kind];
      const form = look.forms[tower.level];
      const crowd = towers[tower.kind][tower.level];
      if (!form || !crowd || (without && sameHex(tower, without))) continue;
      const { x, z } = toWorld(tower.q, tower.r);
      const y = surfaceAt(map, tower) + liftOf(tower);
      // Out of sight too: its shadow is kept for when the view gets there.
      crowd.stands.add(x, y, z, WHITE);
      if (!sees(x, z)) continue;
      if (form.turns) crowd.turns?.add(x, y + form.turns.at, z, WHITE, 1, 1, aims.get(hexKey(tower)) ?? 0);
      pools.add(x, y + 0.03, z + 0.15, dim(look.lamp, 0.17), 4.4);
      halos.add(x, y + form.lampAt, z + 0.5, dim(look.lamp, 0.2), 2.2 + tower.level * 0.3);
    }
  }

  function drawFoes(state: State, between: number, now: number, { sees }: Eye): void {
    for (const foe of state.foes) {
      const { size } = ENEMY_LOOKS[foe.kind];
      const road = map.roads[foe.road] as Road;
      const distance = Math.max(0, foe.distance - foe.moved * (1 - between));
      const { x, y: ground, z } = alongRoad(map, road, distance);
      if (!sees(x, z)) continue;
      // It looks a little ahead, so it turns before the corner; and never fully away, so its face shows.
      const next = alongRoad(map, road, Math.min(road.length, distance + UNIT * 0.4));
      const turn = next.x === x && next.z === z ? 0 : Math.atan2(next.x - x, next.z - z) * 0.6;
      const beat = now * 0.008 + foe.id * 1.7;
      shades.add(x, ground + 0.03, z, SHADE, size * 2.9);
      const y = ground + Math.abs(Math.sin(beat)) * 0.1;
      const squash = 1 + Math.sin(beat * 2) * 0.05;
      foes[foe.kind].add(x, y, z, foe.slow > 0 ? COLD : WHITE, size, size * squash, turn);
      if (foe.slow > 0) halos.add(x, y + size, z + size, dim(ICE, 0.03), size * 4);
      if (foe.health >= foe.maxHealth) continue;
      const left = Math.max(0.06, foe.health / foe.maxHealth);
      const wide = 0.5 + size;
      const top = y + size * 2.3 + 0.24;
      bars.add(x, top, z, HEALTH_BACK, wide + 0.06, 1.5);
      bars.add(x - (wide * (1 - left)) / 2, top + 0.02, z + 0.02, left > 0.4 ? HEALTH : HEALTH_LOW, wide * left, 1);
    }
  }

  function drawShots(state: State, between: number): void {
    for (const shot of state.shots) {
      const look = TOWER_LOOKS[shot.kind];
      const { shape, size, colour, from: muzzle, arc, halo } = look.shot;
      const from = toWorld(shot.from.q, shot.from.r);
      const to = at(shot.at);
      const start = surfaceAt(map, shot.from) + muzzle;
      const flown = MathUtils.clamp((state.step - 1 - shot.fired + between) / (shot.lands - shot.fired), 0, 1);
      const y = MathUtils.lerp(start, to.y + 0.35, flown) + Math.sin(Math.PI * flown) * arc;
      const x = MathUtils.lerp(from.x, to.x, flown);
      const z = MathUtils.lerp(from.z, to.z, flown);
      const turn = shape === 'bolt' ? Math.atan2(to.x - from.x, to.z - from.z) : 0;
      shots[shape].add(x, y, z, colour, size, size, turn);
      halos.add(x, y, z, dim(look.lamp, 0.5), halo);
    }
  }

  function drawPuffs(now: number): void {
    alive = alive.filter((puff) => now - puff.born < PUFF_MS);
    // Drawn without a time (a new size, a pause): a burst has no age then.
    if (now === 0) return;
    for (const puff of alive) {
      const age = (now - puff.born) / PUFF_MS;
      const size = puff.size * Math.sin(Math.PI * Math.min(1, age + 0.25));
      puffs.add(puff.x, puff.y + 0.1, puff.z, puff.colour, size, size * 0.35);
      halos.add(puff.x, puff.y + 0.5, puff.z, dim(puff.colour, (1 - age) * 0.3), puff.size * 3);
    }
  }

  return {
    show(events, now) {
      for (const event of events) {
        if (event.type === 'kill') {
          alive.push({ ...at(event.at), size: ENEMY_LOOKS[event.kind].size * 1.7, colour: WHITE, born: now });
        } else if (event.type === 'hit' && event.splash > 0) {
          const { burst } = TOWER_LOOKS[event.kind].shot;
          alive.push({ ...at(event.at), size: (event.splash / UNIT) * SQRT3 * 0.8, colour: burst, born: now });
        }
      }
    },
    draw(state, between, now, eye = ALL) {
      for (const each of crowds) each.clear();
      drawTowers(state, eye);
      drawFoes(state, between, now, eye);
      drawShots(state, between);
      drawPuffs(now);
      for (const each of crowds) each.commit();
    },
    get busy() {
      return alive.length > 0;
    },
    dispose() {
      for (const each of crowds) each.dispose();
    },
  };
}
