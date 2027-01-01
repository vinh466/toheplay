// What of the picture can be looked at without a graphics card. The rest: engines.ts.
import {
  BufferGeometry,
  Color,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Scene,
  type Texture,
  Vector3,
  Vector4,
} from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SPEEDS } from '../client/save.ts';
import { createActors, PUFF_MS } from '../client/scene/actors.ts';
import { createBlock } from '../client/scene/block.ts';
import { createCrowd } from '../client/scene/crowd.ts';
import { PLAIN_TOP, plain } from '../client/scene/enemies/plain.ts';
import { type FormsFile, seekForms } from '../client/scene/formed.ts';
import { ENEMY_LOOKS, TOWER_LOOKS } from '../client/scene/looks.ts';
import { createMaterials } from '../client/scene/materials.ts';
import type { Hit } from '../client/scene/numbers.ts';
import { createPalette } from '../client/scene/paints.ts';
import { alongRoad, RISE, surfaceAt, toHex, toWorld } from '../client/scene/place.ts';
import { MOST_SPARKS } from '../client/scene/sparks.ts';
import { LEVELS } from '../content/levels.ts';
import {
  ENEMIES,
  type EnemyKind,
  isShooter,
  type ShooterKind,
  STEPS_PER_SECOND,
  TOWERS,
  type TowerKind,
} from '../content/units.ts';
import { calledBy } from '../rules/deeds.ts';
import { type Foe, type GameEvent, newGame, type State } from '../rules/game.ts';
import { type Hex, hexKey, UNIT } from '../rules/hex.ts';
import { MAX_CELLS } from '../rules/land.ts';
import { MAX_WAVE } from '../rules/level.ts';
import type { Cell, GameMap } from '../rules/map.ts';
import { spots } from './bot.ts';
import { landOf, monsters, pieces, sceneOn } from './drawing.ts';

const LEVEL = LEVELS[0] as (typeof LEVELS)[number];
const KINDS = Object.keys(TOWERS) as TowerKind[];

type One = MeshBasicMaterial;
type Five = [One, One, One, One, One];

/** `plain`: the enemies' models did not come. */
function actorsOn(map: GameMap, { plain = false, calm = false } = {}) {
  const scene = new Scene();
  const [stone, smooth, flat, glowing, shade] = Array.from({ length: 5 }, () => new MeshBasicMaterial()) as Five;
  /** Whose material it is, by its table of moves. */
  const walks = new Map<Material, Texture>();
  const walking = (moves: Texture) => {
    const material = new MeshBasicMaterial();
    walks.set(material, moves);
    return material;
  };
  const materials = { stone, smooth, flat, glowing, shade, walking, showNight: () => {} };
  const own = plain ? { ...pieces, monsters: {} } : pieces;
  const actors = createActors(scene, map, own, materials, { value: 1 }, calm);
  const crowds = () => scene.children.filter((each) => each instanceof InstancedMesh);
  const standing = () => crowds().filter((each) => each.material === stone || each.material === smooth);
  const walkers = () => crowds().filter((each) => walks.has(each.material as Material));
  return { scene, actors, crowds, standing, walkers, walks, materials: [stone, smooth, flat, glowing, shade] as const };
}

describe('the looks', () => {
  it('are one for each enemy, but that who is called looks like who calls', () => {
    const kinds = Object.keys(ENEMIES) as EnemyKind[];
    const fileOf = (kind: EnemyKind) => ENEMY_LOOKS[kind].file.href;
    const alike = kinds.flatMap((one, i) =>
      kinds.slice(i + 1).flatMap((other) => (fileOf(one) === fileOf(other) ? [[one, other] as const] : [])),
    );
    expect(alike.length).toBeGreaterThan(0);
    for (const [one, other] of alike)
      expect([calledBy(one)?.kind, calledBy(other)?.kind], `${one}, ${other}`).toContain(calledBy(one) ? other : one);
  });

  it('are one for each level of a tower', () => {
    for (const kind of KINDS) expect(TOWER_LOOKS[kind].forms, kind).toHaveLength(TOWERS[kind].length);
  });

  it('are as wide and as high as they say, so a finger finds them', () => {
    for (const kind of KINDS) {
      for (const [level, { stands, turns, top }] of TOWER_LOOKS[kind].forms.entries()) {
        const highest = [{ model: stands, at: 0 }, ...(turns ? [turns] : [])].map(({ model, at }) => {
          const geometry = model(pieces);
          geometry.computeBoundingBox();
          return at + (geometry.boundingBox?.max.y ?? 0);
        });
        // The flag may stand out.
        expect(Math.max(...highest), `${kind} ${level}`).toBeGreaterThan(top - 0.35);
        expect(Math.max(...highest), `${kind} ${level}`).toBeLessThan(top + 0.55);
      }
    }
    const geometry = plain('walker');
    geometry.computeBoundingBox();
    expect(geometry.boundingBox?.max.x).toBeCloseTo(1, 0);
    expect(geometry.boundingBox?.min.y).toBeCloseTo(0, 0);
    expect(geometry.boundingBox?.max.y).toBeCloseTo(PLAIN_TOP, 1);
  });
});

