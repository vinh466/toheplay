// One island of the campaign: the land itself as it is played, in its season and at its hour, seen from the sea. It has
// a scene and a light of its own, for beside one by day may lie one by night. It is made in parts, for it takes a phone
// longer than a picture may; what the graphics card holds of it goes when the sea closes, and is there again with the
// next picture.
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  type DataTexture,
  Mesh,
  Scene,
  ShaderMaterial,
} from 'three';
import type { State } from '../../rules/game.ts';
import { type Hex, hexKey } from '../../rules/hex.ts';
import type { Hour, Level, Season } from '../../rules/level.ts';
import type { Cell, GameMap } from '../../rules/map.ts';
import { type Bounds, boundsOf, TILT } from './camera.ts';
import { hourOf, LIGHTS } from './hours.ts';
import { layGround, layPlaces, type Scenery } from './land.ts';
import { createLight, noNight } from './lightmap.ts';
import { createMaterials } from './materials.ts';
import { createPalette } from './paints.ts';
import type { Pieces } from './pieces.ts';
import { surfaceAt, toWorld } from './place.ts';
import { type Builder, ball, builder, chance, cylinder } from './shapes.ts';
import { createSky, type Sky } from './sky.ts';
import { atOnce, type Steps } from './steps.ts';
import { createWater, DEEP, findShore, layShore, type Shore, SOFT, type Water } from './water.ts';

type Land = Pick<Level, 'map' | 'look' | 'waves'>;

export interface Isle {
  readonly scene: Scene;
  readonly bounds: Bounds;
  readonly hour: Hour;
  /** All of it is made. */
  readonly isReady: boolean;
  /** Makes one more part of it. */
  step(): void;
  finish(): void;
  /** Before each picture: whether it lies in mist, and how far that has drifted, in seconds. */
  wear(isMisty: boolean, time: number): void;
  /** The graphics card has forgotten: its next picture draws the shadows again. */
  castAgain(): void;
  /** Gives back what the graphics card holds. What it was made of stays, so it need not be made again. */
  rest(): void;
  dispose(): void;
}

/** The sea far out at an hour: lighter than around a land in play, for here it is all one sees between them. */
const OPEN_SEA = new Color('#2a6a90');
export const seaAt = (hour: Hour): Color => OPEN_SEA.clone().lerp(LIGHTS[hour].sky, 0.6);

/** The hour in which one waits for most of its waves; the first of two that have as many. */
export function mainHour({ look, waves }: Pick<Land, 'look' | 'waves'>): Hour {
  const count = new Map<Hour, number>();
  waves.forEach((_, i) => {
    const hour = hourOf(look, i);
    count.set(hour, (count.get(hour) ?? 0) + 1);
  });
  return [...count].reduce((most, one) => (one[1] > most[1] ? one : most))[0];
}

/** A whole land as one shape, for one who sees it from the sea. Without a map it is wild: nobody holds a keep there. */
export function* landFromAfar(scenery: Scenery, map: GameMap | undefined, pieces: Pieces): Steps<Builder> {
  const far = builder();
  yield* layGround(map?.roads ?? [], scenery, pieces, () => ({ far }));
  if (map) layPlaces(map, pieces, () => ({ far }));
  return far;
}

/** The way to the shore, more coarsely than around a land in play: room around it, and dots for each unit of length. */
const AFAR = { pad: 6, each: 2 } as const;

/** By night a lantern stands at every so many cells of its roads. */
const EACH_LANTERN = 7;
export function lanternsOf({ roads }: GameMap): Hex[] {
  const all = roads.flatMap(({ cells }) =>
    cells.filter((_, i) => i % EACH_LANTERN === 3 && i < cells.length - EACH_LANTERN / 2),
  );
  return [...new Map(all.map((cell) => [hexKey(cell), cell])).values()];
}
/** What the light of the rules takes one for: the least of those that light. */
export const burning = ({ q, r }: Hex): State['towers'][number] => ({
  ...{ q, r, kind: 'lamp', level: 0, player: 0, spent: 0, cooldown: 0 },
});

