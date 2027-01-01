// The sea: one plane, pale by the shore and as dark as the sky far out, so it has no edge. How far each spot is from
// land is counted once, when a level opens. It is still: between waves nothing is drawn, so nothing may need to move.
import {
  type Color,
  DataTexture,
  LinearFilter,
  type Material,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  RedFormat,
  type Scene,
  Vector4,
} from 'three';
import type { Bounds } from './camera.ts';
import type { Light } from './hours.ts';
import type { Scenery } from './land.ts';
import type { Night } from './lightmap.ts';
import { NIGHT_HERE } from './materials.ts';
import type { Piece, Pieces } from './pieces.ts';
import { PACK_SIZE, SEA, SIXTH, toWorld } from './place.ts';
import { atOnce, type Steps } from './steps.ts';
import { besideOn, tileOf } from './tiles.ts';

/** Farther out than this, water is just deep. */
export const DEEP = 4;
/** A river is as deep as the shallows off a beach at its banks, so that its mouth has no edge; and no surf breaks in it. */
const RIVER = 1.15;
/** Room around the map for its islets, and for the last of them to have deep water around it; and dots for each unit of
 * length. */
export const NEAR = { pad: 22, each: 3 } as const;

export interface Shore {
  /** 0 at land, 255 at `DEEP` and beyond; rows from the top of the map down. */
  readonly dots: Uint8Array<ArrayBuffer>;
  readonly wide: number;
  readonly high: number;
  readonly left: number;
  readonly top: number;
  /** Dots for each unit of length. */
  readonly each: number;
}

type Spot = readonly [x: number, z: number];

/** Where a piece of the ground cuts the water, from the cell's middle, before it is turned. */
function waterline({ places, corners }: Piece): Spot[] {
  const level = SEA / PACK_SIZE;
  const spots = new Map<string, Spot>();
  for (let i = 0; i < corners.length; i++) {
    const [a, b] = [i, i % 3 === 2 ? i - 2 : i + 1].map((k) => (corners[k] as number) * 3) as [number, number];
    const [from, to] = [places[a + 1] as number, places[b + 1] as number];
    if (from === to || (from - level) * (to - level) > 0) continue;
    const part = (level - from) / (to - from);
    const between = (axis: number) => {
      const start = places[a + axis] as number;
      return (start + ((places[b + axis] as number) - start) * part) * PACK_SIZE;
    };
    const spot = [between(0), between(2)] as const;
    spots.set(spot.map((value) => value.toFixed(2)).join(), spot);
  }
  return [...spots.values()];
}

/** How far each dot of the sea is from the nearest land. */
export const shoreOf = (scenery: Scenery, pieces: Pieces, bounds: Bounds): Shore =>
  atOnce(findShore(scenery, pieces, bounds, NEAR));
/** So many cells are gone around at a step. */
const AT_A_STEP = 16;
/** The same in parts. */
export function* findShore(
  scenery: Scenery,
  pieces: Pieces,
  { left: from, right, top: above, bottom }: Bounds,
  { pad, each }: { readonly pad: number; readonly each: number },
): Steps<Shore> {
  const [left, top] = [from - pad, above - pad];
  const wide = Math.ceil((right + pad - left) * each);
  const high = Math.ceil((bottom + pad - top) * each);
  const away = new Float32Array(wide * high).fill(DEEP);
  const lines = new Map<string, Spot[]>();
  for (const [n, cell] of scenery.cells.entries()) {
    if (n % AT_A_STEP === AT_A_STEP - 1) yield;
    // Inland no water is seen but a river's.
    const isInland = [0, 1, 2, 3, 4, 5].every((side) => besideOn(scenery, cell, side)?.bridge === false);
    if (cell.bridge || (isInland && !cell.river)) continue;
    const least = cell.river ? RIVER : 0;
    const { name, turn } = tileOf(scenery, cell, 0, 0);
    const line = lines.get(name) ?? waterline(pieces.get(name));
    lines.set(name, line);
    const middle = toWorld(cell.q, cell.r);
    const [cos, sin] = [Math.cos(turn * SIXTH), Math.sin(turn * SIXTH)];
    for (const [along, across] of line) {
      const x = middle.x + along * cos - across * sin;
      const z = middle.z + along * sin + across * cos;
      const [column, row] = [(x - left) * each - 0.5, (z - top) * each - 0.5];
      const reach = DEEP * each;
      for (let j = Math.max(0, Math.ceil(row - reach)); j <= Math.min(high - 1, row + reach); j++) {
        for (let i = Math.max(0, Math.ceil(column - reach)); i <= Math.min(wide - 1, column + reach); i++) {
          const distance = least + Math.sqrt((i - column) ** 2 + (j - row) ** 2) / each;
          const at = j * wide + i;
          if (distance < (away[at] as number)) away[at] = distance;
        }
      }
    }
  }
  return { dots: Uint8Array.from(away, (distance) => (distance / DEEP) * 255), wide, high, left, top, each };
}