describe('the room in the picture', () => {
  /** The largest land a level may have, all grass but the road of the first level. */
  const cells: Cell[] = Array.from({ length: MAX_CELLS }, (_, i) => ({
    q: i % 35,
    r: Math.floor(i / 35),
    ground: 'grass',
    height: 0,
    river: 0,
    bridge: false,
  }));
  const large: GameMap = { ...LEVEL.map, cells };

  it('is enough for a tower on every free cell, each kind and level', () => {
    for (const map of [LEVEL.map, large]) {
      const { actors, standing } = actorsOn(map);
      for (const kind of KINDS) {
        for (const level of TOWERS[kind].keys()) {
          const state = newGame(LEVEL);
          state.towers = spots(map).map(({ q, r }) => ({ q, r, kind, level, player: 0, spent: 0, cooldown: 0 }));
          actors.draw(state, 1, 0);
          const drawn = standing()
            .map((each) => each.count)
            .filter((count) => count > 0);
          const parts = TOWER_LOOKS[kind].forms[level]?.turns ? 2 : 1;
          expect(drawn, `${kind} ${level}`).toEqual(Array(parts).fill(state.towers.length));
        }
      }
    }
  });

  it('is enough for the largest wave, every enemy hurt and slowed, and every tower shooting', () => {
    const { actors, crowds } = actorsOn(LEVEL.map, { plain: true });
    const state: State = newGame(LEVEL);
    const at = { q: 0, r: 0 };
    const towers = spots(LEVEL.map);
    state.towers = towers.map(({ q, r }) => ({ q, r, kind: 'cannon', level: 2, player: 0, spent: 0, cooldown: 0 }));
    const shot = { kind: 'cannon', level: 2, player: 0, target: 1, at, fired: 0, lands: 8 } as const;
    state.shots = towers.map(({ q, r }) => ({ ...shot, from: { q, r } }));
    const foe = { kind: 'brute', road: 0, maxHealth: 9, health: 5, distance: 900, moved: 9, slow: 5 } as const;
    state.foes = Array.from({ length: MAX_WAVE }, (_, id) => ({ ...foe, id }));
    const kills = state.foes.map(({ id }) => ({ type: 'kill', id, kind: 'brute', at }) as const);
    const landed = towers.map(() => ({ type: 'landed', kind: 'cannon', at, splash: 900 }) as const);
    const shots = towers.map((from) => ({ type: 'shot', kind: 'cannon', from }) as const);
    actors.show([...kills, ...landed, ...shots], 1000);
    actors.draw(state, 0.5, 1010);
    expect(actors.busy).toBe(true);
    const [n, wave, bursts] = [towers.length, MAX_WAVE, towers.length + MAX_WAVE];
    // Bases, guns and their balls; light on the ground; enemies, their shadows and their ice; two bars each; bursts; what
    // flies; lamps, the cold about enemies, light about balls and where they left.
    const expected = [n, n, n, n + bursts, wave, wave, wave, 2 * wave, bursts, MOST_SPARKS, 3 * n + wave];
    const drawn = crowds().flatMap((each) => (each.count > 0 ? [each.count] : []));
    expect(drawn.sort((a, b) => a - b)).toEqual(expected.sort((a, b) => a - b));
  });

  it('counts on a tower that rests longer than its shot flies and than its burst is seen, at any speed', () => {
    const seen = (PUFF_MS / 1000) * STEPS_PER_SECOND * Math.max(...SPEEDS);
    for (const kind of KINDS) {
      for (const { wait, flight, splash } of TOWERS[kind].filter(isShooter)) {
        expect(flight, kind).toBeLessThanOrEqual(wait);
        if (splash > 0) expect(wait + 1, kind).toBeGreaterThan(seen);
      }
    }
  });
});