/** An island is as large as another on the glass: so few dots are enough for its shadows. */
const SHADOW_DOTS = 512;
/** What lies in mist has so much of the mist's colour; and of the mist over the land itself there is so much. By day it
 * would take the land's colours away, which are what makes one curious. */
const PALE: Readonly<Record<Hour, number>> = { day: 0, dusk: 0, night: 0.1 };
const OVER_LAND: Readonly<Record<Hour, number>> = { day: 0.6, dusk: 0.6, night: 1 };
const WHITE = new Color('#ffffff');
const mistAt = (hour: Hour): Color => LIGHTS[hour].shallow.clone().lerp(WHITE, hour === 'night' ? 0.25 : 0.4);

/**
 * How high the mist lies, and how thick: some thin layers look like a deep one. The lowest and thickest is on the water
 * alone, and hills and trees stand out of the others.
 */
const LAYERS = [
  [-0.12, 1],
  [0.02, 0.42],
  [0.5, 0.36],
  [1.1, 0.36],
] as const;
/** All of them as one shape, the lowest first. */
function mistShape({ left, top, wide, high, each }: Shore): BufferGeometry {
  const [right, bottom] = [left + wide / each, top + high / each];
  const shape = new BufferGeometry();
  const places = LAYERS.flatMap(([y]) => [left, y, top, left, y, bottom, right, y, top, right, y, bottom]);
  shape.setAttribute('position', new BufferAttribute(new Float32Array(places), 3));
  shape.setAttribute(
    'strength',
    new BufferAttribute(new Float32Array(LAYERS.flatMap(([, strength]) => Array(4).fill(strength))), 1),
  );
  shape.setIndex(LAYERS.flatMap((_, i) => [0, 1, 2, 2, 1, 3].map((corner) => i * 4 + corner)));
  return shape;
}
/**
 * A bank of cloud, wide and round, thickest by the shore and on the side one looks from. `drift`: how far it went, and
 * `seed` where this island's begins.
 */
