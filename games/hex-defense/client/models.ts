// The shapes, drawn in code: each model is many small parts merged into one geometry, so it costs one draw call however
// rich it is. A part names a paint (hours.ts) and may glow by itself, as a lamp does.
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  Euler,
  ExtrudeGeometry,
  Matrix4,
  Quaternion,
  Shape,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import type { EnemyKind } from '../content/units.ts';
import { hexKey } from '../rules/hex.ts';
import type { Cell, GameMap } from '../rules/map.ts';
import type { Light, Paint } from './hours.ts';
import { toWorld } from './place.ts';

export interface Model {
  readonly geometry: BufferGeometry;
  /** Colours every part for an hour. */
  paint(light: Light): void;
}

interface Where {
  readonly x?: number;
  readonly y?: number;
  readonly z?: number;
  /** Turns about x, y and z. */
  readonly turn?: readonly [number, number, number];
  readonly size?: number | readonly [number, number, number];
  /** What it gives off by itself. */
  readonly glow?: Color;
  readonly smooth?: boolean;
}

const lamp = (colour: string, power: number) => new Color(colour).multiplyScalar(power);
const LANTERN = lamp('#ffb04a', 1.5);
/** Lamplight on the stone beside a lantern. */
const LIT = lamp('#ffa04a', 0.34);
const FROST = lamp('#2aa9d8', 0.75);
const PORTAL = lamp('#7a35f0', 1.1);

function builder() {
  const parts: { geometry: BufferGeometry; paint: Paint; glow: Color | undefined }[] = [];
  const matrix = new Matrix4();
  return {
    add(shape: BufferGeometry, paint: Paint, where: Where = {}): void {
      const { x = 0, y = 0, z = 0, turn = [0, 0, 0], size = 1, glow, smooth = false } = where;
      const scale = typeof size === 'number' ? new Vector3(size, size, size) : new Vector3(...size);
      matrix.compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(...turn)), scale);
      const geometry = shape.index ? shape.toNonIndexed() : shape.clone();
      geometry.applyMatrix4(matrix);
      if (!smooth) geometry.computeVertexNormals();
      parts.push({ geometry, paint, glow });
    },
    build(): Model {
      const total = parts.reduce((sum, { geometry }) => sum + (geometry.getAttribute('position')?.count ?? 0), 0);
      const position = new Float32Array(total * 3);
      const normal = new Float32Array(total * 3);
      const glows = new Float32Array(total * 3);
      const colour = new BufferAttribute(new Float32Array(total * 3), 3);
      const spans: { paint: Paint; from: number; to: number }[] = [];
      let from = 0;
      for (const { geometry, paint, glow } of parts) {
        const count = geometry.getAttribute('position').count;
        position.set(geometry.getAttribute('position').array, from * 3);
        normal.set(geometry.getAttribute('normal').array, from * 3);
        if (glow) for (let i = from; i < from + count; i++) glow.toArray(glows, i * 3);
        spans.push({ paint, from, to: from + count });
        from += count;
        geometry.dispose();
      }
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new BufferAttribute(position, 3));
      geometry.setAttribute('normal', new BufferAttribute(normal, 3));
      geometry.setAttribute('glow', new BufferAttribute(glows, 3));
      geometry.setAttribute('color', colour);
      return {
        geometry,
        paint(light) {
          for (const span of spans) {
            const { r, g, b } = light.paints[span.paint];
            for (let i = span.from; i < span.to; i++) colour.setXYZ(i, r, g, b);
          }
          colour.needsUpdate = true;
        },
      };
    },
  };
}
type Builder = ReturnType<typeof builder>;

const cylinder = (top: number, bottom: number, height: number, sides: number) =>
  new CylinderGeometry(top, bottom, height, sides);
const cone = (radius: number, height: number, sides: number) => new ConeGeometry(radius, height, sides);
const ball = (radius: number, sides = 14) => new SphereGeometry(radius, sides, Math.ceil(sides * 0.7));
const boulder = (radius: number) => new DodecahedronGeometry(radius);
const ring = (radius: number, thick: number, sides: number) => new TorusGeometry(radius, thick, 5, sides);
const FLAT = Math.PI / 2;

