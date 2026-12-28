// The picture: a map of hexagons seen from above at a tilt, drawn with Three.js. It reads the state and never changes
// it. Everything that comes in numbers (cells, towers, enemies, shots) is instanced, so the draw calls stay the same
// however full the map is. To change a look, change its parts here; the rules do not know this file exists.
import {
  BufferGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  ExtrudeGeometry,
  Float32BufferAttribute,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedMesh,
  type Material,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  Raycaster,
  RingGeometry,
  Scene,
  Shape,
  SphereGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { type EnemyKind, TOWERS, type TowerKind } from '../content/units.ts';
import type { GameEvent, State, Tower } from '../rules/game.ts';
import { type Hex, hexKey, roundHex, UNIT } from '../rules/hex.ts';
import { type Cell, type GameMap, roadPoint } from '../rules/map.ts';

const SQRT3 = Math.sqrt(3);
/** How far the view leans from straight down: 90 is straight down. */
const TILT = 60;
/** Narrow, so the far cells are nearly as large to the finger as the near ones. */
const FIELD_OF_VIEW = 5;
const TOP = 0.32;
const ROAD_TOP = 0.14;

/** A cell's centre on the ground, with a cell's corner 1 away from it. */
export const toWorld = (q: number, r: number) => ({ x: SQRT3 * (q + r / 2), z: 1.5 * r });
/** The cell under a point of the ground. */
export const toHex = (x: number, z: number): Hex => roundHex(x / SQRT3 - z / 3, z / 1.5);

const COLOURS = {
  light: { sky: '#dfe9ee', ground: '#b9a58a', sun: 2.5, fill: 2.3 },
  dark: { sky: '#141a21', ground: '#4a4458', sun: 1.7, fill: 1.35 },
} as const;
const GRASS = ['#86c78f', '#7bbd86', '#91d09a', '#72b37e'].map((c) => new Color(c));
const ROAD = new Color('#efcf97');
const ROCK = new Color('#9aa3ad');
const TRUNK = new Color('#8b6248');
const LEAF = new Color('#3f9465');
const STONE = new Color('#f1eee6');
const BRASS = new Color('#ffcf4a');
const WHITE = new Color('#ffffff');
const ICE = new Color('#a8e4ff');
const HEALTH = new Color('#35b36a');
const HEALTH_LOW = new Color('#ef5a3c');
const TOWER_COLOUR: Readonly<Record<TowerKind, Color>> = {
  arrow: new Color('#f2583e'),
  cannon: new Color('#3d4660'),
  frost: new Color('#3b8bf0'),
};
const ENEMY: Readonly<Record<EnemyKind, { colour: Color; size: number }>> = {
  walker: { colour: new Color('#7a52d1'), size: 0.4 },
  runner: { colour: new Color('#ff8f2e'), size: 0.3 },
  brute: { colour: new Color('#b32650'), size: 0.62 },
  shell: { colour: new Color('#5d6b7a'), size: 0.44 },
};

const cold = Object.fromEntries(
  Object.entries(ENEMY).map(([kind, { colour }]) => [kind, colour.clone().lerp(ICE, 0.6)]),
) as Record<EnemyKind, Color>;

/** How high each tower stands on its cell, by level (as `drawTowers` builds it). */
const TOWER_TOP: Readonly<Record<TowerKind, (level: number) => number>> = {
  arrow: (level) => 0.26 + 0.8 * (1 + level * 0.3) + 0.66 * (1 + level * 0.12),
  cannon: (level) => 0.5 + 0.38 * (1 + level * 0.12),
  frost: (level) => 0.98 + level * 0.08 + 0.48 * (1 + level * 0.12),
};
const TOWER_HEIGHT = TOWER_TOP.arrow(2);

const PUFF_MS = 320;

interface Puff {
  readonly x: number;
  readonly z: number;
  readonly size: number;
  readonly colour: Color;
  readonly born: number;
}

export interface Preview {
  readonly hex: Hex;
  /** The reach to show, in the rules' fixed point; 0 for none. */
  readonly range: number;
}

export interface View {
  readonly canvas: HTMLCanvasElement;
  resize(width: number, height: number): void;
  setTheme(theme: 'light' | 'dark'): void;
  show(events: readonly GameEvent[], now: number): void;
  draw(state: State, between: number, now: number, preview: Preview | undefined): void;
  /** An effect is still on the screen. */
  readonly busy: boolean;
  /** The cell under a point of the screen: a tower's by any part of it, else the ground's. */
  pick(clientX: number, clientY: number, towers: readonly Tower[]): Cell | undefined;
}

/** A hexagonal slab, its top at height 0, with a soft edge. */
function slab(radius: number, depth: number, bevel: number): ExtrudeGeometry {
  const shape = new Shape();
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 3) * i + Math.PI / 6;
    const x = Math.cos(angle) * (radius - bevel);
    const y = Math.sin(angle) * (radius - bevel);
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geometry = new ExtrudeGeometry(shape, {
    depth: depth - 2 * bevel,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 2,
  });
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, bevel - depth, 0);
  return geometry;
}

