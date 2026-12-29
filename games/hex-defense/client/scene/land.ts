// The land and what stands on it and never moves: cells, trees, rocks, kerbs, the gates and the keep.
import { BoxGeometry, CircleGeometry } from 'three';
import { type Hex, hexKey } from '../../rules/hex.ts';
import type { Cell, GameMap } from '../../rules/map.ts';
import type { Paint } from './hours.ts';
import { toWorld } from './place.ts';
import {
  type Builder,
  ball,
  boulder,
  builder,
  chance,
  cone,
  cylinder,
  flag,
  LANTERN,
  LIT,
  lamp,
  type Model,
  slab,
} from './shapes.ts';

const PORTAL = lamp('#7a35f0', 1.1);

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
  for (const place of map.gates) gate(to, place);
  keep(to, map.keep);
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

function gate(to: Builder, at: Hex): void {
  const { x, z } = toWorld(at.q, at.r);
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

function keep(to: Builder, at: Hex): void {
  const { x, z } = toWorld(at.q, at.r);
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