/** A hexagonal slab, its top at height 0, with a soft edge. */
function slab(radius: number, depth: number, bevel: number): BufferGeometry {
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

/** A number from 0 to 1 that is always the same for the same place: a map looks the same each time. */
const chance = (a: number, b: number, n = 0): number => {
  const wave = Math.sin(a * 127.1 + b * 311.7 + n * 74.7) * 43758.5453;
  return wave - Math.floor(wave);
};

export const TOP = 0.32;
export const ROAD_TOP = 0.14;
/** A cell's height: the grass is a little uneven. */
export const heightOf = (cell: Cell): number =>
  cell.ground === 'road' ? ROAD_TOP : TOP - Math.floor(chance(cell.q, cell.r) * 3) * 0.05;

const GRASS: readonly Paint[] = ['grass0', 'grass1', 'grass2', 'grass3'];
const LEAVES: readonly Paint[] = ['leaf0', 'leaf1', 'leaf2'];
const SIDES = [
  { q: 1, r: 0 },
  { q: 0, r: 1 },
  { q: -1, r: 1 },
  { q: -1, r: 0 },
  { q: 0, r: -1 },
  { q: 1, r: -1 },
] as const;

function tree(to: Builder, x: number, y: number, z: number, size: number, seed: number): void {
  to.add(cylinder(0.07, 0.11, 0.4, 6), 'wood', { x, y: y + 0.2 * size, z, size });
  for (const [i, [radius, height, up]] of (
    [
      [0.5, 0.62, 0.52],
      [0.4, 0.56, 0.86],
      [0.27, 0.48, 1.18],
    ] as const
  ).entries()) {
    const paint = LEAVES[(seed + i) % 3] as Paint;
    to.add(cone(radius, height, 8), paint, { x, y: y + up * size, z, size, turn: [0, seed + i, 0] });
  }
}

/** The ground: it takes shadows and throws none. */
export function buildLand(map: GameMap): Model {
  const to = builder();
  const top = slab(0.985, 0.3, 0.06);
  const body = cylinder(0.97, 0.74, 1.3, 6);
  const foam = cylinder(1.12, 1.12, 0.02, 6);
  for (const cell of map.cells) {
    const { x, z } = toWorld(cell.q, cell.r);
    const y = heightOf(cell);
    const road = cell.ground === 'road';
    to.add(top, road ? 'road' : (GRASS[Math.floor(chance(cell.q, cell.r, 2) * 4)] as Paint), { x, y, z });
    to.add(body, 'earth', { x, y: y - 0.9, z });
    to.add(foam, 'foam', { x, y: -0.9, z });
    for (let i = 0; i < 4; i++) {
      const angle = chance(cell.q, cell.r, i + 5) * Math.PI * 2;
      const far = 0.2 + chance(cell.q, cell.r, i + 9) * 0.5;
      const at = { x: x + Math.cos(angle) * far, z: z + Math.sin(angle) * far };
      if (road) to.add(cylinder(0.1, 0.11, 0.03, 6), 'pebble', { ...at, y: y + 0.005 });
      else if (chance(cell.q, cell.r, i + 20) < 0.5) {
        for (const lean of [-1, 0, 1])
          to.add(cone(0.035, 0.17, 4), 'leaf1', {
            ...at,
            x: at.x + lean * 0.05,
            y: y + 0.07,
            turn: [0, 0, -lean * 0.35],
          });
      } else if (chance(cell.q, cell.r, i + 30) < 0.4) {
        to.add(ball(0.045, 6), 'petal', { ...at, y: y + 0.04 });
      }
    }
  }
  return to.build();
}

/** What stands on the ground and never moves: trees, rocks, kerbs, the gate and the keep. */
export function buildThings(map: GameMap): Model {
  const to = builder();
  for (const cell of map.cells) {
    const { x, z } = toWorld(cell.q, cell.r);
    const y = heightOf(cell);
    if (cell.ground === 'tree') {
      tree(to, x - 0.28, y, z - 0.15, 1.15, 1);
      tree(to, x + 0.34, y, z + 0.12, 0.9, 2);
      tree(to, x - 0.02, y, z + 0.42, 0.7, 0);
    }
    if (cell.ground === 'rock') {
      to.add(boulder(0.42), 'stoneDark', { x: x - 0.12, y: y + 0.2, z, size: [1.1, 0.85, 1], turn: [0.3, 0.5, 0] });
      to.add(boulder(0.22), 'stone', { x: x + 0.38, y: y + 0.1, z: z + 0.25, turn: [0, 1, 0.4] });
      to.add(boulder(0.15), 'stoneDark', { x: x + 0.1, y: y + 0.06, z: z + 0.48 });
    }
    if (cell.ground !== 'road') continue;
    // Kerbs, where the road meets the grass.
    for (const side of SIDES) {
      const beside = map.byKey.get(hexKey({ q: cell.q + side.q, r: cell.r + side.r }));
      if (!beside || beside.ground === 'road') continue;
      const way = toWorld(side.q, side.r);
      for (const along of [-0.3, 0.02, 0.34]) {
        const at = { x: x + way.x * 0.46 - way.z * along * 0.55, z: z + way.z * 0.46 + way.x * along * 0.55 };
        const size = 0.08 + chance(at.x, at.z) * 0.05;
        to.add(boulder(size), 'stoneDark', { ...at, y: ROAD_TOP + 0.04, turn: [at.x, at.z, 0] });
      }
    }
  }
  gate(to, map);
  keep(to, map);
  // Small islands, for a screen wider than the map.
  const all = map.cells.map((cell) => toWorld(cell.q, cell.r));
  const middle = {
    x: (Math.min(...all.map((p) => p.x)) + Math.max(...all.map((p) => p.x))) / 2,
    z: (Math.min(...all.map((p) => p.z)) + Math.max(...all.map((p) => p.z))) / 2,
  };
  const half = Math.max(...all.map((p) => p.x)) - middle.x;
  for (const [i, [side, z, size]] of (
    [
      [-3.6, -5, 1.3],
      [3.4, 2, 1.5],
      [-3.1, 6.6, 1],
      [2.9, -7.6, 1],
      [4.6, 8, 1.2],
    ] as const
  ).entries()) {
    const x = middle.x + side + Math.sign(side) * half;
    to.add(slab(0.99, 0.3, 0.06), GRASS[i % 4] as Paint, { x, y: -0.4, z: middle.z + z, size });
    to.add(cylinder(0.97, 0.7, 1, 6), 'earth', { x, y: -0.4 - 0.75 * size, z: middle.z + z, size });
    tree(to, x - 0.1, -0.4, middle.z + z, size, i);
  }
  return to.build();
}

function gate(to: Builder, map: GameMap): void {
  const first = map.road[0] as Cell;
  const { x, z } = toWorld(first.q, first.r);
  for (let i = 0; i <= 8; i++) {
    const angle = (Math.PI * i) / 8;
    to.add(boulder(0.26 - Math.abs(i - 4) * 0.012), 'gate', {
      x: x + Math.cos(angle) * 0.76,
      y: ROAD_TOP + 0.08 + Math.sin(angle) * 1.3,
      z: z - 0.1,
      turn: [i, i * 2, 0],
    });
  }
  to.add(new CircleGeometry(0.62, 24), 'portal', {
    x,
    y: ROAD_TOP + 0.64,
    z: z - 0.14,
    size: [1, 1.55, 1],
    glow: PORTAL,
  });
}

function keep(to: Builder, map: GameMap): void {
  const last = map.road.at(-1) as Cell;
  const { x, z } = toWorld(last.q, last.r);
  const y = ROAD_TOP;
  to.add(cylinder(0.92, 0.98, 0.26, 6), 'stoneDark', { x, y: y + 0.13, z });
  to.add(cylinder(0.66, 0.7, 0.95, 4), 'stone', { x, y: y + 0.7, z, turn: [0, Math.PI / 4, 0] });
  to.add(cylinder(0.33, 0.37, 1.2, 10), 'stone', { x, y: y + 1.55, z: z - 0.1, glow: LIT });
  to.add(cone(0.5, 0.76, 10), 'roofBlue', { x, y: y + 2.5, z: z - 0.1 });
  for (const [a, b] of [
    [-0.58, 0.42],
    [0.58, 0.42],
    [-0.58, -0.42],
    [0.58, -0.42],
  ] as const) {
    to.add(cylinder(0.21, 0.24, 1.25, 8), 'stone', { x: x + a, y: y + 0.8, z: z + b });
    to.add(cone(0.32, 0.5, 8), 'roofBlue', { x: x + a, y: y + 1.66, z: z + b });
  }
  // The door, and one lit window high in the tower.
  to.add(new BoxGeometry(0.36, 0.56, 0.06), 'wood', { x, y: y + 0.54, z: z + 0.5 });
  to.add(new BoxGeometry(0.16, 0.3, 0.06), 'gold', { x, y: y + 1.72, z: z + 0.24, glow: LANTERN });
  flag(to, x, y + 2.8, z - 0.1, 'gold');
}

function flag(to: Builder, x: number, y: number, z: number, paint: Paint): void {
  to.add(cylinder(0.022, 0.022, 0.46, 4), 'wood', { x, y: y + 0.2, z });
  to.add(cone(0.13, 0.36, 3), paint, { x: x + 0.18, y: y + 0.32, z, turn: [0, 0, -FLAT], size: [1, 1, 0.25] });
}

function foot(to: Builder): void {
  to.add(cylinder(0.68, 0.76, 0.2, 6), 'stoneDark', { y: 0.1 });
  to.add(cylinder(0.6, 0.66, 0.16, 6), 'stone', { y: 0.27 });
}
/** One brass stud for each level, in front. */
function studs(to: Builder, level: number): void {
  for (let i = 0; i <= level; i++)
    to.add(ball(0.075, 8), 'gold', { x: (i - level / 2) * 0.24, y: 0.24, z: 0.63, glow: LIT, smooth: true });
}

const shaft = (level: number) => 0.7 + level * 0.24;
/** How high each tower stands on its cell, by level. */
export const TOWER_TOP = {
  arrow: (level: number) => 1.4 + shaft(level),
  cannon: () => 1.3,
  frost: (level: number) => 1.75 + level * 0.15,
} as const;
/** Where a shot leaves each tower. */
export const MUZZLE = { arrow: 1.3, cannon: 1.15, frost: 1.3 } as const;
/** Where the lamp of a tower is. */
export const LAMP_HEIGHT = {
  arrow: (level: number) => 0.55 + shaft(level),
  cannon: () => 0.6,
  frost: () => 1,
} as const;

export function arrowTower(level: number): Model {
  const to = builder();
  const height = shaft(level);
  const eaves = 0.35 + height;
  foot(to);
  to.add(cylinder(0.32, 0.43, height, 8), 'stone', { y: 0.35 + height / 2, glow: LIT });
  to.add(cylinder(0.5, 0.36, 0.17, 8), 'wood', { y: eaves + 0.05 });
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4;
    to.add(cylinder(0.035, 0.035, 0.32, 4), 'wood', {
      x: Math.cos(angle) * 0.42,
      y: eaves + 0.26,
      z: Math.sin(angle) * 0.42,
    });
  }
  to.add(ball(0.2, 8), 'gold', { y: eaves + 0.25, glow: LANTERN, smooth: true });
  to.add(cone(0.66, 0.72, 8), 'roof', { y: eaves + 0.74 });
  if (level > 0) to.add(ring(0.62, 0.035, 8), 'gold', { y: eaves + 0.41, turn: [FLAT, 0, Math.PI / 8] });
  flag(to, 0, eaves + 1.02, 0, level > 1 ? 'gold' : 'roofBlue');
  studs(to, level);
  return to.build();
}