/** A thin ring in the shape of a cell, for the one that is chosen. */
function outline(): BufferGeometry {
  const points: number[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i + Math.PI / 6;
    const b = a + Math.PI / 3;
    const at = (angle: number, radius: number) => [Math.cos(angle) * radius, 0, Math.sin(angle) * radius];
    points.push(...at(a, 0.97), ...at(b, 0.8), ...at(b, 0.97), ...at(a, 0.97), ...at(a, 0.8), ...at(b, 0.8));
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
  return geometry;
}

export function createView(map: GameMap): View {
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const scene = new Scene();
  const camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 50, 1500);
  const fill = new HemisphereLight('#ffffff', COLOURS.light.ground, COLOURS.light.fill);
  const sun = new DirectionalLight('#fff3dd', COLOURS.light.sun);

  const centres = map.cells.map((cell) => toWorld(cell.q, cell.r));
  const bounds = {
    left: Math.min(...centres.map((p) => p.x)) - SQRT3 / 2,
    right: Math.max(...centres.map((p) => p.x)) + SQRT3 / 2,
    top: Math.min(...centres.map((p) => p.z)) - 1,
    bottom: Math.max(...centres.map((p) => p.z)) + 1,
  };
  const middle = new Vector3((bounds.left + bounds.right) / 2, 0, (bounds.top + bounds.bottom) / 2);
  const reach = Math.hypot(bounds.right - bounds.left, bounds.bottom - bounds.top) / 2 + 1;
  sun.position.set(middle.x - 7, 14, middle.z - 5);
  sun.target.position.copy(middle);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 40 });
  scene.add(fill, sun, sun.target);

  const slot = new Object3D();
  const material = new MeshLambertMaterial();
  const facets = new MeshLambertMaterial({ flatShading: true });
  interface Part {
    readonly mesh: InstancedMesh;
    clear(): void;
    add(x: number, y: number, z: number, colour: Color, size?: number, height?: number, turn?: number): void;
    commit(): void;
  }
  function part(geometry: BufferGeometry, limit: number, look: Material = facets, casts = true): Part {
    const mesh = new InstancedMesh(geometry, look, limit);
    mesh.castShadow = casts;
    mesh.receiveShadow = look !== flat;
    // The instances move about the whole map, so the mesh's own bounds say nothing.
    mesh.frustumCulled = false;
    mesh.count = 0;
    scene.add(mesh);
    return {
      mesh,
      clear: () => {
        mesh.count = 0;
      },
      add(x, y, z, colour, size = 1, height = size, turn = 0) {
        if (mesh.count >= limit) return;
        slot.position.set(x, y, z);
        slot.rotation.set(0, turn, 0);
        slot.scale.set(size, height, size);
        slot.updateMatrix();
        mesh.setMatrixAt(mesh.count, slot.matrix);
        mesh.setColorAt(mesh.count, colour);
        mesh.count += 1;
      },
      commit() {
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      },
    };
  }
  const flat = new MeshBasicMaterial();

  // The land, set once.
  const ground = part(slab(0.985, 0.6, 0.05), map.cells.length, material, false);
  const trunks = part(new CylinderGeometry(0.09, 0.13, 0.4, 6), 200);
  const leaves = part(new ConeGeometry(0.46, 0.95, 7), 400);
  const rocks = part(new IcosahedronGeometry(0.42, 0), 200);
  for (const cell of map.cells) {
    const { x, z } = toWorld(cell.q, cell.r);
    const dice = (((cell.q * 73856093) ^ (cell.r * 19349663)) >>> 0) % 97;
    const colour = cell.ground === 'road' ? ROAD : (GRASS[dice % GRASS.length] as Color);
    ground.add(x, cell.ground === 'road' ? ROAD_TOP : TOP, z, colour);
    if (cell.ground === 'tree') {
      trunks.add(x, TOP + 0.2, z, TRUNK);
      leaves.add(x, TOP + 0.75, z, LEAF);
      leaves.add(x, TOP + 1.15, z, LEAF, 0.74);
    }
    if (cell.ground === 'rock') {
      rocks.add(x - 0.12, TOP + 0.2, z, ROCK, 1, 0.8, dice);
      rocks.add(x + 0.36, TOP + 0.1, z + 0.24, ROCK, 0.5, 0.5, dice * 2);
    }
  }
  for (const each of [ground, trunks, leaves, rocks]) each.commit();

  // The gate the enemies come from and the keep they walk to.
  const place = (geometry: BufferGeometry, colour: string, x: number, y: number, z: number) => {
    const look = new MeshLambertMaterial({ color: colour, flatShading: true });
    const mesh = new Mesh(geometry, look);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
  };
  const gate = toWorld((map.road[0] as Hex).q, (map.road[0] as Hex).r);
  for (const side of [-0.62, 0.62])
    place(new CylinderGeometry(0.16, 0.2, 1.1, 6), '#5b4b8a', gate.x + side, 0.7, gate.z);
  const keep = toWorld((map.road.at(-1) as Hex).q, (map.road.at(-1) as Hex).r);
  place(new CylinderGeometry(0.62, 0.72, 0.9, 6), '#f1eee6', keep.x, 0.58, keep.z);
  place(new CylinderGeometry(0.74, 0.66, 0.2, 6), '#d9d4c7', keep.x, 1.1, keep.z);
  place(new CylinderGeometry(0.34, 0.38, 0.6, 6), '#f1eee6', keep.x, 1.45, keep.z);
  place(new ConeGeometry(0.52, 0.7, 6), '#2f6fe0', keep.x, 2.08, keep.z);

  // Everything that changes, filled again for each picture.
  const feet = part(new CylinderGeometry(0.52, 0.62, 0.26, 6), 200);
  const shafts = part(new CylinderGeometry(0.3, 0.38, 0.8, 6), 200);
  const roofs = part(new ConeGeometry(0.52, 0.66, 6), 200);
  const balls = part(new SphereGeometry(0.38, 14, 10), 200, material);
  const barrels = part(new CylinderGeometry(0.13, 0.16, 0.72, 8).rotateX(Math.PI / 2).translate(0, 0, 0.36), 200);
  const crystals = part(new IcosahedronGeometry(0.36, 0), 200);
  const pips = part(new SphereGeometry(0.085, 8, 6), 600, flat, false);
  const bodies = part(new IcosahedronGeometry(1, 1), 400);
  const helmets = part(new CylinderGeometry(0.5, 1.06, 0.62, 6), 400);
  const bars = part(new PlaneGeometry(1, 0.13), 400, flat, false);
  const shots = part(new SphereGeometry(0.13, 8, 6), 400, flat, false);
  const puffs = part(new SphereGeometry(1, 10, 8), 200, flat, false);
  const moving = [feet, shafts, roofs, balls, barrels, crystals, pips, bodies, helmets, bars, shots, puffs];
  // The bars face the camera.
  bars.mesh.geometry.rotateX(-MathUtils.degToRad(TILT));

  const chosen = new Mesh(outline(), new MeshBasicMaterial({ color: '#ffffff', depthTest: false, transparent: true }));
  const range = new Mesh(
    new RingGeometry(0.985, 1, 72).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ color: '#ffffff', depthTest: false, transparent: true }),
  );
  const disc = new Mesh(
    new CircleGeometry(1, 72).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ color: '#ffffff', depthTest: false, transparent: true, opacity: 0.16 }),
  );
  for (const mark of [disc, range, chosen]) {
    mark.renderOrder = 2;
    mark.visible = false;
    scene.add(mark);
  }

  let alive: Puff[] = [];
  /** Where each tower last aimed, by cell. */
  const aims = new Map<string, number>();

  const at = (point: Hex) => toWorld(point.q / UNIT, point.r / UNIT);

  function drawTowers(state: State): void {
    for (const shot of state.shots) {
      const from = toWorld(shot.from.q, shot.from.r);
      const to = at(shot.at);
      aims.set(hexKey(shot.from), Math.atan2(to.x - from.x, to.z - from.z));
    }
    for (const tower of state.towers) {
      const { x, z } = toWorld(tower.q, tower.r);
      const colour = TOWER_COLOUR[tower.kind];
      const grow = 1 + tower.level * 0.12;
      const aim = aims.get(hexKey(tower)) ?? 0;
      feet.add(x, TOP + 0.13, z, STONE, grow);
      if (tower.kind === 'arrow') {
        const height = 1 + tower.level * 0.3;
        shafts.add(x, TOP + 0.26 + 0.4 * height, z, STONE, grow, height);
        roofs.add(x, TOP + 0.26 + 0.8 * height + 0.33 * grow, z, colour, grow);
      } else if (tower.kind === 'cannon') {
        balls.add(x, TOP + 0.5, z, colour, grow);
        barrels.add(x, TOP + 0.6, z, colour, grow, grow, aim);
      } else {
        shafts.add(x, TOP + 0.46, z, STONE, grow, 0.5);
        crystals.add(x, TOP + 0.98 + tower.level * 0.08, z, colour, grow, grow * 1.35, state.step * 0.02);
      }
      for (let i = 0; i <= tower.level; i++) {
        pips.add(x + (i - tower.level / 2) * 0.24, TOP + 0.3, z + 0.62 * grow, BRASS);
      }
    }
  }

  function drawFoes(state: State, between: number, now: number): void {
    for (const foe of state.foes) {
      const { colour, size } = ENEMY[foe.kind];
      const { x, z } = at(roadPoint(map, Math.max(0, foe.distance - foe.moved * (1 - between))));
      const hop = Math.abs(Math.sin(now * 0.008 + foe.id * 1.7)) * 0.1;
      const y = ROAD_TOP + size * 0.92 + hop;
      // A slowed one turns cold and keeps something of its own colour, so its kind still shows.
      bodies.add(x, y, z, foe.slow > 0 ? cold[foe.kind] : colour, size);
      if (foe.kind === 'shell') helmets.add(x, y + size * 0.5, z, STONE, size);
      if (foe.health >= foe.maxHealth) continue;
      const part = foe.health / foe.maxHealth;
      bars.add(x, y + size + 0.34, z, part > 0.4 ? HEALTH : HEALTH_LOW, Math.max(0.08, part) * (0.5 + size), 1);
    }
  }

  function drawShots(state: State, between: number): void {
    for (const shot of state.shots) {
      const from = toWorld(shot.from.q, shot.from.r);
      const to = at(shot.at);
      const flown = MathUtils.clamp((state.step - 1 - shot.fired + between) / (shot.lands - shot.fired), 0, 1);
      const arc = shot.kind === 'cannon' ? Math.sin(Math.PI * flown) * 1.1 : 0;
      const y = MathUtils.lerp(TOP + 1.1, ROAD_TOP + 0.35, flown) + arc;
      const colour = shot.kind === 'frost' ? ICE : shot.kind === 'cannon' ? TOWER_COLOUR.cannon : WHITE;
      shots.add(
        MathUtils.lerp(from.x, to.x, flown),
        y,
        MathUtils.lerp(from.z, to.z, flown),
        colour,
        shot.kind === 'cannon' ? 1.5 : 1,
      );
    }
  }

  const eye = new Vector3();
  function frame(width: number, height: number): void {
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    const angle = MathUtils.degToRad(TILT);
    const aim = middle.clone();
    const corners = [bounds.left, bounds.right].flatMap((x) =>
      [bounds.top, bounds.bottom].flatMap((z) => [new Vector3(x, 0, z), new Vector3(x, z === bounds.top ? 1.5 : 0, z)]),
    );
    // The nearest place from which the whole map fits, its middle in the middle of the screen.
    const fits = (distance: number): boolean => {
      for (let i = 0; i < 4; i++) {
        eye.set(0, Math.sin(angle), Math.cos(angle)).multiplyScalar(distance).add(aim);
        camera.position.copy(eye);
        camera.lookAt(aim);
        camera.updateMatrixWorld();
        const seen = corners.map((corner) => corner.clone().project(camera).y);
        aim.z -=
          ((Math.max(...seen) + Math.min(...seen)) / 2) *
          distance *
          Math.tan(MathUtils.degToRad(FIELD_OF_VIEW / 2)) *
          1.15;
      }
      return corners.every((corner) => {
        const seen = corner.clone().project(camera);
        return Math.abs(seen.x) <= 0.985 && Math.abs(seen.y) <= 0.985;
      });
    };
    let near = 60;
    let far = 1400;
    for (let i = 0; i < 18; i++) {
      const half = (near + far) / 2;
      if (fits(half)) far = half;
      else near = half;
    }
    fits(far);
  }

  const ray = new Raycaster();
  const plane = new Plane(new Vector3(0, 1, 0), -TOP);
  const spot = new Vector3();

  return {
    canvas: renderer.domElement,
    resize(width, height) {
      if (width <= 0 || height <= 0) return;
      // Past 2 the eye gains little and a phone's chip pays for every pixel.
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.setSize(width, height, false);
      frame(width, height);
    },
    setTheme(theme) {
      const colours = COLOURS[theme];
      scene.background = new Color(colours.sky);
      fill.groundColor.set(colours.ground);
      fill.intensity = colours.fill;
      sun.intensity = colours.sun;
    },
    show(events, now) {
      for (const event of events) {
        if (event.type === 'kill') {
          alive.push({ ...at(event.at), size: ENEMY[event.kind].size * 1.5, colour: WHITE, born: now });
        } else if (event.type === 'hit' && event.splash > 0) {
          const colour = event.kind === 'frost' ? ICE : BRASS;
          alive.push({ ...at(event.at), size: (event.splash / UNIT) * SQRT3 * 0.8, colour, born: now });
        }
      }
    },
    draw(state, between, now, preview) {
      for (const each of moving) each.clear();
      drawTowers(state);
      drawFoes(state, between, now);
      drawShots(state, between);
      alive = alive.filter((puff) => now - puff.born < PUFF_MS);
      for (const puff of alive) {
        const age = (now - puff.born) / PUFF_MS;
        const size = puff.size * Math.sin(Math.PI * Math.min(1, age + 0.25));
        puffs.add(puff.x, ROAD_TOP + 0.1, puff.z, puff.colour, size, size * 0.35);
      }
      for (const each of moving) each.commit();
      chosen.visible = preview !== undefined;
      range.visible = disc.visible = preview !== undefined && preview.range > 0;
      if (preview) {
        const { x, z } = toWorld(preview.hex.q, preview.hex.r);
        const top = map.byKey.get(hexKey(preview.hex))?.ground === 'road' ? ROAD_TOP : TOP;
        chosen.position.set(x, top + 0.02, z);
        for (const mark of [range, disc]) {
          mark.position.set(x, TOP + 0.02, z);
          mark.scale.setScalar(Math.max(0.01, (preview.range / UNIT) * SQRT3));
        }
      }
      renderer.render(scene, camera);
    },
    pick(clientX, clientY, towers) {
      const box = renderer.domElement.getBoundingClientRect();
      const point = new Vector2(((clientX - box.left) / box.width) * 2 - 1, 1 - ((clientY - box.top) / box.height) * 2);
      ray.setFromCamera(point, camera);
      // From the highest roof down: a tower hides the cell behind it, so what is seen is what is chosen.
      for (let height = TOWER_HEIGHT; height > 0; height -= 0.1) {
        plane.constant = -(TOP + height);
        if (!ray.ray.intersectPlane(plane, spot)) return undefined;
        const { x, z } = spot;
        const tower = towers.find((each) => {
          const foot = toWorld(each.q, each.r);
          return height <= TOWER_TOP[each.kind](each.level) && Math.hypot(x - foot.x, z - foot.z) < 0.5;
        });
        if (tower) return map.byKey.get(hexKey(tower));
      }
      plane.constant = -TOP;
      if (!ray.ray.intersectPlane(plane, spot)) return undefined;
      return map.byKey.get(hexKey(toHex(spot.x, spot.z)));
    },
    get busy() {
      return alive.length > 0;
    },
  };
}

/** The reach of a tower that is not built yet. */
export const firstRange = (kind: TowerKind): number => TOWERS[kind][0]?.range ?? 0;