export interface Water {
  paint(light: Light): void;
  /** What lays lamplight on the sea is here (night.ts). */
  showNight(shine: Shine): void;
  dispose(): void;
}
type Shine = (shader: Parameters<Material['onBeforeCompile']>[0]) => void;

/** Uneven light and mist, for a shader's text: `soft` is a number from 0 to 1 that changes slowly from place to place. */
export const SOFT = `float random(vec2 p) { return fract(sin(dot(mod(p, 251.0), vec2(12.9898, 78.233))) * 43758.5453); }
float soft(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(random(i), random(i + vec2(1, 0)), f.x), mix(random(i + vec2(0, 1)), random(i + vec2(1, 1)), f.x), f.y);
}
`;

/** What a shader reads the way to the shore from, and a level piece of the sea as large as that. */
export function layShore({ dots, wide, high, left, top, each }: Shore) {
  const shore = new DataTexture(dots, wide, high, RedFormat);
  shore.minFilter = shore.magFilter = LinearFilter;
  // A row need not be a multiple of four.
  shore.unpackAlignment = 1;
  shore.needsUpdate = true;
  const [across, down] = [wide / each, high / each];
  const plane = new PlaneGeometry(across, down).rotateX(-Math.PI / 2);
  plane.translate(left + across / 2, SEA, top + down / 2);
  const area = new Vector4(left, top, 1 / across, 1 / down);
  return { shore: { value: shore }, area: { value: area }, plane };
}

/** `isAfar`: an island's own water, which is gone where its deep begins, for there is one sea around them all. Three
 * calls every other one OPAQUE. */
export function createWater(
  scene: Scene,
  { plane: shape, ...sea }: ReturnType<typeof layShore>,
  night: Night,
  isAfar = false,
): Water {
  const colours: Record<'deep' | 'shallow' | 'foam', { value: Color | undefined }> = {
    deep: { value: undefined },
    shallow: { value: undefined },
    foam: { value: undefined },
  };
  const material = new MeshBasicMaterial({ toneMapped: false, transparent: isAfar, depthWrite: !isAfar });
  let shine: Shine | undefined;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, colours, night, sea);
    shader.vertexShader = `varying vec2 vSpot;\n${shader.vertexShader}`.replace(
      '#include <project_vertex>',
      '#include <project_vertex>\nvSpot = (modelMatrix * vec4(transformed, 1.0)).xz;',
    );
    shader.fragmentShader = `uniform sampler2D shore;
uniform vec4 area;
uniform vec3 deep;
uniform vec3 shallow;
uniform vec3 foam;
varying vec2 vSpot;
${SOFT}${shader.fragmentShader}`.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
float away = texture2D(shore, (vSpot - area.xy) * area.zw).r * ${DEEP}.0;
float ripple = soft(vSpot * 0.9) * 0.6 + soft(vSpot * 2.1) * 0.4;
float out_ = smoothstep(0.0, 3.4, away + (ripple - 0.5) * 0.5 * smoothstep(0.0, 0.5, ${DEEP}.0 - away));
float edge = 1.0 - smoothstep(0.06, 0.2, away - ripple * 0.1);
float line = 1.0 - smoothstep(0.05, 0.12, abs(away - 0.62 - ripple * 0.35));
#ifndef OPAQUE
diffuseColor.a = 1.0 - smoothstep(0.55, 1.0, out_);
#endif
diffuseColor.rgb = mix(mix(shallow, deep, out_), foam, clamp(edge * 0.75 + line * 0.4, 0.0, 1.0));
${NIGHT_HERE}`,
    );
    shine?.(shader);
  };
  const plane = new Mesh(shape, material);
  scene.add(plane);
  return {
    paint(light) {
      colours.deep.value = light.sky;
      colours.shallow.value = light.shallow;
      colours.foam.value = light.foam;
    },
    showNight(next) {
      shine = next;
      material.defines = { NIGHT: '' };
      material.needsUpdate = true;
    },
    dispose() {
      scene.remove(plane);
      shape.dispose();
      material.dispose();
      sea.shore.value.dispose();
    },
  };
}