describe('poison in the picture', () => {
  const at = { q: 3 * UNIT, r: 3 * UNIT };
  const own = { road: 0, maxHealth: 90, health: 90, moved: 0, slow: 0 } as const;
  const poison = { kind: 'poison', level: 0, player: 0, from: { q: 0, r: 0 }, fired: 0, until: 999 } as const;
  const blow: Hit = {
    ...{ type: 'hit', kind: 'poison' },
    ...{ from: { q: 0, r: 0 }, player: 0, id: 1, enemy: 'brute', at, took: 9, added: 0 },
    ...{ brokeIce: false, isBlunted: false, isDark: false, isFall: false },
  };
  const light = (colour: Color) => 0.2126 * colour.r + 0.7152 * colour.g + 0.0722 * colour.b;
  /** What one on the road and the ground about it look like, 10 ms after something came about. */
  const seen = (events: readonly GameEvent[], foe: Partial<Foe> = {}) => {
    const { actors, crowds, walkers, materials } = actorsOn(LEVEL.map);
    const state: State = newGame(LEVEL);
    state.foes = [{ ...own, id: 1, kind: 'brute', distance: 3 * UNIT, ...foe }];
    actors.draw(state, 1, 1000);
    actors.show(events, 1010);
    actors.draw(state, 1, 1020);
    const colourOf = (mesh: InstancedMesh | undefined) => {
      const colour = new Color();
      mesh?.getColorAt(0, colour);
      return colour;
    };
    const glowing = crowds().filter(({ material }) => material === materials[3]);
    const [ring] = glowing.filter(({ count, geometry }) => count > 0 && geometry.type === 'RingGeometry');
    const sparks = crowds().find(({ instanceMatrix }) => instanceMatrix.count === MOST_SPARKS);
    return {
      colour: colourOf(walkers().find(({ count }) => count > 0)),
      ring: ring && light(colourOf(ring)),
      chips: sparks?.count ?? 0,
    };
  };

  it('makes each who has it paler in every colour, so that it is seen in grey, and frost is seen over it', () => {
    for (const kind of Object.keys(ENEMIES) as EnemyKind[]) {
      const [plain, sick] = [seen([], { kind }).colour, seen([], { kind, poison }).colour];
      expect(Math.min(sick.r, sick.g, sick.b), kind).toBeGreaterThan(1);
      expect(light(sick), kind).toBeGreaterThan(1.4 * light(plain));
      expect(seen([], { kind, poison, slow: 9 }).colour, kind).toEqual(seen([], { kind, slow: 9 }).colour);
    }
  });

  it('works without a flash or a chip of ice, for it does so each second in each of a crowd', () => {
    const still = seen([], { poison });
    expect(seen([{ ...blow, kind: 'poison', isPoison: true, added: 4, brokeIce: true }], { poison })).toEqual(still);
    const struck = seen([{ ...blow, kind: 'cannon', added: 4, brokeIce: true }], { poison });
    expect(struck.colour).not.toEqual(still.colour);
    expect(struck.chips).toBeGreaterThan(still.chips);
  });

  it('has a ring where a dart lands, a quiet one, and none where an arrow does', () => {
    const landed = (kind: ShooterKind, splash = 0) => seen([{ type: 'landed', kind, at, splash }]).ring;
    expect(landed('arrow')).toBeUndefined();
    const [dart, burst] = [landed('poison') ?? 0, landed('cannon', UNIT) ?? 0];
    expect(dart).toBeGreaterThan(0);
    expect(dart).toBeLessThan(0.75 * burst);
  });

  it('has room for the bubbles of a whole wave beside a shot from every tower', async () => {
    const { actors, crowds } = actorsOn(LEVEL.map);
    actors.learn((await seekForms()) as FormsFile);
    const state: State = { ...newGame(LEVEL), step: 10 };
    state.foes = Array.from({ length: MAX_WAVE }, (_, id) => ({ ...own, id, kind: 'shell', distance: 900, poison }));
    const shot = { kind: 'poison', level: 2, player: 0, target: 1, at, fired: 8, lands: 14 } as const;
    const balls = () =>
      Math.max(...crowds().map(({ geometry, count }) => (geometry.type === 'SphereGeometry' ? count : 0)));
    actors.draw(state, 1, 1000);
    const bubbles = balls();
    expect(bubbles).toBe(4 * MAX_WAVE);
    state.shots = spots(LEVEL.map).flatMap(({ q, r }) => Array(2).fill({ ...shot, from: { q, r } }));
    actors.draw(state, 1, 1050);
    expect(balls()).toBe(bubbles + state.shots.length);
  });

  it('is no lamp: what falls around its tower is half as strong', () => {
    const most = ({ r, g, b }: Color) => Math.max(r, g, b);
    for (const kind of ['lamp', 'arrow', 'cannon'] as const)
      expect(most(TOWER_LOOKS.poison.lamp), kind).toBeLessThanOrEqual(0.5 * most(TOWER_LOOKS[kind].lamp));
  });
});

