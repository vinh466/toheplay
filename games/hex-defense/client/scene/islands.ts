// The islands of the campaign in one sea, each a small likeness made of its own cells. It has the renderer to itself while
// it is open, and `dispose` gives back all it made. Few draws, whatever there is to see: every kind of thing is one mesh
// for all islands together.
import {
  type BufferGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  HemisphereLight,
  InstancedMesh,
  type Material,
  MathUtils,
  Matrix4,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Scene,
  Vector3,
  type WebGLRenderer,
} from 'three';
import { LAMPS } from '../../content/lamps.ts';
import { DIRECTIONS, hexKey } from '../../rules/hex.ts';
import type { Season } from '../../rules/level.ts';
import type { GameMap } from '../../rules/map.ts';
import {
  type Bounds,
  boundsOf,
  createCamera,
  leaveRoom,
  lookAt,
  type Room,
  seenAt,
  TILT,
  type View,
} from './camera.ts';
import { LIGHTS } from './hours.ts';
import { SEA, SQRT3, surfaceAt, toWorld } from './place.ts';

export interface Shore {
  readonly map: GameMap;
  readonly season: Season;
  readonly isOpen: boolean;
  /** How many of its lamps are lit. */
  readonly lit: number;
}
export interface Islands {
  /** It is on its way somewhere: another picture is needed. */
  readonly busy: boolean;
  /** `isUpright`: the way goes up the glass, else to the right. */
  resize(width: number, height: number, room: Room, unit: number, isUpright: boolean): void;
  /** Goes softly to an island. */
  goTo(index: number): void;
  /** A finger moves the sea by so many points of the page. */
  drag(right: number, down: number): void;
  /** Which island is nearest to where the view would come to rest, at this speed in points a millisecond. */
  nearest(speedRight: number, speedDown: number): number;
  /** The island under a point of the picture. */
  under(x: number, y: number): number | undefined;
  /** The view goes down to an island; `done` is told once, when it is there. */
  dive(index: number, done: () => void): void;
  /** Where each one's name belongs, in the page's points, and then where the way goes on after the last. */
  places(): { readonly x: number; readonly y: number }[];
  draw(now: number): void;
  /** Draws it as it is: nothing moves on, and no way comes to its end. */
  show(): void;
  dispose(): void;
}

/** How wide each island is, whatever its land, so that a small one is no smaller to the finger. */
const ACROSS = 6.4;
/** From one to the next: along the way, and to the side in turn. Upright the way goes up, else to the right. */
const UPRIGHT = { along: 6.3, aside: 2.55 } as const;
const SIDEWAYS = { along: 6.9, aside: 1.5 } as const;
/** How much of the free glass one island takes: across and down, upright and lying. Its neighbours are to be seen too. */
const SHARE = { upright: [0.47, 0.47], lying: [0.36, 0.66] } as const;
const DIVE_MS = 620;
/** The view covers this much of what is left in so many milliseconds. */
const FOLLOWS_MS = 190;
/** A finger that lets go at speed still carries the sea so far, but never by more than from one island to the next. */
const CARRY_MS = 220;

const colours = (names: Readonly<Record<string, string>>) =>
  Object.fromEntries(Object.entries(names).map(([name, value]) => [name, new Color(value)])) as Record<string, Color>;
/** The seasons as in the land itself, in the few tones that are left at this size. */
const GRASS: Readonly<Record<Season, readonly Color[]>> = {
  green: [new Color('#7cc46a'), new Color('#8bd077'), new Color('#70b862')],
  autumn: [new Color('#dfa24f'), new Color('#e8b15f'), new Color('#cf9145')],
  snow: [new Color('#e4eef6'), new Color('#f2f8fc'), new Color('#d6e3ee')],
};
const TREES: Readonly<Record<Season, Color>> = {
  green: new Color('#3f8f56'),
  autumn: new Color('#b8562f'),
  snow: new Color('#6f97a5'),
};
const OWN = colours({
  road: '#ecd6a4',
  river: '#57bfe0',
  rock: '#a49fb4',
  wall: '#f3ecdf',
  roof: '#4f6fd0',
  buoy: '#ffffff',
  flame: '#ffc53d',
});
/** What is closed lies in mist: there is no colour of its own in it, only lighter and darker water. */
const MIST = [new Color('#2c7288'), new Color('#b9dbe2')] as const;

/** Where the islands lie around the way, in the order of the campaign. */
const placeOf = (index: number, isUpright: boolean) => {
  const { along, aside } = isUpright ? UPRIGHT : SIDEWAYS;
  const side = index % 2 === 0 ? -aside : aside;
  return isUpright ? { x: side, z: -index * along } : { x: index * along, z: side };
};