const mistOf = (hour: Hour, seed: number, { shore, area }: Pick<ReturnType<typeof layShore>, 'shore' | 'area'>) =>
  new ShaderMaterial({
    ...{ transparent: true, depthWrite: false },
    uniforms: {
      ...{ shore, area, pale: { value: mistAt(hour) }, land: { value: OVER_LAND[hour] } },
      ...{ drift: { value: 0 }, seed: { value: seed } },
    },
    vertexShader: `attribute float strength;
varying vec3 vSpot;
varying float strength_;
void main() {
  vSpot = position;
  strength_ = strength;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
    fragmentShader: `uniform sampler2D shore;
uniform vec4 area;
uniform vec3 pale;
uniform float land;
uniform float drift;
uniform float seed;
varying vec3 vSpot;
varying float strength_;
${SOFT}
void main() {
  vec2 part = (vSpot.xz - area.xy) * area.zw;
  float away = texture2D(shore, part).r * ${DEEP}.0;
  vec2 p = vSpot.xz * 0.15 + seed + vSpot.y * 2.0;
  float cloud = soft(p + vec2(drift * 0.08, 0.0)) * 0.6 + soft(p * 2.3 + vec2(drift * 0.15, drift * 0.03)) * 0.28 + soft(p * 5.3) * 0.12;
  vec2 edge = smoothstep(0.0, 0.14, part) * smoothstep(0.0, 0.14, 1.0 - part);
  float round_ = edge.x * edge.y * (1.0 - smoothstep(0.55, 1.05, length((part - 0.5) * 2.0) + (0.5 - cloud) * 0.5));
  float coast = 1.0 - smoothstep(0.0, 3.6, away);
  float thick = smoothstep(0.4, 0.9, cloud + coast * 0.2 + smoothstep(0.1, 0.9, part.y) * 0.22);
  gl_FragColor = vec4(pale, 0.66 * strength_ * (strength_ < 0.9 ? land : 1.0) * round_ * thick);
#include <colorspace_fragment>
}`,
  });

/** What a lantern gives to the air around it, as one shape for all of an island: a round light that looks at the player. */
const HALO = 1.9;
export function haloShape(
  spots: readonly { readonly x: number; readonly y: number; readonly z: number }[],
): BufferGeometry {
  const [up, back] = [Math.sin(TILT), Math.cos(TILT)];
  const corners = [-1, 1].flatMap((down) => [-1, 1].map((right) => [right * HALO, down * HALO] as const));
  const shape = new BufferGeometry();
  const places = spots.flatMap(({ x, y, z }) =>
    corners.flatMap(([right, down]) => [x + right, y - down * back, z + down * up]),
  );
  shape.setAttribute('position', new BufferAttribute(new Float32Array(places), 3));
  const ways = spots.flatMap(() => corners.flatMap(([right, down]) => [right / HALO, down / HALO]));
  shape.setAttribute('uv', new BufferAttribute(new Float32Array(ways), 2));
  shape.setIndex(spots.flatMap((_, i) => [0, 2, 1, 1, 2, 3].map((corner) => i * 4 + corner)));
  return shape;
}
export const haloOf = () =>
  new ShaderMaterial({
    ...{ transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending },
    uniforms: { flame: { value: new Color('#ffae4a') } },
    vertexShader: `varying vec2 vWay;
void main() {
  vWay = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
    fragmentShader: `uniform vec3 flame;
varying vec2 vWay;
void main() {
  float away = dot(vWay, vWay);
  gl_FragColor = vec4(flame, (exp(-away * 5.0) * 0.42 + exp(-away * 60.0) * 0.6) * (1.0 - smoothstep(0.6, 1.0, away)));
#include <colorspace_fragment>
}`,
  });

/** `changed`: it looks another way now, for the light of the night has come. */
export function createIsle(land: Land, pieces: Pieces, isFine: () => boolean, changed: () => void): Isle {
  const { map, look } = land;
  const hour = mainHour(land);
  return makeIsle({ map, scenery: map, hour, season: look.season, bounds: boundsOf(map) }, pieces, isFine, changed);
}

/** Where the sea goes on: land that is still to come, small and wild, with one light on it. */
export function createFartherIsle(pieces: Pieces, isFine: () => boolean, changed: () => void): Isle {
  const cells: Cell[] = [];
  const size = 4;
  for (let q = -size; q <= size; q++)
    for (let r = Math.max(-size, -q - size); r <= Math.min(size, size - q); r++) {
      const far = Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));
      if (far === size && chance(q, r, 7) < 0.45) continue;
      const height = far < 2 ? 2 : far < 3 && chance(q, r, 8) < 0.6 ? 1 : 0;
      const roll = chance(q, r, 9);
      const ground = q === 0 && r === 0 ? 'grass' : roll < 0.5 ? 'tree' : roll < 0.62 ? 'rock' : 'grass';
      cells.push({ q, r, height, ground, river: 0, bridge: false });
    }
  const scenery: Scenery = { cells, byKey: new Map(cells.map((cell) => [hexKey(cell), cell])) };
  const bounds = boundsOf(scenery);
  return makeIsle({ map: undefined, scenery, hour: 'dusk', season: 'green', bounds }, pieces, isFine, changed);
}

interface Made {
  readonly map: GameMap | undefined;
  readonly scenery: Scenery;
  readonly hour: Hour;
  readonly season: Season;
  readonly bounds: Bounds;
}

/** Lets a picture of colours pale. */
function fade(image: DataTexture, { r, g, b }: Color, share: number): void {
  const dots = image.image.data as Uint8Array;
  for (let i = 0; i < dots.length; i += 4)
    for (const [k, to] of [r, g, b].entries()) dots[i + k] = (dots[i + k] as number) * (1 - share) + to * 255 * share;
  image.needsUpdate = true;
}