describe('on uneven land', () => {
  const map = landOf('ngoi-sao');
  /** Of every instance: where it is, by its material. */
  const drawn = (actors: ReturnType<typeof actorsOn>) => {
    const spots = new Map<unknown, Vector3[]>();
    for (const { mesh, count } of actors.crowds().map((mesh) => ({ mesh, count: mesh.count }))) {
      for (let i = 0; i < count; i++) {
        const { array } = mesh.instanceMatrix;
        const at = new Vector3(array[i * 16 + 12], array[i * 16 + 13], array[i * 16 + 14]);
        spots.set(mesh.material, [...(spots.get(mesh.material) ?? []), at]);
      }
    }
    return spots;
  };
  const inUnits = ({ q, r }: Hex) => ({ q: q * UNIT, r: r * UNIT });
  /** A place on the upper half of the steepest slope, and how far along its road that is. */
  const slope = () => {
    for (const [road, { cells }] of map.roads.entries()) {
      for (const [i, cell] of cells.entries()) {
        const [before, after] = [cells[i - 1], cells[i + 1]];
        if (!before || !after) continue;
        const it = map.byKey.get(hexKey(cell))?.slope;
        if (it?.rise !== 2) continue;
        const part = surfaceAt(map, after) > surfaceAt(map, before) ? 0.4 : -0.4;
        const [to, by] = [part > 0 ? after : before, Math.abs(part)];
        const at = { q: cell.q + (to.q - cell.q) * by, r: cell.r + (to.r - cell.r) * by };
        return { road, cell, at, distance: (i + part) * UNIT };
      }
    }
    throw new Error('no steep slope');
  };

  it('stands, walks, flies and bursts on the ground that is there', () => {
    const { road, cell, at, distance } = slope();
    const ground = surfaceAt(map, at);
    expect(ground, 'the two differ, or this shows nothing').toBeGreaterThan(surfaceAt(map, cell) + 0.1);
    const hill = map.cells.find((each) => each.ground === 'grass' && each.height > 0);
    if (!hill) throw new Error('no hill');
    const [top, foot] = [surfaceAt(map, hill), toWorld(hill.q, hill.r)];
    expect(top).toBeCloseTo(hill.height * RISE, 5);

    const all = actorsOn(map, { plain: true });
    const [stone, smooth, flat, glowing, shade] = all.materials;
    const state = newGame(LEVEL);
    state.towers = [{ q: hill.q, r: hill.r, kind: 'arrow', level: 0, player: 0, spent: 0, cooldown: 0 }];
    state.foes = [{ id: 0, kind: 'brute', road, maxHealth: 9, health: 9, distance, moved: 0, slow: 0 }];
    all.actors.draw(state, 1, 0);
    const walking = actorsOn(map);
    walking.actors.draw(state, 1, 0);
    const [walker] = walking.walkers().filter(({ count }) => count > 0);
    const matrix = new Matrix4();
    walker?.getMatrixAt(0, matrix);
    expect(new Vector3().setFromMatrixPosition(matrix).y, 'a monster').toBeCloseTo(ground, 4);
    let spots = drawn(all);
    for (const { x, y, z } of spots.get(stone) ?? []) {
      expect(y, 'tower').toBeGreaterThanOrEqual(top - 1e-4);
      expect([x, z]).toEqual([expect.closeTo(foot.x, 4), expect.closeTo(foot.z, 4)]);
    }
    expect(Math.min(...(spots.get(stone) ?? []).map(({ y }) => y)), 'tower').toBeCloseTo(top, 4);
    expect(spots.get(smooth)?.[0]?.y, 'enemy').toBeCloseTo(ground, 1);
    expect(spots.get(shade)?.[0]?.y, 'its shadow').toBeCloseTo(ground + 0.03, 4);

    const shot = {
      kind: 'arrow',
      level: 0,
      player: 0,
      target: 0,
      at: inUnits(at),
      from: hill,
      fired: 0,
      lands: 8,
    } as const;
    state.foes = [];
    state.towers = [];
    state.shots = [shot];
    for (const [step, y] of [
      [1, top + TOWER_LOOKS.arrow.shot.from],
      [9, ground + 0.35],
    ] as const) {
      state.step = step;
      all.actors.draw(state, 0, 0);
      spots = drawn(all);
      expect(spots.get(flat)?.[0]?.y, `shot at step ${step}`).toBeCloseTo(y, 4);
    }

    state.shots = [];
    all.actors.show([{ type: 'kill', id: 1, kind: 'brute', at: inUnits(at) }], 1000);
    all.actors.draw(state, 0, 1010);
    const lights = drawn(all).get(glowing) ?? [];
    expect(Math.max(...lights.map(({ y }) => y)), 'burst').toBeCloseTo(ground + 0.08, 4);
  });
});