export function cannonBase(level: number): Model {
  const to = builder();
  foot(to);
  to.add(cylinder(0.54, 0.6, 0.42, 10), 'stone', { y: 0.54, glow: LIT });
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4;
    to.add(cylinder(0.13, 0.13, 0.18, 4), 'stoneDark', {
      x: Math.cos(angle) * 0.48,
      y: 0.82,
      z: Math.sin(angle) * 0.48,
      turn: [0, -angle, 0],
    });
  }
  studs(to, level);
  return to.build();
}

/** The gun, pointing along z from its middle; it stands at `GUN_HEIGHT`. */
export const GUN_HEIGHT = 0.95;
export function cannonGun(level: number): Model {
  const to = builder();
  const length = 0.85 + level * 0.12;
  const thick = 1 + level * 0.1;
  to.add(ball(0.29, 14), 'iron', { smooth: true, size: thick });
  to.add(cylinder(0.17, 0.2, length, 12), 'iron', {
    y: 0.14,
    z: length / 2,
    turn: [FLAT - 0.28, 0, 0],
    size: [thick, 1, thick],
    smooth: true,
  });
  to.add(ring(0.19 * thick, 0.05, 12), 'gold', {
    y: 0.14 + length * 0.138,
    z: length - 0.03,
    turn: [-0.28, 0, 0],
    smooth: true,
  });
  for (const side of [-0.33, 0.33])
    to.add(cylinder(0.24, 0.24, 0.09, 12), 'wood', { x: side, y: -0.03, turn: [0, 0, FLAT] });
  return to.build();
}

