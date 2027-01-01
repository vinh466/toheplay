// The land and what stands on it and never moves: ground, cliffs, bridges, woods, the gates and the keep. It is merged
// into squares of about 45 cells, each near and far, so what the camera does not see costs nothing, and a large land no
// more calls than the squares on the screen.
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  CylinderGeometry,
  type Material,
  Mesh,
} from 'three';
import { DIRECTIONS, type Hex, hexKey } from '../../rules/hex.ts';
import { roadSides } from '../../rules/land.ts';
import type { Cell, GameMap } from '../../rules/map.ts';
import { dress } from './dress.ts';
import type { Piece, Pieces } from './pieces.ts';
import { PACK_SIZE, RISE, SEA, SIXTH, SQRT3, surfaceAt, toWorld } from './place.ts';
import { type Builder, ball, boulder, builder, chance, cone, cylinder } from './shapes.ts';
import { atOnce, type Steps } from './steps.ts';
import { besideOn, tileOf } from './tiles.ts';

/** A square's side. */
const SQUARE = 11;

export interface LandSquare {
  readonly near: BufferGeometry;
  /** Simpler, for a view from afar. */
  readonly far: BufferGeometry;
}

/** Cells of the picture: those of the map, and islets around it that no rule knows of. */
export type Scenery = Pick<GameMap, 'cells' | 'byKey'>;

/** A land with more rows is so small on an upright phone that the sea at its right is there too. */
const TALL = 28;

/**
 * Small islands beside the land, for a screen wider than it. The same map has the same ones. They lie at its right: over
 * and under it, or at its left, the title has its words; of a tall land, beside its middle only.
 */
export function withIslets({ cells, byKey }: GameMap): Scenery {
  const all = new Map(byKey);
  const rows = cells.map(({ r }) => r);
  const across = cells.map(({ q, r }) => q + r / 2);
  const [top, bottom] = [Math.min(...rows), Math.max(...rows)];
  const right = Math.max(...across);
  /** Far enough from every other land to be an island. */
  const alone = ({ q, r }: Hex) => {
    for (let dq = -3; dq <= 3; dq++)
      for (let dr = Math.max(-3, -dq - 3); dr <= Math.min(3, 3 - dq); dr++)
        if (all.has(hexKey({ q: q + dq, r: r + dr }))) return false;
    return true;
  };
  const rowsInAll = bottom - top + 1;
  const beyond = rowsInAll > TALL ? -Math.round(rowsInAll / 5) : 8;
  for (let r = top - beyond; r <= bottom + beyond; r++) {
    for (let column = Math.floor(right) + 4; column <= right + 8; column++) {
      const at = { q: column - Math.floor(r / 2), r };
      if (chance(at.q, at.r, 90) > 0.05 || !alone(at)) continue;
      const size = 2 + Math.floor(chance(at.q, at.r, 91) * 3);
      for (const { q, r: down } of [{ q: 0, r: 0 }, ...DIRECTIONS].slice(0, size)) {
        const cell = { q: at.q + q, r: at.r + down, height: 0, river: 0, bridge: false };
        all.set(hexKey(cell), { ...cell, ground: chance(cell.q, cell.r, 92) < 0.3 ? 'rock' : 'tree' });
      }
    }
  }
  return { cells: [...all.values()], byKey: all };
}

/**
 * Which side of its cell each triangle of a tile is: 0 to 5 a wall at that side, `BOTTOM` what nobody sees, `ALWAYS`
 * the rest.
 */
const ALWAYS = 7;
const BOTTOM = 6;
function sidesOf({ places, corners }: Piece, turn: number): Uint8Array {
  const sides = new Uint8Array(corners.length / 3).fill(ALWAYS);
  for (let i = 0; i < sides.length; i++) {
    const points = [0, 1, 2].map((k) => {
      const at = (corners[i * 3 + k] as number) * 3;
      return [places[at] as number, places[at + 1] as number, places[at + 2] as number] as const;
    });
    if (points.every(([, y]) => y < -0.9)) sides[i] = BOTTOM;
    // A beach or a river's bank is no wall: a wall goes down to the foot of the tile.
    if (Math.min(...points.map(([, y]) => y)) > -0.4 || sides[i] === BOTTOM) continue;
    for (let direction = 0; direction < 6; direction++) {
      const angle = (direction - turn) * SIXTH;
      if (points.every(([x, , z]) => x * Math.cos(angle) + z * Math.sin(angle) > 0.948)) sides[i] = direction;
    }
  }
  return sides;
}

/** How high the ground of a cell is at its edge. */
const edgeOf = (cell: Cell | undefined): number => (cell && !cell.bridge ? cell.height * RISE : SEA);
/** Its edge is not one straight line, so a neighbour's wall may show beneath it. */
const isUneven = (cell: Cell): boolean => cell.river > 0 || cell.slope !== undefined || cell.bridge;