describe('who walks', () => {
  const FOES = Object.keys(ENEMIES) as EnemyKind[];
  const foeOf = (kind: EnemyKind, distance: number, more: Partial<Foe> = {}): Foe => {
    return { id: 1, kind, road: 0, maxHealth: 9, health: 9, distance, moved: 0, slow: 0, ...more };
  };
  /** The picture of these enemies at `now`: each kind's crowd that has someone in it, and the moment of its first. */
  function drawn(on: ReturnType<typeof actorsOn>, foes: Foe[], now = 1000) {
    const state = { ...newGame(LEVEL), foes };
    on.actors.draw(state, 1, now);
    return on.walkers().flatMap((mesh) => {
      if (mesh.count === 0) return [];
      const matrix = new Matrix4();
      mesh.getMatrixAt(0, matrix);
      const place = new Vector3().setFromMatrixPosition(matrix);
      return [{ mesh, count: mesh.count, pose: mesh.geometry.getAttribute('pose').getX(0), place }];
    });
  }
  const at = { q: 2 * UNIT, r: 2 * UNIT };

  it('is one draw for each kind, however many', () => {
    const on = actorsOn(LEVEL.map);
    const foes = FOES.flatMap((kind, k) =>
      Array.from({ length: 20 }, (_, i) => foeOf(kind, i * 90, { id: k * 20 + i })),
    );
    expect(drawn(on, foes).map(({ count }) => count)).toEqual(FOES.map(() => 20));
  });

  it('moves its feet as far as it came, whatever the time, and is where it was after a whole round', () => {
    for (const kind of FOES) {
      const on = actorsOn(LEVEL.map);
      const { walk, stride } = monsters[kind];
      const poseAt = (distance: number, now: number) => drawn(on, [foeOf(kind, distance)], now)[0]?.pose as number;
      expect(poseAt(500, 1000), kind).toBe(poseAt(500, 9000));
      expect(poseAt(520, 1000), kind).not.toBe(poseAt(500, 1000));
      const round = Math.round((stride * ENEMY_LOOKS[kind].size * UNIT) / Math.sqrt(3));
      expect(Math.abs(poseAt(500 + round, 0) - poseAt(500, 0)), kind).toBeLessThan(0.1);
      for (let distance = 0; distance < 3000; distance += 37) {
        const pose = poseAt(distance, 0);
        expect(pose >= walk.from && pose < walk.from + walk.count, `${kind} at ${distance}`).toBe(true);
      }
    }
  });

  it('is shown by the near shape or the far one, never by both', () => {
    const on = actorsOn(LEVEL.map);
    const state = { ...newGame(LEVEL), foes: [foeOf('brute', 500)] };
    for (const isNear of [true, false]) {
      on.actors.draw(state, 1, 1000, { liftOf: () => 0, sees: () => true, isNear });
      const { geometry } = on.walkers().find(({ count }) => count > 0) as InstancedMesh;
      const { start, count } = geometry.drawRange;
      const all = geometry.getIndex()?.count ?? 0;
      expect(start).toBe(isNear ? 0 : monsters.brute.near);
      expect(Math.min(count, all - start)).toBe(isNear ? monsters.brute.near : all - monsters.brute.near);
    }
  });

  it('falls where it was, the way it looked, lies there, sinks and is gone', () => {
    for (const kind of FOES) {
      const on = actorsOn(LEVEL.map);
      const { fall, fallMs } = monsters[kind];
      drawn(on, [foeOf(kind, 700, { slow: 5 })]);
      on.actors.show([{ type: 'kill', id: 1, kind, at }], 1000);
      expect(on.actors.busy).toBe(true);
      const [first] = drawn(on, [], 1000);
      expect(first?.pose, kind).toBeCloseTo(fall.from, 5);
      expect(first?.place.x).toBeCloseTo(toWorld(2, 2).x, 4);
      const [last] = drawn(on, [], 1000 + fallMs + 10);
      expect(last?.pose, kind).toBeCloseTo(fall.from + fall.count, 2);
      expect(last?.place.y).toBeCloseTo(first?.place.y ?? 0, 5);
      const [sinking] = drawn(on, [], 1000 + fallMs + 480);
      expect(sinking?.place.y, kind).toBeLessThan((first?.place.y ?? 0) - 0.05);
      expect(drawn(on, [], 1000 + fallMs + 1000)).toEqual([]);
      expect(on.actors.busy, 'nothing more is drawn for it').toBe(false);
    }
  });

  it('falls unseen where the player was not looking', () => {
    const on = actorsOn(LEVEL.map);
    on.actors.draw({ ...newGame(LEVEL), foes: [foeOf('brute', 700)] }, 1, 1000, {
      liftOf: () => 0,
      sees: () => false,
      isNear: true,
    });
    on.actors.show([{ type: 'kill', id: 1, kind: 'brute', at }], 1000);
    expect(on.actors.busy).toBe(false);
  });

  it('lies as it lay in a picture without a time, and not at all once another game begins', () => {
    const on = actorsOn(LEVEL.map);
    drawn(on, [foeOf('brute', 700)]);
    on.actors.show([{ type: 'kill', id: 1, kind: 'brute', at }], 1000);
    const [before] = drawn(on, [], 1300);
    expect(before?.pose).toBeGreaterThan(monsters.brute.fall.from);
    expect(drawn(on, [], 0)[0]?.pose).toBe(before?.pose);
    on.actors.clear();
    expect(on.actors.busy).toBe(false);
    expect(drawn(on, [], 1310)).toEqual([]);
  });

  it('has room for a whole wave that fell at once beside another that walks', () => {
    const on = actorsOn(LEVEL.map);
    const wave = Array.from({ length: MAX_WAVE }, (_, id) => foeOf('walker', id, { id }));
    drawn(on, wave);
    on.actors.show(
      wave.map(({ id }) => ({ type: 'kill', id, kind: 'walker', at }) as const),
      1000,
    );
    const [crowd] = drawn(on, wave, 1100);
    expect(crowd?.count).toBeGreaterThan(MAX_WAVE);
    expect(crowd?.count).toBe(crowd?.mesh.instanceMatrix.count);
  });

  it('only goes along the road where the player wants no motion', () => {
    const on = actorsOn(LEVEL.map, { calm: true });
    const poses = [500, 530, 700].map((distance) => drawn(on, [foeOf('runner', distance)], 0)[0]);
    expect(new Set(poses.map((each) => each?.pose))).toEqual(new Set([0]));
    expect(poses[0]?.place).not.toEqual(poses[2]?.place);
  });

  it('gives back its table and its material with the level', () => {
    const on = actorsOn(LEVEL.map);
    let gone = 0;
    for (const [material, moves] of on.walks)
      for (const each of [material, moves]) each.addEventListener('dispose', () => gone++);
    on.actors.dispose();
    expect(gone).toBe(2 * FOES.length);
  });
});

