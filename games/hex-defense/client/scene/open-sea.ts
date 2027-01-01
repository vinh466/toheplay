// The sea that all islands share, and the way of light over it. Around each island it has the colour of that island's
// hour, wide and round, and these run into one another: so one looks from day into night over one sea. Two draws,
// however many islands there are.
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Mesh,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
} from 'three';
import { SEA } from './place.ts';
import { SOFT } from './water.ts';

export interface Spot {
  readonly x: number;
  readonly z: number;
}
export interface OpenSea {
  readonly scene: Scene;
  /** How far the lights of the way have wandered, in seconds, and up to where the way is seen: not under the plate. */
  drift(time: number, lowest: number): void;
  dispose(): void;
}

/** The sea between them, and far out. */
export const BETWEEN = new Color('#28608c');
/** So far around its middle an island has the sea to itself, and what the sea between them weighs beside it. */
const WIDE = 4.6;
const BESIDE = 0.12;
/** How far it goes on around the outermost, and how far apart its corners are. */
const AROUND = 34;
const CORNERS = 1.6;

function seaShape(spots: readonly Spot[], colours: readonly Color[]): BufferGeometry {
  const [left, right] = [Math.min(...spots.map(({ x }) => x)) - AROUND, Math.max(...spots.map(({ x }) => x)) + AROUND];
  const [top, bottom] = [Math.min(...spots.map(({ z }) => z)) - AROUND, Math.max(...spots.map(({ z }) => z)) + AROUND];
  const [wide, high] = [right - left, bottom - top];
  const shape = new PlaneGeometry(wide, high, Math.ceil(wide / CORNERS), Math.ceil(high / CORNERS));
  shape.rotateX(-Math.PI / 2).translate(left + wide / 2, SEA, top + high / 2);
  const places = shape.getAttribute('position');
  const seen = new Float32Array(places.count * 3);
  /** Farther from an island than this nothing is seen of its own sea. */
  const most = (WIDE * 4) ** 2;
  const here = new Color();
  for (let i = 0; i < places.count; i++) {
    let all = BESIDE;
    here.copy(BETWEEN).multiplyScalar(BESIDE);
    spots.forEach(({ x, z }, n) => {
      const square = (places.getX(i) - x) ** 2 + (places.getZ(i) - z) ** 2;
      if (square > most) return;
      const away = square / WIDE ** 2;
      const weight = 1 / (1 + away * away * Math.sqrt(away));
      const { r, g, b } = colours[n] ?? BETWEEN;
      here.r += r * weight;
      here.g += g * weight;
      here.b += b * weight;
      all += weight;
    });
    here.multiplyScalar(1 / all).toArray(seen, i * 3);
  }
  shape.setAttribute('color', new BufferAttribute(seen, 3));
  return shape;
}

/** Pieces of each bow from one to the next. */
const PIECES = 48;
const HALF_WIDE = 0.5;
/** From each to the next a bow, and for each corner how far along it is, how far aside, and whether one may go there. */
function wayShape(spots: readonly Spot[], isLit: (index: number) => boolean): BufferGeometry {
  const [places, ways, corners]: [number[], number[], number[]] = [[], [], []];
  for (let n = 0; n + 1 < spots.length; n++) {
    const [from, to] = [spots[n] as Spot, spots[n + 1] as Spot];
    const straight = new Vector2(to.x - from.x, to.z - from.z);
    const first = places.length / 3;
    const at = (part: number) => {
      // It leaves to one side and comes in from the other.
      const swing = Math.sin(part * Math.PI * 2) * 0.05;
      return new Vector2(
        from.x + straight.x * part - straight.y * swing,
        from.z + straight.y * part + straight.x * swing,
      );
    };
    for (let i = 0; i <= PIECES; i++) {
      const part = i / PIECES;
      const { x, y } = at(part);
      const ahead = at(part + 0.01)
        .sub(at(part - 0.01))
        .normalize();
      for (const side of [-1, 1]) {
        places.push(x - ahead.y * HALF_WIDE * side, SEA, y + ahead.x * HALF_WIDE * side);
        ways.push(part * straight.length(), side, part, isLit(n + 1) ? 1 : 0);
      }
      const corner = first + i * 2;
      if (i < PIECES) corners.push(corner, corner + 1, corner + 2, corner + 1, corner + 3, corner + 2);
    }
  }
  const shape = new BufferGeometry();
  shape.setAttribute('position', new BufferAttribute(new Float32Array(places), 3));
  shape.setAttribute('way', new BufferAttribute(new Float32Array(ways), 4));
  shape.setIndex(corners);
  return shape;
}

const VERTEX = 'gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);';

/** `isLit`: one may go to this one, so the way to it is lit. The way goes on to every spot there is. */
export function createOpenSea(
  spots: readonly Spot[],
  colours: readonly Color[],
  isLit: (index: number) => boolean,
): OpenSea {
  const scene = new Scene();
  scene.background = BETWEEN;
  const water = new Mesh(
    seaShape(spots, colours),
    new ShaderMaterial({
      vertexColors: true,
      vertexShader: `varying vec3 vSea;
varying vec2 vSpot;
void main() {
  vSea = color;
  vSpot = position.xz;
  ${VERTEX}
}`,
      fragmentShader: `varying vec3 vSea;
varying vec2 vSpot;
${SOFT}
void main() {
  float swell = soft(vSpot * 0.5) * 0.6 + soft(vSpot * 1.25) * 0.4;
  gl_FragColor = vec4(vSea * (0.92 + 0.2 * swell), 1.0);
#include <colorspace_fragment>
}`,
    }),
  );
  const drift = { value: 0 };
  const lowest = { value: 0 };
  const way = new Mesh(
    wayShape(spots, isLit),
    new ShaderMaterial({
      ...{ transparent: true, depthWrite: false, depthTest: false, side: DoubleSide },
      uniforms: { drift, lowest, warm: { value: new Color('#ffcf7a') }, cold: { value: new Color('#cfe6f2') } },
      vertexShader: `attribute vec4 way;
uniform float lowest;
varying vec4 vWay;
varying float vUp;
void main() {
  vWay = way;
  vUp = lowest - position.z;
  ${VERTEX}
}`,
      // Beads of light, near enough to one another to be a line; a brighter place wanders along what is lit.
      fragmentShader: `uniform float drift;
uniform vec3 warm;
uniform vec3 cold;
varying vec4 vWay;
varying float vUp;
void main() {
  float bead = length(vec2((fract(vWay.x * 3.4) - 0.5) * 0.59, vWay.y));
  float dot_ = 1.0 - smoothstep(0.06, 0.13, bead);
  float wave = 0.75 + 0.25 * sin(vWay.x * 1.6 - drift * 1.3);
  float glow = exp(-bead * bead * 20.0) * 0.4 + exp(-vWay.y * vWay.y * 13.0) * 0.26;
  float light = mix(dot_ * 0.38, (dot_ + glow) * wave, vWay.w);
  light *= smoothstep(0.12, 0.3, vWay.z) * (1.0 - smoothstep(0.7, 0.88, vWay.z));
  gl_FragColor = vec4(mix(cold, warm, vWay.w), light * clamp(vUp + 1.0, 0.0, 1.0));
#include <colorspace_fragment>
}`,
    }),
  );
  way.renderOrder = 1;
  for (const mesh of [water, way]) mesh.frustumCulled = false;
  scene.add(water, way);
  return {
    scene,
    drift(time, end) {
      drift.value = time;
      lowest.value = end;
    },
    dispose() {
      for (const { geometry, material } of [water, way]) {
        geometry.dispose();
        material.dispose();
      }
    },
  };
}
