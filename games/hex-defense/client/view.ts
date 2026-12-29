// The picture: a map of hexagons seen from above at a tilt, drawn with Three.js. It reads the state and never changes
// it. Everything that comes in numbers (towers, enemies, shots) is instanced and the land is one mesh, so the draw calls
// stay the same however full the map is. The shapes are in models.ts and the colours in hours.ts; the rules do not know
// these files exist.
import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  DirectionalLight,
  Float32BufferAttribute,
  HemisphereLight,
  InstancedMesh,
  type Material,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  NeutralToneMapping,
  Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  Raycaster,
  RingGeometry,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { type EnemyKind, TOWERS, type TowerKind } from '../content/units.ts';
import type { GameEvent, State, Tower } from '../rules/game.ts';
import { type Hex, hexKey, UNIT } from '../rules/hex.ts';
import { type Cell, type GameMap, type Road, roadPoint } from '../rules/map.ts';
import { blend, freshLight, type Hour, LIGHTS } from './hours.ts';
import {
  arrowTower,
  buildLand,
  buildThings,
  cannonBase,
  cannonGun,
  enemy,
  frostTower,
  GUN_HEIGHT,
  heightOf,
  LAMP_HEIGHT,
  type Model,
  MUZZLE,
  ROAD_TOP,
  TOP,
  TOWER_TOP,
} from './models.ts';
import { SQRT3, toHex, toWorld } from './place.ts';

/** How far the view leans from straight down: 90 is straight down (owner, 2026-12-28: 52). */
const TILT = 52;
/** Narrow, so the far cells are nearly as large to the finger as the near ones. */
const FIELD_OF_VIEW = 8;

const WHITE = new Color('#ffffff');
const SPARK = new Color('#ffe2a0');
const IRON = new Color('#2a2f4a');
const ICE = new Color('#a8e4ff');
const BLAST = new Color('#ffb45a');
const HEALTH = new Color('#5be07a');
const HEALTH_LOW = new Color('#ff6a50');
const HEALTH_BACK = new Color('#141a30');
/** A slowed enemy: more than white in blue, so it turns cold and keeps something of its own colour. */
const COLD = new Color(0.75, 1.25, 1.9);
const LAMP: Readonly<Record<TowerKind, Color>> = {
  arrow: new Color('#ff9a3c'),
  cannon: new Color('#ff9a3c'),
  frost: new Color('#3fbdf5'),
};
const SIZE: Readonly<Record<EnemyKind, number>> = { walker: 0.34, runner: 0.27, brute: 0.54, shell: 0.38 };
const KINDS = Object.keys(SIZE) as EnemyKind[];
const LEVELS = [0, 1, 2] as const;

const TOWER_HEIGHT = TOWER_TOP.arrow(2);
const PUFF_MS = 320;
/** How long an hour takes to become the next one. */
const HOUR_MS = 1600;
/** The share of a turn between two paintings. */
const HOUR_STEP = 1 / 30;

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
  /** Turns the light to an hour, slowly when `now` is given. */
  setHour(hour: Hour, now?: number): void;
  show(events: readonly GameEvent[], now: number): void;
  draw(state: State, between: number, now: number, preview: Preview | undefined): void;
  /** An effect is still on the screen, or the light is turning. */
  readonly busy: boolean;
  /** The cell under a point of the screen: a tower's by any part of it, else the ground's. */
  pick(clientX: number, clientY: number, towers: readonly Tower[]): Cell | undefined;
}