describe('the chosen block', () => {
  const map = landOf('doi-bac-thang');
  const hill = map.cells.find((each) => each.ground === 'grass' && each.height > 0) as Cell;
  const other = spots(map).find((each) => hexKey(each) !== hexKey(hill)) as Cell;

  function blockOn() {
    const scene = new Scene();
    const material = new MeshBasicMaterial();
    const ground = {
      material,
      reach: new Vector3(),
      wider: { value: 0 },
      lights: new Vector4(0, 0, 0, 0),
      lift: new Vector4(0, 0, 0, 0),
      ink: new Color(),
    };
    const built: string[] = [];
    let changed = 0;
    const build = (hex: Hex) => {
      built.push(hexKey(hex));
      return new BufferGeometry();
    };
    const block = createBlock(scene, map, ground, build, () => {
      changed += 1;
    });
    const raised = () => scene.children.find((each) => each instanceof Mesh && each.material === material);
    const rim = () => scene.children.find((each) => each instanceof Mesh && each.material !== material) as Mesh;
    return { block, ground, built, raised, rim, changes: () => changed };
  }

  it('comes out of the land in a moment, with a rim, and goes back', () => {
    const { block, ground, raised, rim, changes } = blockOn();
    expect(rim().visible).toBe(false);
    block.show(hill, 'can', 54, 1000);
    expect([block.rising, block.liftOf(hill), changes()]).toEqual([true, expect.closeTo(0, 5), 1]);
    block.show(hill, 'can', 54, 1100);
    expect(block.liftOf(hill)).toBeGreaterThan(0.2);
    block.show(hill, 'can', 54, 1300);
    const lift = block.liftOf(hill);
    expect(lift).toBeGreaterThan(0.4);
    expect([block.rising, block.liftOf(other), changes()], 'its shadow is drawn where it stays').toEqual([false, 0, 2]);
    const { x, z } = toWorld(hill.q, hill.r);
    const top = surfaceAt(map, hill);
    expect(raised()?.position.y).toBeCloseTo(lift, 5);
    expect(ground.lift.toArray()).toEqual([x, top + lift, z, 1].map((value) => expect.closeTo(value, 5)));
    expect(rim().visible).toBe(true);
    expect(rim().position.x).toBeCloseTo(x, 5);
    expect(rim().position.y + rim().scale.y / 2 - top - lift, 'to its upper edge').toBeCloseTo(0.05, 5);
    // From afar it is as thick on the screen as near by.
    const near = rim().scale.x;
    block.show(hill, 'can', 27, 1400);
    expect((rim().scale.x - 1.03) / (near - 1.03)).toBeCloseTo(2, 3);

    block.show(undefined, 'can', 54, 1500);
    expect([raised(), rim().visible, ground.lift.w, block.liftOf(hill), changes()]).toEqual([
      undefined,
      false,
      0,
      0,
      3,
    ]);
  });

  it('is there at once without motion, and is made once for each choice', () => {
    const { block, built } = blockOn();
    block.show(hill, 'can', 54, 0);
    expect(block.liftOf(hill)).toBeGreaterThan(0.4);
    expect(block.rising).toBe(false);
    block.show(hill, 'dear', 54, 0);
    block.show(other, 'can', 54, 0);
    expect(built).toEqual([hexKey(hill), hexKey(other)]);
    expect([block.liftOf(hill), block.liftOf(other) > 0.4]).toEqual([0, true]);
  });

  it('says by its colour what one can do', () => {
    const { block, ground, rim } = blockOn();
    const inks = (['can', 'dear', 'mine'] as const).map((as) => {
      block.show(hill, as, 54, 0);
      expect((rim().material as MeshBasicMaterial).color.getHexString()).toBe(ground.ink.getHexString());
      return ground.ink.getHexString();
    });
    expect(inks).toEqual(['ffd35c', '8fa3cf', 'ffffff']);
  });

  it('carries its tower, and the finger finds both where they are', () => {
    const { scene, last } = sceneOn(map);
    scene.resize(600, 800);
    const state = newGame(LEVEL);
    state.towers = [{ q: hill.q, r: hill.r, kind: 'arrow', level: 0, player: 0, spent: 0, cooldown: 0 }];
    const lowest = () => {
      const towers = last.scene.children.filter(
        (each) => each instanceof InstancedMesh && each.castShadow,
      ) as InstancedMesh[];
      return Math.min(...towers.flatMap((each) => (each.count > 0 ? [each.instanceMatrix.array[13] as number] : [])));
    };
    scene.draw(state, 1, 0, undefined);
    const before = lowest();
    expect(before).toBeCloseTo(surfaceAt(map, hill), 4);
    scene.draw(state, 1, 0, { hex: hill, range: UNIT, as: 'mine' });
    expect(lowest() - before).toBeGreaterThan(0.4);
    const { x, z } = toWorld(hill.q, hill.r);
    const roof = scene.onScreen(x, z, lowest() + (TOWER_LOOKS.arrow.forms[0]?.top ?? 0) - 0.1);
    expect(scene.pick(roof.x, roof.y, state.towers), 'the roof of the raised tower').toBe(hill);
    // The upper edge of the raised block, which is over the next cell of the land.
    scene.draw({ ...state, towers: [] }, 1, 0, { hex: hill, range: UNIT, as: 'can' });
    const edge = scene.onScreen(x, z - 0.9, surfaceAt(map, hill) + 0.44);
    expect(scene.pick(edge.x, edge.y, [])).toBe(hill);
  });

  it('is nowhere while nothing is chosen', () => {
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
    const { ground, dispose } = createMaterials(createPalette(), { value: 1 });
    expect([ground.lift.w, ground.reach.z]).toEqual([0, 0]);
    dispose();
  });
});