/** How far down a tile's round edge goes. */
const ROUNDED = 0.1;

/** The walls of a cell that can be seen between `top` and the ground beside it, one bit for each direction. */
function openWalls(scenery: Scenery, cell: Cell, top = edgeOf(cell)): number {
  let walls = 0;
  // Tiles have a round edge: where a cliff meets the ground below, one sees a little deeper than that ground.
  const above = top < edgeOf(cell) ? top + ROUNDED : top - 0.01;
  for (let direction = 0; direction < 6; direction++) {
    const beside = besideOn(scenery, cell, direction);
    if (!beside || isUneven(beside) || isUneven(cell) || edgeOf(beside) < above) walls |= 1 << direction;
  }
  return walls;
}

/** A land this high is a hill of terraces, and not only uneven. */
const TERRACED = 4;
/**
 * Which of its season's four shades the grass of a cell has, 0 to 1. On a hill of terraces it tells how high one is, the
 * lowest first; elsewhere neighbours only differ a little.
 */
export function shadesOf({ cells }: Pick<Scenery, 'cells'>): (cell: Cell) => number {
  const top = Math.max(...cells.map(({ height }) => height));
  if (top < TERRACED) return ({ q, r }) => chance(q, r, 2);
  // The foot of it has a shade of its own, and the steps share the other three.
  return ({ height }) => (height === 0 ? 0 : Math.min(0.25 + (0.75 * (height - 1)) / (top - 1), 0.99));
}

/** The shapes a cell is laid into. Without near ones the land is only for a view from afar. */
type Shapes = (hex: Hex) => { readonly near?: Builder; readonly far: Builder };
/** So many cells are laid at a step. */
const AT_A_STEP = 16;

/** The ground, and what stands on it by itself. */
export function* layGround(roads: GameMap['roads'], scenery: Scenery, pieces: Pieces, shapesAt: Shapes): Steps {
  const sides = roadSides(roads);
  const known = new Map<string, Uint8Array>();
  const sided = (name: string, turn: number): Uint8Array => {
    const key = `${name} ${turn}`;
    const sides = known.get(key) ?? sidesOf(pieces.get(name), turn);
    known.set(key, sides);
    return sides;
  };

  const shadeOf = shadesOf(scenery);
  for (const [i, cell] of scenery.cells.entries()) {
    if (i % AT_A_STEP === AT_A_STEP - 1) yield;
    const { near, far } = shapesAt(cell);
    const both = near ? [near, far] : [far];
    const { x, z } = toWorld(cell.q, cell.r);
    const road = sides.get(hexKey(cell)) ?? 0;
    if (cell.bridge) {
      for (const to of both) deck(to, x, z, road);
      continue;
    }
    const y = cell.height * RISE;
    const roll = chance(cell.q, cell.r, 2);
    const shade = shadeOf(cell);
    const { name, turn } = tileOf(scenery, cell, road, roll);
    /** A tile of the pack with only the walls that can be seen. */
    const tile = (piece: string, top: number) => {
      const [sides, walls] = [sided(piece, turn), openWalls(scenery, cell, top)];
      const keep = (i: number) => sides[i] === ALWAYS || (walls & (1 << (sides[i] as number)) & 0b111111) !== 0;
      const part = { x, y: top, z, turn: [0, -turn * SIXTH, 0], size: PACK_SIZE, roll: shade, keep } as const;
      for (const to of both) to.put(pieces.get(piece), part);
    };
    tile(name, y);
    // A tile is two steps deep: a higher cliff has more of them below.
    const lowest = Math.min(...DIRECTIONS.map((_, direction) => edgeOf(besideOn(scenery, cell, direction))));
    for (let top = y - PACK_SIZE; top > lowest - ROUNDED; top -= PACK_SIZE) tile('grass_bottom', top);

    if (road && cell.river) {
      // Lighter than the road: from afar a bridge is what one looks for on a land with a river.
      const part = { x, y, z, turn: [0, -turn * SIXTH, 0], size: PACK_SIZE, paint: 'stone' } as const;
      const bridge = name.endsWith('A') ? 'bridge_A' : 'bridge_B';
      near?.put(pieces.get(bridge), part);
      far.put(pieces.get(bridge, true), part);
    }
    for (const thing of dress(scenery, cell)) {
      const size = thing.size * PACK_SIZE;
      const part = { x: x + thing.x, y, z: z + thing.z, turn: [0, thing.turn, 0], size, roll } as const;
      near?.put(pieces.get(thing.name), part);
      far.put(pieces.get(thing.name, true), part);
    }
    if (near && name === 'grass') blades(near, cell, x, y, z);
  }
}