export function frostTower(level: number): Model {
  const to = builder();
  foot(to);
  to.add(cylinder(0.42, 0.52, 0.3, 6), 'stone', { y: 0.48, glow: lamp('#2aa9d8', 0.25) });
  const big = 1.15 + level * 0.15;
  for (const [x, z, radius, height, leanX, leanZ] of [
    [0, 0, 0.26, big, 0, 0],
    [0.26, 0.1, 0.15, 0.75, 0, -0.35],
    [-0.25, 0.08, 0.16, 0.85, 0, 0.32],
    [0.02, -0.26, 0.14, 0.65, -0.35, 0],
    [0.05, 0.27, 0.13, 0.55, 0.38, 0],
  ] as const) {
    const turn = [leanX, 0, leanZ] as const;
    const tip = new Vector3(0, height * 0.3 + radius * 0.6, 0).applyEuler(new Euler(...turn));
    const y = 0.6 + height * 0.3;
    to.add(cylinder(radius, radius * 0.75, height * 0.6, 6), 'ice', { x, y, z, turn, glow: FROST });
    to.add(cone(radius, radius * 1.2, 6), 'ice', { x: x + tip.x, y: y + tip.y, z: z + tip.z, turn, glow: FROST });
  }
  if (level > 1) to.add(ring(0.56, 0.03, 24), 'ice', { y: 0.95, turn: [FLAT + 0.15, 0.1, 0], glow: FROST });
  studs(to, level);
  return to.build();
}