/** A thin ring in the shape of a cell, for the one that is chosen. */
function outline(outer: number, inner: number): BufferGeometry {
  const points: number[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i + Math.PI / 6;
    const b = a + Math.PI / 3;
    const at = (angle: number, radius: number) => [Math.cos(angle) * radius, 0, Math.sin(angle) * radius];
    points.push(...at(a, outer), ...at(b, inner), ...at(b, outer), ...at(a, outer), ...at(a, inner), ...at(b, inner));
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
  return geometry;
}

/** A soft round light, for halos and for the pools of lamplight on the ground. */
function glowTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const pen = canvas.getContext('2d');
  if (pen) {
    const light = pen.createRadialGradient(32, 32, 0, 32, 32, 32);
    light.addColorStop(0, '#fff');
    light.addColorStop(0.35, '#666');
    light.addColorStop(1, '#000');
    pen.fillStyle = light;
    pen.fillRect(0, 0, 64, 64);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** `onSky` is told the sky's colour whenever it changes, so the page around the canvas can take it. */
export function createView(map: GameMap, onSky: (colour: string) => void): View {
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.toneMapping = NeutralToneMapping;
  const scene = new Scene();
  const sky = new Color();
  scene.background = sky;
  const camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, 20, 1000);
  const fill = new HemisphereLight();
  const sun = new DirectionalLight();
  const tilt = MathUtils.degToRad(TILT);

  const centres = map.cells.map((cell) => toWorld(cell.q, cell.r));
  const bounds = {
    left: Math.min(...centres.map((p) => p.x)) - SQRT3 / 2,
    right: Math.max(...centres.map((p) => p.x)) + SQRT3 / 2,
    top: Math.min(...centres.map((p) => p.z)) - 1,
    bottom: Math.max(...centres.map((p) => p.z)) + 1,
  };
  const middle = new Vector3((bounds.left + bounds.right) / 2, 0, (bounds.top + bounds.bottom) / 2);
  const reach = Math.hypot(bounds.right - bounds.left, bounds.bottom - bounds.top) / 2 + 1;
  sun.position.set(middle.x - 15, 17, middle.z + 1);
  sun.target.position.copy(middle);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 60 });
  scene.add(fill, sun, sun.target);

  const slot = new Object3D();
  /** The lamps' strength, shared by everything that glows. */
  const lamps = { value: 1 };
  const material = new MeshLambertMaterial({ vertexColors: true });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.lamps = lamps;
    shader.vertexShader = `attribute vec3 glow;\nvarying vec3 vGlow;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvGlow = glow;',
    );
    shader.fragmentShader = `uniform float lamps;\nvarying vec3 vGlow;\n${shader.fragmentShader}`.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vGlow * lamps;',
    );
  };
  const flat = new MeshBasicMaterial({ toneMapped: false });
  const glowing = new MeshBasicMaterial({
    map: glowTexture(),
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
  interface Part {
    readonly mesh: InstancedMesh;
    clear(): void;
    add(x: number, y: number, z: number, colour: Color, size?: number, height?: number, turn?: number): void;
    commit(): void;
  }
  function part(geometry: BufferGeometry, limit: number, look: Material = material): Part {
    const mesh = new InstancedMesh(geometry, look, limit);
    mesh.castShadow = mesh.receiveShadow = look === material;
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
  const models: Model[] = [];
  /** A model's own mesh, or one part of many. */
  const known = (model: Model): BufferGeometry => {
    models.push(model);
    return model.geometry;
  };
  const land = new Mesh(known(buildLand(map)), material);
  land.receiveShadow = true;
  const things = new Mesh(known(buildThings(map)), material);
  things.castShadow = things.receiveShadow = true;
  scene.add(land, things);

  // Everything that changes, filled again for each picture.
  const arrows = LEVELS.map((level) => part(known(arrowTower(level)), 100));
  const bases = LEVELS.map((level) => part(known(cannonBase(level)), 100));
  const guns = LEVELS.map((level) => part(known(cannonGun(level)), 100));
  const frosts = LEVELS.map((level) => part(known(frostTower(level)), 100));
  const crowd = Object.fromEntries(KINDS.map((kind) => [kind, part(known(enemy(kind)), 200)])) as Record<
    EnemyKind,
    Part
  >;
  // The bars and halos face the camera; the pools lie on the ground.
  const bars = part(new PlaneGeometry(1, 0.13).rotateX(-tilt), 800, flat);
  const balls = part(new SphereGeometry(0.13, 8, 6), 400, flat);
  const bolts = part(new BoxGeometry(0.05, 0.05, 0.55), 400, flat);
  const puffs = part(new SphereGeometry(1, 10, 8), 200, flat);
  const pools = part(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), 200, glowing);
  const halos = part(new PlaneGeometry(1, 1).rotateX(-tilt), 600, glowing);
  pools.mesh.renderOrder = halos.mesh.renderOrder = 1;
  const moving = [...arrows, ...bases, ...guns, ...frosts, ...Object.values(crowd)];
  moving.push(bars, balls, bolts, puffs, pools, halos);
  const tint = new Color();
  const dim = (colour: Color, power: number) => tint.copy(colour).multiplyScalar(power * lamps.value);

  // The marks are for reading, not for looks: pure white, whatever the light, with a dark edge on pale grass.
  const mark = (geometry: BufferGeometry, color: string, opacity = 1) =>
    new Mesh(
      geometry,
      new MeshBasicMaterial({ color, depthTest: false, opacity, toneMapped: false, transparent: true }),
    );
  const edge = mark(outline(1, 0.75), '#0a0e22', 0.7);
  const chosen = mark(outline(0.95, 0.8), '#ffffff');
  const range = mark(new RingGeometry(0.985, 1, 72).rotateX(-Math.PI / 2), '#ffffff');
  const disc = mark(new CircleGeometry(1, 72).rotateX(-Math.PI / 2), '#ffffff', 0.12);
  for (const [i, each] of [disc, range, edge, chosen].entries()) {
    each.renderOrder = 2 + i;
    each.visible = false;
    scene.add(each);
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
      const cell = map.byKey.get(hexKey(tower));
      const y = cell ? heightOf(cell) : TOP;
      if (tower.kind === 'arrow') arrows[tower.level]?.add(x, y, z, WHITE);
      else if (tower.kind === 'frost') frosts[tower.level]?.add(x, y, z, WHITE);
      else {
        bases[tower.level]?.add(x, y, z, WHITE);
        guns[tower.level]?.add(x, y + GUN_HEIGHT, z, WHITE, 1, 1, aims.get(hexKey(tower)) ?? 0);
      }
      const colour = LAMP[tower.kind];
      pools.add(x, TOP + 0.03, z + 0.15, dim(colour, 0.17), 4.4);
      halos.add(x, y + LAMP_HEIGHT[tower.kind](tower.level), z + 0.5, dim(colour, 0.2), 2.2 + tower.level * 0.3);
    }
  }

  function drawFoes(state: State, between: number, now: number): void {
    for (const foe of state.foes) {
      const size = SIZE[foe.kind];
      const road = map.roads[foe.road] as Road;
      const distance = Math.max(0, foe.distance - foe.moved * (1 - between));
      const { x, z } = at(roadPoint(road, distance));
      // It looks a little ahead, so it turns before the corner; and never fully away, so its face shows.
      const next = at(roadPoint(road, Math.min(road.length, distance + UNIT * 0.4)));
      const turn = next.x === x && next.z === z ? 0 : Math.atan2(next.x - x, next.z - z) * 0.6;
      const beat = now * 0.008 + foe.id * 1.7;
      const y = ROAD_TOP + Math.abs(Math.sin(beat)) * 0.1;
      const squash = 1 + Math.sin(beat * 2) * 0.05;
      crowd[foe.kind].add(x, y, z, foe.slow > 0 ? COLD : WHITE, size, size * squash, turn);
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
      const from = toWorld(shot.from.q, shot.from.r);
      const to = at(shot.at);
      const flown = MathUtils.clamp((state.step - 1 - shot.fired + between) / (shot.lands - shot.fired), 0, 1);
      const arc = shot.kind === 'cannon' ? Math.sin(Math.PI * flown) * 1.1 : 0;
      const y = MathUtils.lerp(TOP + MUZZLE[shot.kind], ROAD_TOP + 0.35, flown) + arc;
      const x = MathUtils.lerp(from.x, to.x, flown);
      const z = MathUtils.lerp(from.z, to.z, flown);
      if (shot.kind === 'arrow') bolts.add(x, y, z, SPARK, 1, 1, Math.atan2(to.x - from.x, to.z - from.z));
      else balls.add(x, y, z, shot.kind === 'frost' ? ICE : IRON, shot.kind === 'cannon' ? 1.5 : 1.1);
      halos.add(x, y, z, dim(LAMP[shot.kind], 0.5), shot.kind === 'arrow' ? 0.9 : 1.3);
    }
  }

  const current = freshLight();
  let turning: { from: Hour; to: Hour; since: number; painted: number } | undefined;
  let hour: Hour | undefined;
  function light(from: Hour, to: Hour, share: number): void {
    blend(current, LIGHTS[from], LIGHTS[to], share);
    for (const model of models) model.paint(current);
    sky.copy(current.sky);
    onSky(`#${sky.getHexString()}`);
    fill.color.copy(current.above);
    fill.groundColor.copy(current.below);
    fill.intensity = current.fillPower;
    sun.color.copy(current.sun);
    sun.intensity = current.sunPower;
    lamps.value = current.lamps;
  }

  const eye = new Vector3();
  function frame(width: number, height: number): void {
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    const aim = middle.clone();
    const corners = [bounds.left, bounds.right].flatMap((x) =>
      [bounds.top, bounds.bottom].flatMap((z) => [
        new Vector3(x, 0, z),
        new Vector3(x, z === bounds.top ? 1.7 : -0.6, z),
      ]),
    );
    // The nearest place from which the whole map fits, its middle in the middle of the screen.
    const fits = (distance: number): boolean => {
      for (let i = 0; i < 4; i++) {
        eye.set(0, Math.sin(tilt), Math.cos(tilt)).multiplyScalar(distance).add(aim);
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
    let near = 30;
    let far = 900;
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
    setHour(next, now) {
      // Without a time it is at once, even in the middle of a turn to the same hour.
      if (next === hour && (now !== undefined || !turning)) return;
      turning = hour && now !== undefined ? { from: hour, to: next, since: now, painted: 0 } : undefined;
      hour = next;
      if (!turning) light(next, next, 1);
    },
    show(events, now) {
      for (const event of events) {
        if (event.type === 'kill') {
          alive.push({ ...at(event.at), size: SIZE[event.kind] * 1.7, colour: WHITE, born: now });
        } else if (event.type === 'hit' && event.splash > 0) {
          const colour = event.kind === 'frost' ? ICE : BLAST;
          alive.push({ ...at(event.at), size: (event.splash / UNIT) * SQRT3 * 0.8, colour, born: now });
        }
      }
    },
    draw(state, between, now, preview) {
      if (turning && now > 0) {
        const share = MathUtils.clamp((now - turning.since) / HOUR_MS, 0, 1);
        // Every paint is written again, so not on every frame.
        if (share === 1 || share - turning.painted >= HOUR_STEP) {
          turning.painted = share;
          light(turning.from, turning.to, MathUtils.smoothstep(share, 0, 1));
        }
        if (share === 1) turning = undefined;
      }
      for (const each of moving) each.clear();
      drawTowers(state);
      drawFoes(state, between, now);
      drawShots(state, between);
      alive = alive.filter((puff) => now - puff.born < PUFF_MS);
      for (const puff of alive) {
        // Drawn without a time (a new size, a pause): a burst has no age then.
        if (now === 0) break;
        const age = (now - puff.born) / PUFF_MS;
        const size = puff.size * Math.sin(Math.PI * Math.min(1, age + 0.25));
        puffs.add(puff.x, ROAD_TOP + 0.1, puff.z, puff.colour, size, size * 0.35);
        halos.add(puff.x, ROAD_TOP + 0.5, puff.z, dim(puff.colour, (1 - age) * 0.3), puff.size * 3);
      }
      for (const each of moving) each.commit();
      chosen.visible = edge.visible = preview !== undefined;
      range.visible = disc.visible = preview !== undefined && preview.range > 0;
      if (preview) {
        const { x, z } = toWorld(preview.hex.q, preview.hex.r);
        const cell = map.byKey.get(hexKey(preview.hex));
        const top = cell ? heightOf(cell) : TOP;
        chosen.position.set(x, top + 0.02, z);
        edge.position.copy(chosen.position);
        for (const each of [range, disc]) {
          each.position.set(x, TOP + 0.02, z);
          each.scale.setScalar(Math.max(0.01, (preview.range / UNIT) * SQRT3));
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
      return alive.length > 0 || turning !== undefined;
    },
  };
}

/** The reach of a tower that is not built yet. */
export const firstRange = (kind: TowerKind): number => TOWERS[kind][0]?.range ?? 0;