/** The gates and the keep. */
export function layPlaces(map: GameMap, pieces: Pieces, shapesAt: Shapes): void {
  for (const place of map.gates) {
    const road = map.roads[place.roads[0] ?? 0];
    const { near, far } = shapesAt(place);
    for (const to of near ? [near, far] : [far]) gate(to, map, place, road?.cells[1] ?? map.keep);
  }
  const home = shapesAt(map.keep);
  if (home.near) keep(home.near, map, pieces, false);
  keep(home.far, map, pieces, true);
}

type Laid = { readonly near: Builder; readonly far: Builder };
function* laySquares(map: GameMap, scenery: Scenery, pieces: Pieces): Steps<Laid[]> {
  const squares = new Map<string, Laid>();
  const squareOf = (hex: Hex) => {
    const { x, z } = toWorld(hex.q, hex.r);
    const key = `${Math.floor(x / SQUARE)},${Math.floor(z / SQUARE)}`;
    const square = squares.get(key) ?? { near: builder(), far: builder() };
    squares.set(key, square);
    return square;
  };
  yield* layGround(map.roads, scenery, pieces, squareOf);
  layPlaces(map, pieces, squareOf);
  return [...squares.values()];
}
const built = ({ near, far }: Laid): LandSquare => ({ near: near.build(), far: far.build() });

export const buildLand = (map: GameMap, scenery: Scenery, pieces: Pieces): LandSquare[] =>
  atOnce(laySquares(map, scenery, pieces)).map(built);

/** The same in parts, and each square as the one shape that is drawn. */
export function* landShapes(map: GameMap, scenery: Scenery, pieces: Pieces): Steps<LandShape[]> {
  const shapes: LandShape[] = [];
  for (const square of yield* laySquares(map, scenery, pieces)) {
    yield;
    shapes.push(joined(built(square)));
  }
  return shapes;
}

export interface LandMesh {
  readonly mesh: Mesh;
  /** Which shapes the next picture has. */
  show(isNear: boolean): void;
}

export interface LandShape {
  /** The near one, and after it the far one: a picture draws a part. */
  readonly geometry: BufferGeometry;
  /** Corners of each. */
  readonly detailed: number;
  readonly simple: number;
}

function joined({ near, far }: LandSquare): LandShape {
  const geometry = new BufferGeometry();
  for (const name of ['position', 'tone']) {
    const [one, other] = [near.getAttribute(name), far.getAttribute(name)];
    const Numbers = one.array.constructor as new (length: number) => Float32Array | Uint8Array;
    const all = new Numbers(one.array.length + other.array.length);
    all.set(one.array);
    all.set(other.array, one.array.length);
    geometry.setAttribute(name, new BufferAttribute(all, one.itemSize));
  }
  const first = near.getAttribute('position').count;
  const [detailed, simple] = [near, far].map((shape) => shape.getIndex()?.array ?? []) as [Corners, Corners];
  const corners = new Uint32Array(detailed.length + simple.length);
  corners.set(detailed);
  for (let i = 0; i < simple.length; i++) corners[detailed.length + i] = first + (simple[i] as number);
  geometry.setIndex(new BufferAttribute(corners, 1));
  // Else its first picture would.
  geometry.computeBoundingSphere();
  return { geometry, detailed: detailed.length, simple: simple.length };
}

/**
 * A square of the land as one mesh with both its shapes. Its shadows are always those of the far shapes: nobody sees the
 * difference, and they are half the work.
 */
export function landMesh({ geometry, detailed, simple }: LandShape, material: Material): LandMesh {
  const mesh = new Mesh(geometry, material);
  mesh.castShadow = mesh.receiveShadow = true;
  let isNear = true;
  const draw = (detail: boolean) => geometry.setDrawRange(detail ? 0 : detailed, detail ? detailed : simple);
  draw(true);
  mesh.onBeforeShadow = () => draw(false);
  mesh.onAfterShadow = () => draw(isNear);
  return {
    mesh,
    show(next) {
      isNear = next;
      draw(next);
    },
  };
}
type Corners = Uint16Array | Uint32Array;

/**
 * One cell's block alone, with all its walls: for the one that is chosen. Only grass is chosen, and nothing but towers
 * stands on it. By the shore too it is a whole block, though the land has only a part of one there.
 */
export function buildBlock(scenery: Scenery, pieces: Pieces, hex: Hex): BufferGeometry {
  const to = builder();
  const cell = scenery.byKey.get(hexKey(hex));
  if (cell) {
    const roll = chance(cell.q, cell.r, 2);
    const { x, z } = toWorld(cell.q, cell.r);
    const y = cell.height * RISE;
    to.put(pieces.get('grass'), { x, y, z, size: PACK_SIZE, roll: shadesOf(scenery)(cell) });
    if (tileOf(scenery, cell, 0, roll).name === 'grass') blades(to, cell, x, y, z);
  }
  return to.build();
}

