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
import type { Foe, GameEvent, State } from '../../rules/game.ts';
import { type Hex, hexKey, sameHex, UNIT } from '../../rules/hex.ts';
import { MAX_WAVE } from '../../rules/level.ts';
import type { GameMap, Road } from '../../rules/map.ts';
import { TILT } from './camera.ts';
import { ICE } from './colours.ts';
import { type Crowd, createCrowd } from './crowd.ts';
import { PLAIN_TOP, plain } from './enemies/plain.ts';
import type { ShotLook } from './look.ts';
import { ENEMY_LOOKS, TOWER_LOOKS } from './looks.ts';
import type { Lamps, Materials } from './materials.ts';
import type { Clip, Monster } from './monsters.ts';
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
/** How long one who fell lies there, and how long it then takes to sink into the ground. */
const LIES_MS = 260;
const SINKS_MS = 320;
/** The most who can lie there at once; past it the first to fall is gone. */
const FALLEN = 40;

/** One who fell: it is no part of the game any more, only of the picture. */
interface Fallen {
  readonly kind: EnemyKind;
  readonly monster: Monster;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly turn: number;
  readonly colour: Color;
  readonly born: number;
}

/** The moment of a clip, as the table of moves counts them; `share` of 0 is its first, 1 its last. */
const momentOf = ({ from, count }: Clip, share: number) => from + Math.min(share * count, count - 0.001);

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
  /** One is close enough to see near shapes. */
  readonly isNear: boolean;
}
const ALL: Eye = { liftOf: () => 0, sees: () => true, isNear: true };

export interface Actors {
  /** Takes note of what a step did. */
  show(events: readonly GameEvent[], now: number): void;
  /** Forgets what is left of a game. */
  clear(): void;
  draw(state: State, between: number, now: number, eye?: Eye): void;
  /** A burst, or one who fell, is still in the picture. */
  readonly busy: boolean;
  dispose(): void;
}