export function createIslands(
  renderer: WebGLRenderer,
  shores: readonly Shore[],
  { calm, onSky }: { readonly calm: boolean; onSky(colour: string): void },
): Islands {
  const scene = new Scene();
  const camera = createCamera();
  /** Another one to find places with, which sees only what the HUD leaves free. */
  const scout = createCamera();
  const light = LIGHTS.day;
  scene.background = light.sky;
  onSky(`#${light.sky.getHexString()}`);
  const sun = new DirectionalLight(light.sun, light.sunPower);
  sun.position.set(-3, 6, 3.4);
  scene.add(sun, new HemisphereLight(light.above, light.below, light.fillPower));

  const plain = new MeshLambertMaterial();
  const bright = new MeshBasicMaterial();
  const materials: Material[] = [plain, bright];
  const geometries: BufferGeometry[] = [];
  const meshes: InstancedMesh[] = [];

  const lands = shores.map(({ map }) => {
    const { left, right, top, bottom, middle } = boundsOf(map);
    return { middle, size: ACROSS / Math.max(right - left, (bottom - top) * 0.92) };
  });
  /** Things of one kind, on all islands: `put` is told where in the measures of its own land. */
  interface Kind {
    readonly mesh: InstancedMesh;
    readonly at: { island: number; x: number; y: number; z: number; wide: number; high: number }[];
  }
  const kinds: Kind[] = [];
  function kind(
    geometry: BufferGeometry,
    material: Material,
    list: { spot: Kind['at'][number]; colour: Color }[],
  ): void {
    geometries.push(geometry);
    if (list.length === 0) return;
    const mesh = new InstancedMesh(geometry, material, list.length);
    list.forEach(({ colour }, i) => {
      mesh.setColorAt(i, colour);
    });
    // The whole way is one mesh, and most of it is in sight or nothing is.
    mesh.frustumCulled = false;
    scene.add(mesh);
    meshes.push(mesh);
    kinds.push({ mesh, at: list.map(({ spot }) => spot) });
  }

  const misty = (colour: Color, isOpen: boolean): Color => {
    if (isOpen) return colour;
    const { r, g, b } = colour;
    return MIST[0].clone().lerp(MIST[1], Math.sqrt(0.21 * r + 0.72 * g + 0.07 * b) * 0.8);
  };
  type Listed = Parameters<typeof kind>[2];
  const cells: Listed = [];
  const trees: Listed = [];
  const walls: Listed = [];
  const roofs: Listed = [];
  const shallows: Listed = [];
  const foams: Listed = [];
  const flames: Listed = [];
  shores.forEach(({ map, season, isOpen, lit }, island) => {
    const tones = GRASS[season];
    for (const cell of map.cells) {
      const { x, z } = toWorld(cell.q, cell.r);
      const y = surfaceAt(map, cell);
      const { ground } = cell;
      const own =
        ground === 'road' ? OWN.road : ground === 'river' ? OWN.river : ground === 'rock' ? OWN.rock : undefined;
      const grass = tones[(cell.q * 7 + cell.r * 13) % 3 === 0 ? 1 : (cell.q + cell.r) % 2 === 0 ? 0 : 2] as Color;
      cells.push({ spot: { island, x, y, z, wide: 0.99, high: y - SEA + 0.35 }, colour: misty(own ?? grass, isOpen) });
      if (ground === 'tree')
        trees.push({ spot: { island, x, y, z, wide: 0.78, high: 1.5 }, colour: misty(TREES[season], isOpen) });
      const isCoast = DIRECTIONS.some(({ q, r }) => !map.byKey.has(hexKey({ q: cell.q + q, r: cell.r + r })));
      if (!isCoast) continue;
      shallows.push({ spot: { island, x, y: SEA - 0.3, z, wide: 2.5, high: 1 }, colour: misty(light.shallow, isOpen) });
      foams.push({ spot: { island, x, y: SEA - 0.2, z, wide: 1.4, high: 1 }, colour: misty(light.foam, isOpen) });
    }
    const { x, z } = toWorld(map.keep.q, map.keep.r);
    const y = surfaceAt(map, map.keep);
    // The keep is as large on every island, for by it one knows them as places to hold.
    const large = 1 / (lands[island]?.size ?? 1);
    walls.push({
      spot: { island, x, y, z, wide: 0.42 * large, high: 0.72 * large },
      colour: misty(OWN.wall as Color, isOpen),
    });
    roofs.push({
      spot: { island, x, y: y + 0.72 * large, z, wide: 0.56 * large, high: 0.62 * large },
      colour: misty(OWN.roof as Color, isOpen),
    });
    for (let i = 0; i < lit; i++) {
      const aside = (i - (LAMPS.length - 1) / 2) * 1.6 * large;
      flames.push({
        spot: { island, x: x + aside, y: y + 0.35 * large, z: z + 0.3 * large, wide: 0.25 * large, high: 0.62 * large },
        colour: OWN.flame as Color,
      });
    }
  });

  /** Six sides and a lid, its top at 0 and its foot at -1; nobody sees it from below. */
  const prism = () => {
    const made = new CylinderGeometry(1, 1, 1, 6).translate(0, -0.5, 0);
    made.setDrawRange(0, 12 * 3 + 6 * 3);
    return made;
  };
  // Flat ones, one on the other: the wider the lower.
  const flat = () => new CircleGeometry(1, 6, Math.PI / 6).rotateX(-Math.PI / 2);
  kind(flat(), bright, shallows);
  kind(flat(), bright, foams);
  kind(prism(), plain, cells);
  kind(new ConeGeometry(1, 1, 6).translate(0, 0.5, 0), plain, trees);
  kind(new CylinderGeometry(0.86, 1, 1, 8).translate(0, 0.5, 0), plain, walls);
  kind(new ConeGeometry(1, 1, 8).translate(0, 0.5, 0), plain, roofs);
  kind(new ConeGeometry(1, 1, 8).translate(0, 0.5, 0), bright, flames);
  // The way from one to the next, and a last piece that leads on: stones in the water.
  const STONES = 5;
  const stoneGeometry = flat();
  geometries.push(stoneGeometry);
  const stones = new InstancedMesh(stoneGeometry, bright, shores.length * STONES);
  stones.frustumCulled = false;
  scene.add(stones);
  meshes.push(stones);
  shores.forEach((_, i) => {
    const isOpen = shores[i + 1]?.isOpen === true;
    for (let n = 0; n < STONES; n++) stones.setColorAt(i * STONES + n, misty(OWN.buoy as Color, isOpen));
  });

  let isUpright = true;
  let [width, height, unit] = [1, 1, 1];
  let room: Room = { top: 0, right: 0, bottom: 0, left: 0 };
  let picked = 0;
  let target: View = { x: 0, z: 0, cell: 50 };
  let view = target;
  let drawn: View | undefined;
  let last = 0;
  let diving: { readonly index: number; readonly from: View; since: number; readonly done: () => void } | undefined;

  const freeWidth = () => width - room.left - room.right;
  const freeHeight = () => height - room.top - room.bottom;
  /** Points of the page for one of the picture's lengths. */
  const scale = (cell: number) => cell / SQRT3;
  const cellFor = () => {
    const [across, down] = SHARE[isUpright ? 'upright' : 'lying'];
    const wide = Math.min(freeWidth() * across, freeHeight() * down, 250 * unit);
    return (wide / ACROSS) * SQRT3;
  };
  /** Where the view rests for an island: the way stays in the middle, for its neighbours are to be seen too. */
  const restFor = (index: number): View => {
    const { x, z } = placeOf(index, isUpright);
    return isUpright ? { x: x * 0.3, z: z + 2.5, cell: cellFor() } : { x, z: z * 0.3 + 0.4, cell: cellFor() };
  };
  const bounds = (): Bounds => {
    const long = shores.length * (isUpright ? UPRIGHT.along : SIDEWAYS.along) + 4 * ACROSS;
    return { ...boundsNone, reach: long };
  };

  const matrix = new Matrix4();
  function arrange(): void {
    for (const { mesh, at } of kinds) {
      at.forEach(({ island, x, y, z, wide, high }, i) => {
        const { middle, size } = lands[island] ?? { middle: new Vector3(), size: 1 };
        const place = placeOf(island, isUpright);
        matrix.makeScale(wide * size, high * size, wide * size);
        matrix.setPosition(place.x + (x - middle.x) * size, y * size, place.z + (z - middle.z) * size);
        mesh.setMatrixAt(i, matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
    shores.forEach((_, i) => {
      const [from, to] = [placeOf(i, isUpright), placeOf(i + 1, isUpright)];
      for (let n = 0; n < STONES; n++) {
        // Only between their shores.
        const part = 0.36 + (0.28 * (n + 0.5)) / STONES;
        const bend = Math.sin(part * Math.PI) * 0.5;
        matrix.makeScale(0.11, 1, 0.11);
        matrix.setPosition(from.x + (to.x - from.x) * part + bend, SEA, from.z + (to.z - from.z) * part);
        stones.setMatrixAt(i * STONES + n, matrix);
      }
    });
    stones.instanceMatrix.needsUpdate = true;
  }

  const aim = (which: typeof camera, at: View) => lookAt(which, at, freeHeight(), bounds());
  function show(): void {
    aim(camera, view);
    renderer.render(scene, camera);
    drawn = view;
  }
  const seen = (x: number, y: number, z: number) => seenAt(scout, new Vector3(x, y, z), width, height, room);
  const held = (at: View): View => {
    const end = placeOf(shores.length - 1, isUpright);
    return isUpright
      ? { ...at, x: MathUtils.clamp(at.x, -2, 2), z: MathUtils.clamp(at.z, end.z - 1.5, 2) }
      : { ...at, x: MathUtils.clamp(at.x, -2, end.x + 2), z: MathUtils.clamp(at.z, -1, 1.5) };
  };
  const nearestTo = ({ x, z }: View): number => {
    const far = (index: number) => {
      const place = restFor(index);
      return Math.hypot(place.x - x, place.z - z);
    };
    return shores.reduce((best, _, i) => (far(i) < far(best) ? i : best), 0);
  };
  const moved = (from: View, right: number, down: number): View =>
    held({ ...from, x: from.x - right / scale(from.cell), z: from.z - down / scale(from.cell) / Math.sin(TILT) });

  return {
    get busy() {
      return drawn !== view || view !== target || diving !== undefined;
    },
    resize(nextWidth, nextHeight, nextRoom, nextUnit, nextUpright) {
      [width, height, room, unit] = [nextWidth, nextHeight, nextRoom, nextUnit];
      leaveRoom(camera, width, height, room);
      scout.aspect = freeWidth() / freeHeight();
      const isTurned = nextUpright !== isUpright;
      isUpright = nextUpright;
      if (drawn === undefined || isTurned) arrange();
      target = restFor(picked);
      view = target;
      drawn = undefined;
    },
    goTo(index) {
      picked = index;
      target = restFor(index);
      if (calm || drawn === undefined) view = target;
    },
    drag(right, down) {
      target = moved(view, right, down);
      view = target;
    },
    nearest(right, down) {
      const most = (isUpright ? UPRIGHT : SIDEWAYS).along * scale(view.cell);
      const carry = Math.min(CARRY_MS, most / Math.max(Math.hypot(right, down), 1e-6));
      return nearestTo(moved(view, right * carry, down * carry));
    },
    under(x, y) {
      aim(scout, view);
      let best: { index: number; off: number } | undefined;
      shores.forEach((_, index) => {
        const place = placeOf(index, isUpright);
        const at = seen(place.x, 0.2, place.z);
        const off = Math.hypot(at.x - x, (at.y - y) / Math.sin(TILT)) / scale(view.cell);
        if (off < ACROSS * 0.56 && (!best || off < best.off)) best = { index, off };
      });
      return best?.index;
    },
    dive(index, done) {
      if (diving) return;
      if (calm) done();
      else diving = { index, from: view, since: 0, done };
    },
    places() {
      aim(scout, view);
      return [...shores, undefined].map((shore, i) => {
        const { x, z } = placeOf(i, isUpright);
        // Under its near shore; the sea after the last has its words where an island would be.
        return shore ? seen(x, 0, z + (lands[i]?.size ?? 1) * lowOf(shore.map) + 0.35) : seen(x, 0, z + 1);
      });
    },
    draw(now) {
      const elapsed = Math.min(50, Math.max(0, now - last));
      last = now;
      if (diving) {
        if (diving.since === 0) diving.since = now;
        const share = Math.min(1, (now - diving.since) / DIVE_MS);
        const soft = share * share * (3 - 2 * share);
        const to = placeOf(diving.index, isUpright);
        const { from, done } = diving;
        view = {
          x: from.x + (to.x - from.x) * soft,
          z: from.z + (to.z - from.z) * soft,
          cell: from.cell * (1 + 2.4 * share * share),
        };
        target = view;
        if (share >= 1) {
          diving = undefined;
          done();
          return;
        }
      } else if (view !== target) {
        const part = 1 - Math.exp((-3 * elapsed) / FOLLOWS_MS);
        const [x, z, cell] = (['x', 'z', 'cell'] as const).map((of) => view[of] + (target[of] - view[of]) * part) as [
          number,
          number,
          number,
        ];
        const isThere = Math.hypot(target.x - x, target.z - z) < 0.004 && Math.abs(target.cell - cell) < 0.1;
        view = isThere ? target : { x, z, cell };
      }
      show();
    },
    show,
    dispose() {
      for (const mesh of meshes) mesh.dispose();
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
    },
  };
}

const boundsNone = { left: 0, right: 0, top: 0, bottom: 0, middle: new Vector3(), highest: 1 } as const;
/** How far its near shore is from its middle, in its own measure. */
function lowOf(map: GameMap): number {
  const { middle, bottom } = boundsOf(map);
  return bottom - middle.z;
}
