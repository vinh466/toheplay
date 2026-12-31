// Everything that comes, goes or moves: towers, enemies, shots and bursts. All instanced, so the draw calls stay the
// same however full the map is. What each looks like is in looks.ts; nothing here asks for a kind by name.
import {
  BoxGeometry,
  type BufferGeometry,
  Color,
  type Material,
  MathUtils,
  PlaneGeometry,
  RingGeometry,
  type Scene,
  SphereGeometry,
} from 'three';
import { type EnemyKind, isBoss, type TowerKind } from '../../content/units.ts';
import type { Command, Foe, GameEvent, State } from '../../rules/game.ts';
import { type Hex, hexKey, sameHex, UNIT } from '../../rules/hex.ts';
import { MAX_WAVE } from '../../rules/level.ts';
import { cellOn, litBy } from '../../rules/light.ts';
import type { GameMap, Road } from '../../rules/map.ts';
import { TILT } from './camera.ts';
import { ICE } from './colours.ts';
import { type Crowd, createCrowd } from './crowd.ts';
import { frozen } from './enemies/frozen.ts';
import { PLAIN_TOP, plain } from './enemies/plain.ts';
import { type Night, noNight } from './lightmap.ts';
import type { ShotLook } from './look.ts';
import { ENEMY_LOOKS, TOWER_LOOKS } from './looks.ts';
import type { Lamps, Materials } from './materials.ts';
import type { Clip, Monster } from './monsters.ts';
import type { Pieces } from './pieces.ts';
import { alongRoad, SQRT3, surfaceAt, toWorld } from './place.ts';
import { createSparks } from './sparks.ts';
import { createStir } from './stir.ts';
import { arrow, arrowAt, LEADS, RIM, WAY, WAY_EDGE } from './way.ts';

const WHITE = new Color('#ffffff');
const HEALTH = new Color('#5be07a');
const HEALTH_LOW = new Color('#ff6a50');
const SHADE = new Color('#0b1024');
const HEALTH_BACK = new Color('#141a30');
/** Who is smaller than this comes close behind another, so its health is shown small, or it would hide the next one. */
const TINY = 0.3;
/** A slowed enemy: more than white in blue, so it turns cold and keeps something of its own colour. */
const COLD = new Color(0.75, 1.25, 1.9);
/** One who was just struck: brighter than it is. */
const HURT = new Color(1.6, 1.5, 1.4);
const HURT_COLD = new Color(1.2, 1.7, 2.3);
const HURT_MS = 110;
/** What flies up from the ground, off a plate, and when a tower is raised. */
const DUST = new Color('#b9a78c');
const STEEL = new Color('#e8eef7');
const BRASS = new Color('#ffc65c');
const STILL = { back: 0, dip: 0 };
/** How wide the pool of light under a tower is; by night no wider than its own cell, for beyond that it is dark. */
const [POOL, POOL_BY_NIGHT] = [4.4, 2.3];
/** How long the light of a shot is seen where it leaves. */
const FLASH_MS = 120;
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

/** The light of a shot where it leaves its tower. */
interface Flash {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly wide: number;
  readonly colour: Color;
  readonly born: number;
}

/** A ring on the ground, 1 in radius, bright at its edge. */
function wave(): RingGeometry {
  const ring = new RingGeometry(0.72, 1, 28).rotateX(-Math.PI / 2);
  const [place, spot] = [ring.getAttribute('position'), ring.getAttribute('uv')];
  // The light's picture is white in its middle and black at its edge.
  for (let i = 0; i < place.count; i++) spot.setXY(i, Math.hypot(place.getX(i), place.getZ(i)) > 0.9 ? 0.5 : 1, 0.5);
  return ring;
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
  /** Takes note of an order that was taken: what it built grows. */
  answer(order: Command, now: number): void;
  /** For weak devices: fewer pieces fly. */
  setSimple(isSimple: boolean): void;
  /** Forgets what is left of a game. */
  clear(): void;
  draw(state: State, between: number, now: number, eye?: Eye): void;
  /** Something that was shown is not over yet. */
  readonly busy: boolean;
  /** A tower is not as high yet as it will be: any, or this one. */
  readonly isGrowing: boolean;
  isLow(tower: Hex, now: number): boolean;
  dispose(): void;
}