describe('what is out of sight', () => {
  it('costs nothing but its shadow, and is there when one looks', () => {
    const map = landOf('thung-lung');
    const { scene, last } = sceneOn(map);
    scene.resize(360, 640);
    const state = newGame(LEVEL);
    const [first] = map.roads;
    if (!first) throw new Error('no road');
    const foe = { kind: 'brute', road: 0, maxHealth: 9, health: 9, moved: 0, slow: 0 } as const;
    state.foes = [0, first.length].map((distance, id) => ({ ...foe, id, distance }));
    // One tower by each end of the road, with one enemy.
    const by = ({ q, r }: Hex) =>
      spots(map).toSorted((a, b) => Math.hypot(a.q - q, a.r - r) - Math.hypot(b.q - q, b.r - r))[0] as Cell;
    const [near, far] = [by(map.keep), by(first.cells[0] as Hex)];
    const tower = { kind: 'cannon', level: 0, player: 0, spent: 0, cooldown: 0 } as const;
    state.towers = [near, far].map(({ q, r }) => ({ ...tower, q, r }));
    const counts = () => {
      const crowds = last.scene.children.filter((each) => each instanceof InstancedMesh) as InstancedMesh[];
      const shown = crowds.filter((each) => each.count > 0 && each.receiveShadow);
      return shown.map(({ castShadow, count }) => (castShadow ? `foot ${count}` : `${count}`)).sort();
    };
    scene.draw(state, 1, 0, undefined);
    expect(counts(), 'the whole land').toEqual(['2', '2', 'foot 2']);
    for (const hex of [near, far]) {
      scene.view.set({ ...toWorld(hex.q, hex.r), cell: 54 });
      scene.draw(state, 1, 0, undefined);
      expect(counts(), hexKey(hex)).toEqual(['1', '1', 'foot 2']);
    }
    // To the last dot at the edges: whatever has a place on the screen is drawn.
    const { view } = scene;
    for (const cell of [40, 54, 130]) {
      for (let distance = 0; distance < first.length; distance += UNIT / 2) {
        state.foes = [{ ...foe, id: 0, distance }];
        state.towers = [];
        const at = alongRoad(map, first, distance);
        view.set({ ...toWorld(map.keep.q, map.keep.r - 6), cell });
        scene.draw(state, 1, 0, undefined);
        const spot = scene.onScreen(at.x, at.z, at.y + 0.5);
        const isOn = spot.x > -cell / 2 && spot.x < 360 + cell / 2 && spot.y > -cell / 2 && spot.y < 640 + cell / 2;
        if (isOn) expect(counts(), `${distance} at ${cell}`).toEqual(['1']);
      }
    }
  });
});

describe('a crowd', () => {
  it('sends what is in the picture to the graphics card, and no more', () => {
    const crowd = createCrowd(new Scene(), new BufferGeometry(), new MeshBasicMaterial(), 9);
    const { instanceMatrix, instanceColor } = crowd.mesh;
    let sent = 0;
    for (const count of [5, 2, 9]) {
      crowd.clear();
      for (let i = 0; i < count; i++) crowd.add(i, 0, 0, new Color('#ffffff'));
      crowd.commit();
      sent += 1;
      for (const values of [instanceMatrix, instanceColor]) {
        expect(values?.version, `${count}`).toBe(sent);
        expect(values?.updateRanges).toEqual([{ start: 0, count: count * (values?.itemSize ?? 0) }]);
      }
    }
  });
});

afterEach(() => void vi.unstubAllGlobals());

describe('the simple picture', () => {
  it('has no shadows, fewer dots and the far shapes, and the fine one has them again', () => {
    const { scene, seen } = sceneOn(LEVEL.map);
    for (const [quality, dots, shadows] of [
      ['fine', 2, 1],
      ['simple', 1.5, 0],
      ['fine', 2, 1],
    ] as const) {
      scene.setQuality(quality);
      scene.resize(300, 400);
      scene.draw(newGame(LEVEL), 1, 0, undefined);
      expect(seen, quality).toMatchObject({ dots, shadows });
      expect(seen.near > 0, quality).toBe(quality === 'fine');
      expect(seen.far > 0, quality).toBe(quality === 'simple');
    }
  });
});

describe('the far shapes', () => {
  it('are for a view in which cells are small, however the map fits the screen', () => {
    const { scene, seen } = sceneOn(LEVEL.map);
    // The map is higher than wide: on the low, wide screen it fits by its height.
    for (const [width, height, near] of [
      [360, 640, true],
      [150, 640, false],
      [1600, 900, true],
      [1600, 220, false],
    ] as const) {
      scene.resize(width, height);
      scene.draw(newGame(LEVEL), 1, 0, undefined);
      expect([seen.near > 0, seen.far > 0], `${width} × ${height}`).toEqual([near, !near]);
    }
  });

  it('come and go with how near one is, and not at every little move of two fingers', () => {
    const { scene, seen } = sceneOn(landOf('thung-lung'));
    scene.resize(360, 640);
    for (const [cell, near] of [
      [54, true],
      [31, true],
      [29, false],
      [32, false],
      [34, true],
    ] as const) {
      scene.view.set({ cell });
      scene.draw(newGame(LEVEL), 1, 0, undefined);
      expect([seen.near > 0, seen.far > 0], `${cell} px`).toEqual([near, !near]);
    }
  });
});