function makeIsle(of: Made, pieces: Pieces, isFine: () => boolean, changed: () => void): Isle {
  const { map, scenery, hour, season, bounds } = of;
  const scene = new Scene();
  const lamps = { value: 1 };
  const palette = createPalette();
  const light =
    map && hour === 'night'
      ? createLight(map, bounds, ({ darken, shine }) => {
          materials.showNight(darken);
          water?.showNight(shine);
        })
      : undefined;
  const night = light?.night ?? noNight();
  const materials = createMaterials(palette, lamps, night);
  const lanterns = !map ? [{ q: 0, r: 0 }] : light ? lanternsOf(map) : [];
  let isMisty = false;
  let water: Water | undefined;
  let laid: ReturnType<typeof layShore> | undefined;
  let mist: Mesh<BufferGeometry, ShaderMaterial> | undefined;
  let halo: Mesh<BufferGeometry, ShaderMaterial> | undefined;
  let sky: Sky | undefined;
  let hasShadows = false;

  function paint(): void {
    palette.paint(hour, hour, 1, season);
    if (isMisty) fade(palette.image, mistAt(hour).convertLinearToSRGB(), PALE[hour]);
  }
  /** Its sun, which goes with all else that the graphics card holds. */
  function wake(): void {
    const isShaded = isFine();
    // The player may choose another picture while it waits. Told only then, for its shadows are drawn anew with it.
    if (sky && isShaded !== hasShadows) sky.setShadows(isShaded);
    hasShadows = isShaded;
    if (sky) return;
    sky = createSky(scene, bounds, lamps, () => {}, SHADOW_DOTS);
    sky.setShadows(hasShadows);
    sky.setHour(hour);
    // The sea is one for all of them, and drawn before.
    scene.background = null;
    const { middle, reach } = bounds;
    sky.cover(middle.x, middle.z, reach, reach);
    // Without the file it is only dark, and no worse for it. It is asked again the next time.
    if (light && !night.litMap.value)
      void light.load().then(() => {
        light.show(lanterns.map(burning));
        changed();
      });
  }

  function* make(): Steps {
    const shapes = yield* landFromAfar(scenery, map, pieces);
    const flames = lanterns.map((at) => {
      const { x, z } = toWorld(at.q, at.r);
      // Beside the road, and larger than one would build it, for it is seen from far.
      const foot = { x: x + 0.62, y: surfaceAt(scenery, at), z: z + 0.1 };
      const flame = { ...foot, y: foot.y + 1.15 };
      shapes.add(cylinder(0.07, 0.09, 1.1, 5), 'wood', { ...foot, y: foot.y + 0.5 });
      shapes.add(ball(0.24, 8), 'gold', { ...flame, glow: 'lantern' });
      return flame;
    });
    yield;
    const land = new Mesh(shapes.build(), materials.ground.material);
    land.castShadow = land.receiveShadow = true;
    scene.add(land);
    yield;
    land.geometry.computeBoundingSphere();
    yield;
    const shore = yield* findShore(scenery, pieces, bounds, AFAR);
    laid = layShore(shore);
    water = createWater(scene, laid, night, true);
    water.paint({ ...LIGHTS[hour], sky: seaAt(hour) });
    night.dark.value = LIGHTS[hour].dark;
    mist = new Mesh(mistShape(shore), mistOf(hour, bounds.reach % 7, laid));
    // It lies on the water, so it comes after it.
    mist.renderOrder = 1;
    mist.visible = isMisty;
    scene.add(mist);
    // Seen through the mist too.
    halo = new Mesh(haloShape(flames), haloOf());
    halo.renderOrder = 2;
    if (flames.length > 0) scene.add(halo);
    yield;
    paint();
    wake();
  }
  let steps: Steps | undefined = make();

  return {
    ...{ scene, bounds, hour },
    get isReady() {
      return steps === undefined;
    },
    step() {
      if (steps?.next().done) steps = undefined;
    },
    finish() {
      if (steps) atOnce(steps);
      steps = undefined;
    },
    wear(next, time) {
      wake();
      if (!mist) return;
      (mist.material.uniforms.drift as { value: number }).value = time;
      if (next === isMisty) return;
      mist.visible = isMisty = next;
      paint();
    },
    castAgain: () => sky?.castAgain(),
    rest() {
      sky?.dispose();
      sky = undefined;
      for (const one of scene.children) if (one instanceof Mesh) one.geometry.dispose();
      for (const image of [palette.image, palette.byDay, night.litMap.value, laid?.shore.value]) image?.dispose();
    },
    dispose() {
      this.rest();
      water?.dispose();
      mist?.material.dispose();
      halo?.material.dispose();
      materials.dispose();
      light?.dispose();
      palette.dispose();
    },
  };
}