/** `calm`: nobody moves a leg; they only go along their road. Nor does one tell this of anything then (game.ts). */
export function createActors(
  scene: Scene,
  map: GameMap,
  pieces: Pieces,
  materials: Omit<Materials, 'ground' | 'pale'>,
  lamps: Lamps,
  calm = false,
  night: Night = noNight(),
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
      // Shadows are kept from picture to picture (sky.ts), so what turns throws none. That a tower dips is not seen in one.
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
  const bars = crowd(new PlaneGeometry(1, 0.13).rotateX(-TILT), materials.flat, 3 * room.foes);
  // In the Studio a land may have no road yet.
  const longest = Math.max(0, ...map.roads.map(({ cells }) => cells.length));
  const wayEdge = crowd(arrow(RIM), materials.flat, longest);
  const way = crowd(arrow(), materials.flat, longest);
  const shots: Record<ShotLook['shape'], Crowd> = {
    ball: crowd(new SphereGeometry(0.13, 8, 6), materials.flat, room.shots),
    bolt: crowd(new BoxGeometry(0.05, 0.05, 0.55), materials.flat, room.shots),
  };
  // A light that runs over the ground: nobody is hidden by it.
  const puffs = crowd(wave(), materials.glowing, room.puffs);
  const pools = crowd(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), materials.glowing, room.towers + room.puffs);
  const ice = standing(frozen(), materials.stone, room.foes);
  const sparks = createSparks(scene, materials.flat);
  const stir = createStir();
  const lights = 2 * room.towers + room.foes + room.shots;
  const halos = crowd(new PlaneGeometry(1, 1).rotateX(-TILT), materials.glowing, lights);
  for (const { mesh } of [shades, pools, puffs, halos]) mesh.renderOrder = 1;

  const tint = new Color();
  const dim = (colour: Color, power: number) => tint.copy(colour).multiplyScalar(power * lamps.value);
  /** Where a point in the rules' fixed point is, on the ground there. */
  const at = (point: Hex) => {
    const here = { q: point.q / UNIT, r: point.r / UNIT };
    return { ...toWorld(here.q, here.r), y: surfaceAt(map, here) };
  };
  let alive: Puff[] = [];
  let flashes: Flash[] = [];
  /** When each enemy was last struck. */
  const struck = new Map<number, number>();
  let fallen: Fallen[] = [];
  /** The time of the last picture that had one. */
  let seenAt = 0;
  /** Which way each enemy looked in the last picture, and whether it was cold. */
  const looked = new Map<number, { turn: number; colour: Color }>();
  /** Where each tower last aimed, by cell. */
  const aims = new Map<string, number>();

  function drawTowers(state: State, now: number, { liftOf, sees, without }: Eye): void {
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
      const { kick, tall } = stir.stanceOf(tower, now);
      // One that never shoots is never kicked.
      const { back, dip } = 'kick' in look ? look.kick : STILL;
      const high = tall * (1 - dip * kick);
      // Out of sight too: its shadow is kept for when the view gets there.
      crowd.stands.add(x, y, z, WHITE, 1, high);
      if (!sees(x, z)) continue;
      if (form.turns) {
        const aim = aims.get(hexKey(tower)) ?? 0;
        const [atX, atZ] = [x - Math.sin(aim) * back * kick, z - Math.cos(aim) * back * kick];
        crowd.turns?.add(atX, y + form.turns.at * high, atZ, WHITE, 1, tall, aim);
      }
      pools.add(x, y + 0.03, z + 0.15, dim(look.lamp, 0.17), MathUtils.lerp(POOL, POOL_BY_NIGHT, night.dark.value));
      const glow = look.glow ?? 1;
      halos.add(x, y + form.lampAt, z + 0.5, dim(look.lamp, 0.2 * glow), (2.2 + tower.level * 0.3) * glow);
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

  /** Once along the road of a boss that comes in. */
  function drawWay(road: Road, distance: number): void {
    for (let cell = 1; cell * UNIT < road.length; cell++) {
      const size = arrowAt(cell, road.length, distance, calm);
      if (size === 0) continue;
      const at = cell * UNIT;
      const { x, y, z } = alongRoad(map, road, at);
      // From half a cell before it to half a cell after: at a bend it points between the two ways.
      const [before, after] = [alongRoad(map, road, at - UNIT / 2), alongRoad(map, road, at + UNIT / 2)];
      const turn = Math.atan2(after.x - before.x, after.z - before.z);
      wayEdge.add(x, y + 0.08, z, WAY_EDGE, size, size, turn);
      way.add(x, y + 0.1, z, WAY, size, size, turn);
    }
  }

  function drawFoes(state: State, between: number, now: number, { sees }: Eye): void {
    looked.clear();
    const lit = night.dark.value > 0.5 ? litBy(map, state.towers) : undefined;
    for (const foe of state.foes) {
      const { size } = ENEMY_LOOKS[foe.kind];
      const road = map.roads[foe.road] as Road;
      const distance = Math.max(0, foe.distance - foe.moved * (1 - between));
      if (isBoss(foe.kind) && distance < LEADS) drawWay(road, distance);
      const { x, y: ground, z } = alongRoad(map, road, distance);
      if (!sees(x, z)) continue;
      // It looks a little ahead, so it turns before the corner; and never fully away, so its face shows.
      const next = alongRoad(map, road, Math.min(road.length, distance + UNIT * 0.4));
      const turn = next.x === x && next.z === z ? 0 : Math.atan2(next.x - x, next.z - z) * 0.6;
      const { rise, height, pose, top: high } = stanceOf(foe, distance, now);
      shades.add(x, ground + 0.03, z, SHADE, size * 2.9);
      const y = ground + rise;
      const isCold = foe.slow > 0;
      looked.set(foe.id, { turn, colour: isCold ? COLD : WHITE });
      const isHurt = struck.has(foe.id);
      const colour = isHurt ? (isCold ? HURT_COLD : HURT) : isCold ? COLD : WHITE;
      foes[foe.kind].add(x, y, z, colour, size, height, turn, pose);
      if (isCold) {
        ice.add(x, ground, z, WHITE, size, size, turn);
        halos.add(x, y + size, z + size, dim(ICE, 0.03), size * 4);
      }
      // The health of a boss stands on the glass, where all of it is seen from afar.
      if (foe.health >= foe.maxHealth || isBoss(foe.kind)) continue;
      const left = Math.max(0.06, foe.health / foe.maxHealth);
      const [wide, thick] = size < TINY ? [2 * size, 0.7] : [0.5 + size, 1];
      const top = y + size * high + (size < TINY ? 0.2 : 0.38);
      // In the dark it is hollow, and a little higher so that it is seen: whoever has it loses less.
      const isHollow = lit !== undefined && !lit.has(hexKey(cellOn(road, foe.distance)));
      const [middle, long] = [x - (wide * (1 - left)) / 2, wide * left];
      bars.add(x, top, z, HEALTH_BACK, wide + 0.06, (isHollow ? 2.4 : 1.5) * thick);
      bars.add(middle, top + 0.02, z + 0.02, left > 0.4 ? HEALTH : HEALTH_LOW, long, (isHollow ? 1.9 : 1) * thick);
      if (isHollow) bars.add(middle, top + 0.04, z + 0.04, HEALTH_BACK, Math.max(0, long - 0.13), 0.9 * thick);
    }
  }

  /** By the clock on the wall, as bursts are: a pause or a slower time does not hold a fall. */
  function drawFallen(now: number): void {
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
      const size = puff.size * (1 - 0.75 * (1 - age) ** 3);
      tint.copy(puff.colour).multiplyScalar((1 - age) ** 1.5);
      puffs.add(puff.x, puff.y + 0.08, puff.z, tint, size);
      pools.add(puff.x, puff.y + 0.05, puff.z, dim(puff.colour, (1 - age) * 0.4), puff.size * 3);
    }
  }

  function drawFlashes(now: number): void {
    flashes = flashes.filter(({ born }) => now - born < FLASH_MS);
    for (const { x, y, z, wide, colour, born } of flashes) {
      const left = 1 - Math.max(0, now - born) / FLASH_MS;
      halos.add(x, y, z, dim(colour, 0.9 * left), wide);
    }
  }

  return {
    show(events, now) {
      for (const event of events) {
        if (event.type === 'shot') {
          const { from, kind } = event;
          const { lamp, shot } = TOWER_LOOKS[kind];
          stir.fired(from, now);
          const y = surfaceAt(map, from) + shot.from;
          flashes = [...flashes, { ...toWorld(from.q, from.r), y, wide: shot.halo * 1.8, colour: lamp, born: now }];
          flashes = flashes.slice(-room.towers);
        } else if (event.type === 'landed' && event.splash > 0) {
          const { burst, chips } = TOWER_LOOKS[event.kind].shot;
          const [place, wide] = [at(event.at), (event.splash / UNIT) * SQRT3 * 0.8];
          alive.push({ ...place, size: wide, colour: burst, born: now });
          sparks.throw({ ...place, colour: burst, count: chips, wide: wide * 0.8, size: 0.16, at: now });
        } else if (event.type === 'hit') {
          const { shot } = TOWER_LOOKS[event.kind];
          struck.set(event.id, now);
          const place = at(event.at);
          const chest = { ...place, y: place.y + 0.35 };
          if (event.brokeIce) sparks.throw({ ...chest, colour: ICE, count: 7, wide: 0.8, size: 0.17, at: now });
          else if (event.isBlunted) sparks.throw({ ...chest, colour: STEEL, count: 3, wide: 0.5, size: 0.1, at: now });
          else if (shot.shape === 'bolt')
            sparks.throw({ ...chest, colour: shot.burst, count: shot.chips, wide: 0.4, size: 0.1, at: now });
        } else if (event.type === 'leak') {
          alive.push({
            ...at({ q: map.keep.q * UNIT, r: map.keep.r * UNIT }),
            size: 1.6,
            colour: HEALTH_LOW,
            born: now,
          });
        } else if (event.type === 'kill') {
          const { id, kind } = event;
          const monster = pieces.monsters[kind];
          const place = at(event.at);
          const was = looked.get(id);
          // One that was not in the picture falls unseen. A plain shape has no fall, so it leaves a burst.
          if (monster && was) {
            fallen = [...fallen, { ...place, ...was, kind, monster, born: now }].slice(-FALLEN);
            // Dust, when it comes to lie.
            const { size } = ENEMY_LOOKS[kind];
            sparks.throw({
              ...place,
              colour: DUST,
              count: 6,
              rim: size,
              wide: size * 1.5,
              size: 0.14,
              at: now + monster.fallMs * 0.75,
            });
          } else if (!monster) {
            alive.push({ ...place, size: ENEMY_LOOKS[kind].size * 1.7, colour: WHITE, born: now });
          }
        }
      }
    },
    answer(order, now) {
      if (order.type === 'wave' || order.type === 'aim') return;
      const place = { ...toWorld(order.q, order.r), y: surfaceAt(map, order) + 0.1, at: now };
      const isRaised = order.type === 'upgrade' || order.type === 'form';
      if (order.type !== 'sell') stir.grows(order, isRaised ? 'upgrade' : 'build', now);
      if (isRaised)
        sparks.throw({ ...place, y: place.y + 0.8, colour: BRASS, count: 9, rim: 0.4, wide: 0.8, size: 0.13 });
      else sparks.throw({ ...place, colour: DUST, count: 14, rim: 0.7, wide: 0.7, size: 0.2 });
    },
    setSimple: sparks.setFew,
    clear() {
      alive = [];
      fallen = [];
      flashes = [];
      struck.clear();
      sparks.clear();
      stir.clear();
      looked.clear();
      aims.clear();
    },
    draw(state, between, now, eye = ALL) {
      // Drawn without a time (a new size, a pause), all is as in the last picture, but for the rings, which are left out.
      if (now !== 0) seenAt = now;
      stir.rest(seenAt);
      for (const [id, since] of struck) if (seenAt - since >= HURT_MS) struck.delete(id);
      for (const each of crowds) each.clear();
      drawTowers(state, seenAt, eye);
      for (const [kind, { near }] of nearShapes) {
        const { geometry } = foes[kind].mesh;
        if (eye.isNear) geometry.setDrawRange(0, near);
        else geometry.setDrawRange(near, Number.POSITIVE_INFINITY);
      }
      drawFoes(state, between, now, eye);
      drawFallen(seenAt);
      drawShots(state, between);
      drawPuffs(now);
      drawFlashes(seenAt);
      sparks.draw(seenAt, eye.sees);
      for (const each of crowds) each.commit();
    },
    get busy() {
      return alive.length > 0 || fallen.length > 0 || flashes.length > 0 || sparks.busy || stir.busy;
    },
    isLow: (tower, now) => stir.isLow(tower, now || seenAt),
    get isGrowing() {
      return stir.isGrowing;
    },
    dispose() {
      for (const each of [...crowds, ...owned, sparks]) each.dispose();
    },
  };
}