/** Grass and flowers, for who is near. */
function blades(to: Builder, { q, r }: Cell, x: number, y: number, z: number): void {
  for (let i = 0; i < 4; i++) {
    const angle = chance(q, r, i + 5) * Math.PI * 2;
    const away = 0.2 + chance(q, r, i + 9) * 0.5;
    const at = { x: x + Math.cos(angle) * away, z: z + Math.sin(angle) * away };
    if (chance(q, r, i + 20) < 0.5) {
      for (const lean of [-1, 0, 1])
        to.add(BLADE, 'blade', { ...at, x: at.x + lean * 0.05, y: y + 0.07, turn: [0, 0, -lean * 0.35] });
    } else if (chance(q, r, i + 30) < 0.4) to.add(FLOWER, i % 2 ? 'petal' : 'petal2', { ...at, y: y + 0.04 });
  }
}
const BLADE = cone(0.035, 0.17, 3);
const FLOWER = ball(0.045, 5);

/** A road over the sea: planks from the middle to each side by which the road goes on. */
function deck(to: Builder, x: number, z: number, road: number): void {
  for (let direction = 0; direction < 6; direction++) {
    if (!(road & (1 << direction))) continue;
    const angle = direction * SIXTH;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const put = (shape: BufferGeometry, paint: 'deck' | 'rail', along: number, side: number, y: number, size: Size) =>
      to.add(shape, paint, {
        x: x + cos * along - sin * side,
        y,
        z: z + sin * along + cos * side,
        turn: [0, -angle, 0],
        size,
      });
    const half = SQRT3 / 4;
    put(PLANK, 'deck', half, 0, -0.09, [half * 2 + 0.04, 0.09, 0.86]);
    for (let i = 0; i < 4; i++) put(PLANK, i % 2 ? 'deck' : 'rail', 0.12 + i * 0.22, 0, -0.035, [0.17, 0.03, 0.9]);
    for (const side of [-0.4, 0.4]) {
      put(PLANK, 'rail', half, side, 0.12, [half * 2 + 0.04, 0.06, 0.06]);
      put(POST, 'rail', 0.72, side, -0.3, [1, 1, 1]);
    }
  }
}
type Size = readonly [number, number, number];
const PLANK = new BoxGeometry(1, 1, 1);
const POST = new CylinderGeometry(0.06, 0.07, 1, 5);

/** An arch of rocks with a light in it that looks down the road. */
function gate(to: Builder, map: GameMap, at: Hex, next: Hex): void {
  const { x, z } = toWorld(at.q, at.r);
  const ahead = toWorld(next.q, next.r);
  const y = surfaceAt(map, at);
  // It stands across its road, turned a little to the player: from the side it would be a pole.
  const across = Math.atan((ahead.x - x) / (ahead.z - z || 0.001));
  const turn = across * 0.5;
  const behind = -0.25 * Math.sign(ahead.z - z || 1);
  const place = (side: number, along: number) => ({
    x: x + Math.cos(turn) * side + Math.sin(turn) * along,
    z: z - Math.sin(turn) * side + Math.cos(turn) * along,
  });
  for (let i = 0; i <= 8; i++) {
    const angle = (Math.PI * i) / 8;
    to.add(boulder(0.27 - Math.abs(i - 4) * 0.012), 'gate', {
      ...place(Math.cos(angle) * 0.78, behind),
      y: y + 0.06 + Math.sin(angle) * 1.35,
      turn: [i, i * 2, 0],
    });
  }
  // A disc has one face, and the road may lead away from the player.
  for (const back of [0, Math.PI]) {
    to.add(new CircleGeometry(0.64, 20), 'portal', {
      ...place(0, behind + (back ? -0.05 : 0.05)),
      y: y + 0.66,
      turn: [0, turn + back, 0],
      size: [1, 1.55, 1],
      glow: 'portal',
    });
  }
}

function keep(to: Builder, map: GameMap, pieces: Pieces, far: boolean): void {
  const { x, z } = toWorld(map.keep.q, map.keep.r);
  const y = surfaceAt(map, map.keep);
  to.add(cylinder(0.92, 0.98, 0.16, 6), 'stoneDark', { x, y: y + 0.06, z });
  to.put(pieces.get('castle', far), { x, y: y + 0.1, z, size: 0.84 });
  for (const [side, up] of [
    [-0.42, 1.1],
    [0.42, 1.1],
    [0, 2.2],
  ] as const)
    to.add(new BoxGeometry(0.13, 0.22, 0.05), 'gold', { x: x + side, y: y + up, z: z + 0.64, glow: 'lantern' });
}