/** Only so many to each side of the chosen one are made, and so many are kept. */
export const MADE = 3;
const KEPT = 7;
/** The places of a road of so many that are no farther than this from one of them, the nearest first. */
export const around = (at: number, count: number, reach: number): number[] =>
  [...Array(count).keys()]
    .filter((index) => Math.abs(index - at) <= reach)
    .toSorted((a, b) => Math.abs(a - at) - Math.abs(b - at));

/** The islands that were made. They outlive the sea, for one comes back to it after every level. */
export interface Stock {
  of(land: Land): Isle;
  farther(): Isle;
  /** Makes ready those around one of a road of islands, the nearest first, for so long or for one step; says whether one
   * more is ready now. Those far from it go. */
  makeReady(road: readonly Land[], at: number, forMs: number): boolean;
  /** Those around one of a road of islands, the nearest first, are made: nothing until all of them are. */
  ready(road: readonly Land[], at: number): readonly Isle[] | undefined;
  /** The graphics card has forgotten what it held. */
  castAgain(): void;
  /** The sea closes: the graphics card is another's. */
  rest(): void;
}
export interface StockOf {
  /** The best shapes there are by now. */
  pieces(): Pieces;
  /** Whether things throw shadows. */
  isFine(): boolean;
  /** One of them looks another way now. */
  changed(): void;
}

export function createStock({ pieces, isFine, changed }: StockOf): Stock {
  const made = new Map<Land | 'farther', Isle>();
  let shapes: Pieces['get'] | undefined;
  function find(which: Land | 'farther', make: (from: Pieces) => Isle): Isle {
    const from = pieces();
    // Better ones came: what is of plain shapes is made again.
    if (from.get !== shapes) letGo(() => true);
    shapes = from.get;
    const isle = made.get(which) ?? make(from);
    made.set(which, isle);
    return isle;
  }
  function letGo(which: (one: Land | 'farther') => boolean): void {
    for (const [land, isle] of made) {
      if (!which(land)) continue;
      isle.dispose();
      made.delete(land);
    }
  }
  const of = (land: Land) => find(land, (from) => createIsle(land, from, isFine, changed));
  const farther = () => find('farther', (from) => createFartherIsle(from, isFine, changed));
  const nearTo = (road: readonly Land[], at: number): Isle[] =>
    around(at, road.length + 1, MADE).map((index) => {
      const land = road[index];
      return land ? of(land) : farther();
    });
  return {
    ...{ of, farther },
    ready(road, at) {
      const near = nearTo(road, at);
      return near.every((isle) => isle.isReady) ? near : undefined;
    },
    makeReady(road, at, forMs) {
      const near = nearTo(road, at);
      if (near.every((isle) => isle.isReady)) return false;
      const kept = new Set<Land | 'farther'>(['farther', ...road.slice(Math.max(0, at - KEPT), at + KEPT + 1)]);
      letGo((one) => !kept.has(one));
      const until = performance.now() + forMs;
      let isMore = false;
      do {
        const next = near.find((isle) => !isle.isReady);
        if (!next) break;
        next.step();
        isMore ||= next.isReady;
      } while (performance.now() < until);
      return isMore;
    },
    castAgain() {
      for (const isle of made.values()) isle.castAgain();
    },
    rest() {
      for (const isle of made.values()) isle.rest();
    },
  };
}