/** `calm`: nobody moves a leg; they only go along their road. Nor does one tell this of falls then (game.ts). */
export function createActors(
  scene: Scene,
  map: GameMap,
  pieces: Pieces,
  materials: Omit<Materials, 'ground' | 'pale'>,
  lamps: Lamps,
  calm = false,
): Actors {
  const room = roomOn(map);
  const crowds: Crowd[] = [];
  const crowd = (geometry: BufferGeometry, material: Material, most: number, poses = false): Crowd => {
    const made = createCrowd(scene, geometry, material, most, { poses });
    crowds.push(made);
    return made;
  };
  const standing = (geometry: BufferGeometry, material: Material, most: number, poses = false): Crowd => {
    const made = crowd(geometry, material, most, poses);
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
  /** What only those who walk need, to be given back. */
  const owned: { dispose(): void }[] = [];
  const foes = Object.fromEntries(
    (Object.keys(ENEMY_LOOKS) as EnemyKind[]).map((kind) => {
      const monster = pieces.monsters[kind];
      if (!monster) return [kind, standing(plain(ENEMY_LOOKS[kind].paint), materials.smooth, room.foes)];
      const moves = monster.moves();
      const material = materials.walking(moves);
      owned.push(moves, material);
      return [kind, standing(monster.shape(), material, room.foes + FALLEN, true)];
    }),
  ) as Record<EnemyKind, Crowd>;
  const nearShapes = Object.entries(pieces.monsters) as [EnemyKind, Monster][];
  const shades = crowd(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), materials.shade, room.foes + FALLEN);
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
  let fallen: Fallen[] = [];
  /** The time of the last picture that had one. */
  let seenAt = 0;
  /** Which way each enemy looked in the last picture, and whether it was cold. */
  const looked = new Map<number, { turn: number; colour: Color }>();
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

  /** How it stands on its way: a monster walks as far as it has come, so its feet hold the ground, and frost slows them. */
  function stanceOf({ kind, id }: Foe, distance: number, now: number) {
    const { size } = ENEMY_LOOKS[kind];
    const monster = pieces.monsters[kind];
    if (!monster) {
      const beat = now * 0.008 + id * 1.7;
      return {
        rise: Math.abs(Math.sin(beat)) * 0.1,
        height: size * (1 + Math.sin(beat * 2) * 0.05),
        pose: 0,
        top: PLAIN_TOP,
      };
    }
    // Not all in step.
    const rounds = ((distance / UNIT) * SQRT3) / (monster.stride * size) + id * 0.37;
    const pose = calm ? 0 : momentOf(monster.walk, rounds - Math.floor(rounds));
    return { rise: 0, height: size, pose, top: monster.top };
  }

  function drawFoes(state: State, between: number, now: number, { sees }: Eye): void {
    looked.clear();
    for (const foe of state.foes) {
      const { size } = ENEMY_LOOKS[foe.kind];
      const road = map.roads[foe.road] as Road;
      const distance = Math.max(0, foe.distance - foe.moved * (1 - between));
      const { x, y: ground, z } = alongRoad(map, road, distance);
      if (!sees(x, z)) continue;
      // It looks a little ahead, so it turns before the corner; and never fully away, so its face shows.
      const next = alongRoad(map, road, Math.min(road.length, distance + UNIT * 0.4));
      const turn = next.x === x && next.z === z ? 0 : Math.atan2(next.x - x, next.z - z) * 0.6;
      const { rise, height, pose, top: high } = stanceOf(foe, distance, now);
      shades.add(x, ground + 0.03, z, SHADE, size * 2.9);
      const y = ground + rise;
      const colour = foe.slow > 0 ? COLD : WHITE;
      looked.set(foe.id, { turn, colour });
      foes[foe.kind].add(x, y, z, colour, size, height, turn, pose);
      if (foe.slow > 0) halos.add(x, y + size, z + size, dim(ICE, 0.03), size * 4);
      if (foe.health >= foe.maxHealth) continue;
      const left = Math.max(0.06, foe.health / foe.maxHealth);
      const wide = 0.5 + size;
      const top = y + size * high + 0.38;
      bars.add(x, top, z, HEALTH_BACK, wide + 0.06, 1.5);
      bars.add(x - (wide * (1 - left)) / 2, top + 0.02, z + 0.02, left > 0.4 ? HEALTH : HEALTH_LOW, wide * left, 1);
    }
  }

  /** By the clock on the wall, as bursts are: a pause or a slower time does not hold a fall. */
  function drawFallen(time: number): void {
    // Drawn without a time (a new size, a pause), one who fell lies as in the last picture.
    if (time !== 0) seenAt = time;
    const now = seenAt;
    fallen = fallen.filter(({ born, monster }) => now - born < monster.fallMs + LIES_MS + SINKS_MS);
    for (const { kind, monster, x, y, z, turn, colour, born } of fallen) {
      const { size } = ENEMY_LOOKS[kind];
      const age = now - born;
      const sunk = MathUtils.clamp((age - monster.fallMs - LIES_MS) / SINKS_MS, 0, 1);
      const pose = momentOf(monster.fall, Math.min(1, age / monster.fallMs));
      if (sunk === 0) shades.add(x, y + 0.03, z, SHADE, size * 2.9);
      foes[kind].add(x, y - sunk * sunk * size * monster.top, z, colour, size, size, turn, pose);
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
          const { id, kind } = event;
          const monster = pieces.monsters[kind];
          const place = at(event.at);
          const was = looked.get(id);
          // One that was not in the picture falls unseen. A plain shape has no fall, so it leaves a burst.
          if (monster && was) fallen = [...fallen, { ...place, ...was, kind, monster, born: now }].slice(-FALLEN);
          else if (!monster) alive.push({ ...place, size: ENEMY_LOOKS[kind].size * 1.7, colour: WHITE, born: now });
        } else if (event.type === 'hit' && event.splash > 0) {
          const { burst } = TOWER_LOOKS[event.kind].shot;
          alive.push({ ...at(event.at), size: (event.splash / UNIT) * SQRT3 * 0.8, colour: burst, born: now });
        }
      }
    },
    clear() {
      alive = [];
      fallen = [];
      looked.clear();
      aims.clear();
    },
    draw(state, between, now, eye = ALL) {
      for (const each of crowds) each.clear();
      drawTowers(state, eye);
      for (const [kind, { near }] of nearShapes) {
        const { geometry } = foes[kind].mesh;
        if (eye.isNear) geometry.setDrawRange(0, near);
        else geometry.setDrawRange(near, Number.POSITIVE_INFINITY);
      }
      drawFoes(state, between, now, eye);
      drawFallen(now);
      drawShots(state, between);
      drawPuffs(now);
      for (const each of crowds) each.commit();
    },
    get busy() {
      return alive.length > 0 || fallen.length > 0;
    },
    dispose() {
      for (const each of [...crowds, ...owned]) each.dispose();
    },
  };
}