/** An enemy about 1 in radius, standing on height 0 and looking along z. */
export function enemy(kind: EnemyKind): Model {
  const to = builder();
  to.add(ball(1, 16), kind, { y: 0.98, size: kind === 'runner' ? [0.85, 0.85, 1.1] : [1, 0.92, 0.95], smooth: true });
  for (const side of [-1, 1]) {
    to.add(ball(0.3, 8), kind, { x: side * 0.42, y: 0.16, z: 0.1, size: [1, 0.6, 1.3], smooth: true });
    to.add(ball(0.27, 10), 'white', { x: side * 0.37, y: 1.22, z: 0.76, glow: lamp('#fff2c0', 0.4), smooth: true });
    to.add(ball(0.14, 8), 'black', { x: side * 0.34, y: 1.22, z: 0.98, smooth: true });
    if (kind === 'walker')
      to.add(cone(0.17, 0.5, 6), 'stone', { x: side * 0.5, y: 1.9, z: 0.1, turn: [0, 0, -side * 0.35] });
    if (kind === 'runner')
      to.add(cone(0.2, 0.95, 6), kind, { x: side * 0.4, y: 1.9, z: -0.25, turn: [-0.5, 0, -side * 0.2] });
    if (kind === 'brute') {
      to.add(cone(0.2, 0.8, 6), 'stone', { x: side * 0.72, y: 1.7, z: 0.2, turn: [0.2, 0, -side * 0.8] });
      to.add(cone(0.1, 0.36, 5), 'white', { x: side * 0.3, y: 0.86, z: 0.95 });
    }
  }
  if (kind === 'brute') to.add(ring(0.98, 0.1, 18), 'gold', { y: 0.72, turn: [FLAT, 0, 0] });
  if (kind === 'shell') {
    to.add(new SphereGeometry(1.14, 8, 4, 0, Math.PI * 2, 0, 1.3), 'stoneDark', {
      y: 1.02,
      z: -0.1,
      turn: [-0.25, 0, 0],
    });
    to.add(cone(0.2, 0.45, 5), 'gold', { y: 2.2, z: -0.38, turn: [-0.25, 0, 0] });
  }
  return to.build();
}
