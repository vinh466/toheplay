// What of the picture can be looked at without a graphics card. The rest: engines.ts.
import { readFileSync } from 'node:fs';
import {
  BufferGeometry,
  Camera,
  Color,
  DirectionalLight,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  Scene,
  Vector3,
  type WebGLRenderer,
} from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SPEEDS } from '../client/save.ts';
import { createActors, PUFF_MS } from '../client/scene/actors.ts';
import { createCrowd } from '../client/scene/crowd.ts';
import { ENEMY_LOOKS, TOWER_LOOKS } from '../client/scene/looks.ts';
import { createMarks } from '../client/scene/marks.ts';
import { readPieces } from '../client/scene/pieces.ts';
import { RISE, surfaceAt, toWorld } from '../client/scene/place.ts';
import { createScene } from '../client/scene/scene.ts';
import { LEVELS } from '../content/levels.ts';
import { ENEMIES, type EnemyKind, STEPS_PER_SECOND, TOWERS, type TowerKind } from '../content/units.ts';
import { newGame, type State } from '../rules/game.ts';
import { type Hex, hexKey, UNIT } from '../rules/hex.ts';
import { MAX_CELLS } from '../rules/land.ts';
import { MAX_WAVE } from '../rules/level.ts';
import type { Cell, GameMap } from '../rules/map.ts';
import { BAKED } from '../tools/bake.ts';
import { spots } from './bot.ts';
import { levelOn } from './lands.ts';
import { sketches } from './sketches.ts';

const LEVEL = LEVELS[0] as (typeof LEVELS)[number];
const KINDS = Object.keys(TOWERS) as TowerKind[];

const file = readFileSync(BAKED);
const pieces = await readPieces(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
type One = MeshBasicMaterial;
type Five = [One, One, One, One, One];

function actorsOn(map: GameMap) {
  const scene = new Scene();
  const [stone, smooth, flat, glowing, shade] = Array.from({ length: 5 }, () => new MeshBasicMaterial()) as Five;
  const actors = createActors(scene, map, pieces, { stone, smooth, flat, glowing, shade }, { value: 1 });
  const crowds = () => scene.children.filter((each) => each instanceof InstancedMesh);
  const standing = () => crowds().filter((each) => each.material === stone || each.material === smooth);
  return { scene, actors, crowds, standing, materials: [stone, smooth, flat, glowing, shade] as const };
}

describe('the looks', () => {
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
    for (const kind of Object.keys(ENEMIES) as EnemyKind[]) {
      const geometry = ENEMY_LOOKS[kind].model();
      geometry.computeBoundingBox();
      expect(geometry.boundingBox?.max.x, kind).toBeCloseTo(1, 0);
      expect(geometry.boundingBox?.min.y, kind).toBeCloseTo(0, 0);
    }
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
    const { actors, crowds } = actorsOn(LEVEL.map);
    const state: State = newGame(LEVEL);
    const at = { q: 0, r: 0 };
    const towers = spots(LEVEL.map);
    state.towers = towers.map(({ q, r }) => ({ q, r, kind: 'cannon', level: 2, player: 0, spent: 0, cooldown: 0 }));
    const shot = { kind: 'cannon', level: 2, player: 0, target: 1, at, fired: 0, lands: 8 } as const;
    state.shots = towers.map(({ q, r }) => ({ ...shot, from: { q, r } }));
    const foe = { kind: 'brute', road: 0, maxHealth: 9, health: 5, distance: 900, moved: 9, slow: 5 } as const;
    state.foes = Array.from({ length: MAX_WAVE }, (_, id) => ({ ...foe, id }));
    const kills = state.foes.map(() => ({ type: 'kill', kind: 'brute', at }) as const);
    const hits = towers.map(() => ({ type: 'hit', kind: 'cannon', at, splash: 900 }) as const);
    actors.show([...kills, ...hits], 1000);
    actors.draw(state, 0.5, 1010);
    expect(actors.busy).toBe(true);
    const [n, wave, bursts] = [towers.length, MAX_WAVE, towers.length + MAX_WAVE];
    // Bases, guns, their lamplight on the ground and their balls; enemies and their shadows; two bars each; bursts; every
    // light.
    const expected = [n, n, n, n, wave, wave, 2 * wave, bursts, n + wave + n + bursts];
    const drawn = crowds().flatMap((each) => (each.count > 0 ? [each.count] : []));
    expect(drawn.sort((a, b) => a - b)).toEqual(expected.sort((a, b) => a - b));
  });

  it('counts on a tower that rests longer than its shot flies and than its burst is seen, at any speed', () => {
    const seen = (PUFF_MS / 1000) * STEPS_PER_SECOND * Math.max(...SPEEDS);
    for (const kind of KINDS) {
      for (const { wait, flight, splash } of TOWERS[kind]) {
        expect(flight, kind).toBeLessThanOrEqual(wait);
        if (splash > 0) expect(wait + 1, kind).toBeGreaterThan(seen);
      }
    }
  });
});