describe('the shadows', () => {
  it('are drawn again only when what stands has changed', () => {
    const { scene, seen } = sceneOn(LEVEL.map);
    scene.resize(300, 400);
    const state = newGame(LEVEL);
    const casts = () => {
      scene.draw(state, 1, 50, undefined);
      return seen.cast;
    };
    expect([casts(), casts()]).toEqual([true, false]);
    const [spot] = spots(LEVEL.map);
    if (!spot) throw new Error('no spot');
    state.towers = [{ q: spot.q, r: spot.r, kind: 'arrow', level: 0, player: 0, spent: 0, cooldown: 0 }];
    expect([casts(), casts()], 'built').toEqual([true, false]);
    state.towers = state.towers.map((tower) => ({ ...tower, level: 1 }));
    expect([casts(), casts()], 'upgraded').toEqual([true, false]);
    state.towers = [];
    expect([casts(), casts()], 'sold').toEqual([true, false]);
    scene.resize(400, 300);
    expect([casts(), casts()], 'turned').toEqual([true, false]);
  });

  it('are fine and wherever one looks, and are not drawn again for a little way', () => {
    const map = landOf('thung-lung');
    const { scene, seen, last } = sceneOn(map);
    const [width, height] = [360, 640];
    scene.resize(width, height);
    const state = newGame(LEVEL);
    const { view } = scene;
    let casts = 0;
    let pictures = 0;
    for (const cell of [54, 130, 30, 1, 80]) {
      for (const { q, r } of map.roads[0]?.cells ?? []) {
        view.set({ ...toWorld(q, r), cell });
        scene.draw(state, 1, 50, undefined);
        pictures += 1;
        if (seen.cast) casts += 1;
        const { camera } = last.sun.shadow;
        // As the renderer does before it draws them.
        camera.position.copy(last.sun.position);
        camera.lookAt(last.sun.target.position);
        camera.updateMatrixWorld();
        // How far from the middle of the shadows' square, 1 at its edge.
        for (const [across, down] of [
          [0, 0],
          [-1, -1],
          [1, -1],
          [-1, 1],
          [1, 1],
        ] as const) {
          const { x, z } = view.view;
          const at = new Vector3(x + across * view.seen.across, 0, z + down * view.seen.down);
          if (hexKey(toHex(at.x, at.z)) in Object.fromEntries(map.byKey)) {
            at.project(camera);
            expect(Math.max(Math.abs(at.x), Math.abs(at.y)), `${q},${r} at ${cell}`).toBeLessThanOrEqual(1);
          }
        }
        // A cell's width in the dots of the shadows' picture: enough for a tower to have a shape.
        const dots = (last.sun.shadow.mapSize.x * Math.sqrt(3)) / (camera.right - camera.left);
        expect(dots, `${cell} px`).toBeGreaterThan(Math.min(view.view.cell, 100) * 0.7);
      }
    }
    expect(casts).toBeGreaterThan(5);
    expect(casts / pictures, 'how often they are drawn again').toBeLessThan(0.35);
  });
});

describe('the finger', () => {
  const HIGH = ['doi-bac-thang', 'hem-nui', 'song-cau', 'cau-dai'];

  it.each(HIGH)('finds the cell it sees on %s, however high it lies', (name) => {
    const map = landOf(name);
    const { scene, box } = sceneOn(map);
    scene.resize(box.width, box.height);
    const onScreen = (x: number, y: number, z: number) => {
      const at = scene.onScreen(x, z, y);
      return [at.x, at.y] as const;
    };
    for (const cell of map.cells) {
      const { x, z } = toWorld(cell.q, cell.r);
      const seen = scene.pick(...onScreen(x, surfaceAt(map, cell), z), []);
      // The one below on the screen may stand before it, and then it is higher.
      if (seen && hexKey(seen) !== hexKey(cell))
        expect(surfaceAt(map, seen), hexKey(cell)).toBeGreaterThan(surfaceAt(map, cell));
      else expect(seen && hexKey(seen)).toBe(hexKey(cell));
    }
    expect(scene.pick(1, 1, []), 'the sea').toBeUndefined();
  });

  it('finds a tower by its roof, on a hill too', () => {
    const map = landOf('doi-bac-thang');
    const { scene, box } = sceneOn(map);
    scene.resize(box.width, box.height);
    const tower = { kind: 'arrow', level: 2, player: 0, spent: 0, cooldown: 0 } as const;
    const free = [...map.cells].filter((cell) => cell.ground === 'grass').sort((a, b) => b.height - a.height);
    for (const cell of [free[0], free.at(-1)]) {
      if (!cell) throw new Error('no free cell');
      const { x, z } = toWorld(cell.q, cell.r);
      const roof = scene.onScreen(x, z, surfaceAt(map, cell) + (TOWER_LOOKS.arrow.forms[2]?.top ?? 0) - 0.1);
      const found = scene.pick(roof.x, roof.y, [{ ...tower, q: cell.q, r: cell.r }]);
      expect(found && hexKey(found)).toBe(hexKey(cell));
    }
  });
});