describe('on uneven land', () => {
  const land = sketches().find(({ name }) => name === 'ngoi-sao.json');
  if (!land) throw new Error('no such land');
  const { map } = levelOn(land.map);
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

    const all = actorsOn(map);
    const [stone, smooth, flat, , shade] = all.materials;
    const state = newGame(LEVEL);
    state.towers = [{ q: hill.q, r: hill.r, kind: 'arrow', level: 0, player: 0, spent: 0, cooldown: 0 }];
    state.foes = [{ id: 0, kind: 'brute', road, maxHealth: 9, health: 9, distance, moved: 0, slow: 0 }];
    all.actors.draw(state, 1, 0);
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
    all.actors.show([{ type: 'kill', kind: 'brute', at: inUnits(at) }], 1000);
    all.actors.draw(state, 0, 1010);
    expect(drawn(all).get(flat)?.[0]?.y, 'burst').toBeCloseTo(ground + 0.1, 4);
  });

  it('marks the chosen cell where it lies', () => {
    const scene = new Scene();
    const marks = createMarks(scene);
    marks.show({ x: 1, z: 2, ground: 0.7 }, 3);
    for (const each of scene.children) expect(each.position.toArray()).toEqual([1, 0.72, 2]);
    const hill = map.cells.find((each) => each.ground === 'grass' && each.height > 0);
    if (!hill) throw new Error('no hill');
    const { scene: whole, marked } = sceneOn(map);
    whole.resize(300, 400);
    whole.draw(newGame(LEVEL), 1, 0, { hex: hill, range: UNIT });
    expect(marked()).toEqual(Array(4).fill(expect.closeTo(surfaceAt(map, hill) + 0.02, 4)));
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

/** A scene without a graphics card; `seen` is what the last picture had. */
function sceneOn(map: GameMap) {
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
  vi.stubGlobal('window', { devicePixelRatio: 3 });
  const seen = { dots: 0, shadows: 0, near: 0, far: 0, cast: false };
  let camera = new Camera();
  let whole = new Scene();
  const box = { left: 0, top: 0, width: 600, height: 800 };
  const renderer = {
    setPixelRatio: (dots: number) => {
      seen.dots = dots;
    },
    getPixelRatio: () => seen.dots,
    setSize: () => {},
    domElement: { getBoundingClientRect: () => box },
    render: (scene: Scene, from: Camera) => {
      camera = from;
      whole = scene;
      const suns = scene.children.filter((each) => each instanceof DirectionalLight);
      seen.shadows = suns.filter((each) => each.castShadow).length;
      seen.cast = suns.some(({ shadow }) => shadow.needsUpdate);
      // As the real one does when it has drawn them.
      for (const { shadow } of suns) shadow.needsUpdate = false;
      const land = scene.children.filter(
        (each) => each instanceof Mesh && !(each instanceof InstancedMesh) && each.castShadow,
      );
      seen.near = land.filter((each, i) => i % 2 === 0 && each.visible).length;
      seen.far = land.filter((each, i) => i % 2 === 1 && each.visible).length;
    },
  } as unknown as WebGLRenderer;
  const scene = createScene(renderer, { map, season: 'green', pieces, onSky: () => {} });
  scene.setHour('day');
  /** Where a place is on the screen. */
  const onScreen = (x: number, y: number, z: number) => {
    const at = new Vector3(x, y, z).project(camera);
    return [((at.x + 1) / 2) * box.width, ((1 - at.y) / 2) * box.height] as const;
  };
  /** How high the marks for the finger lie: they alone are drawn over everything. */
  const marked = () =>
    whole.children.flatMap((each) =>
      each instanceof Mesh && each.visible && each.material.depthTest === false ? [each.position.y] : [],
    );
  return { scene, seen, onScreen, box, marked };
}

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
      [1600, 250, false],
    ] as const) {
      scene.resize(width, height);
      scene.draw(newGame(LEVEL), 1, 0, undefined);
      expect([seen.near > 0, seen.far > 0], `${width} × ${height}`).toEqual([near, !near]);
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
});

describe('the finger', () => {
  const HIGH = ['doi-bac-thang', 'hem-nui', 'song-cau', 'cau-dai'];

  it.each(HIGH)('finds the cell it sees on %s, however high it lies', (name) => {
    const land = sketches().find((sketch) => sketch.name === `${name}.json`);
    if (!land) throw new Error('no such land');
    const { map } = levelOn(land.map);
    const { scene, onScreen, box } = sceneOn(map);
    scene.resize(box.width, box.height);
    scene.draw(newGame(LEVEL), 1, 0, undefined);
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
    const land = sketches().find((sketch) => sketch.name === 'doi-bac-thang.json');
    if (!land) throw new Error('no such land');
    const { map } = levelOn(land.map);
    const { scene, onScreen, box } = sceneOn(map);
    scene.resize(box.width, box.height);
    const tower = { kind: 'arrow', level: 2, player: 0, spent: 0, cooldown: 0 } as const;
    scene.draw(newGame(LEVEL), 1, 0, undefined);
    const free = [...map.cells].filter((cell) => cell.ground === 'grass').sort((a, b) => b.height - a.height);
    for (const cell of [free[0], free.at(-1)]) {
      if (!cell) throw new Error('no free cell');
      const { x, z } = toWorld(cell.q, cell.r);
      const roof = surfaceAt(map, cell) + (TOWER_LOOKS.arrow.forms[2]?.top ?? 0) - 0.1;
      const found = scene.pick(...onScreen(x, roof, z), [{ ...tower, q: cell.q, r: cell.r }]);
      expect(found && hexKey(found)).toBe(hexKey(cell));
    }
  });
});
