// What a player sees of a shape, counted without a graphics card: a picture from the camera's side, in which each dot
// knows whether the nearest face looks at the player or away. A face that looks away is one seen from within: a hole. So
// is a dot with no face at all, where the sea is seen through the land.
import type { BufferGeometry } from 'three';
import { TILT } from '../client/scene/camera.ts';
import { SEA } from '../client/scene/place.ts';

const [SIN, COS] = [Math.sin(TILT), Math.cos(TILT)];

/** Where the holes are, as places on the ground. `isLand` says where no sea may be seen. */
export function holes(
  shapes: readonly BufferGeometry[],
  isLand: (x: number, z: number) => boolean,
  dotsPerUnit = 14,
): { x: number; z: number }[] {
  const all = shapes.map((shape) => ({
    places: shape.getAttribute('position').array,
    corners: shape.getIndex()?.array ?? [],
  }));
  let [left, right, low, high] = [Infinity, -Infinity, Infinity, -Infinity];
  // Up the screen, and towards the eye.
  const up = (y: number, z: number) => y * COS - z * SIN;
  const near = (y: number, z: number) => y * SIN + z * COS;
  for (const { places } of all) {
    for (let i = 0; i < places.length; i += 3) {
      const [x, v] = [places[i] as number, up(places[i + 1] as number, places[i + 2] as number)];
      [left, right] = [Math.min(left, x), Math.max(right, x)];
      [low, high] = [Math.min(low, v), Math.max(high, v)];
    }
  }
  const wide = Math.ceil((right - left) * dotsPerUnit) + 1;
  const tall = Math.ceil((high - low) * dotsPerUnit) + 1;
  const front = new Float32Array(wide * tall).fill(-Infinity);
  const back = new Float32Array(wide * tall).fill(-Infinity);
  for (const { places, corners } of all) {
    for (let i = 0; i < corners.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => {
        const at = (corners[i + k] as number) * 3;
        const [x, y, z] = [places[at] as number, places[at + 1] as number, places[at + 2] as number];
        return { u: (x - left) * dotsPerUnit, v: (up(y, z) - low) * dotsPerUnit, w: near(y, z) };
      }) as [Dot, Dot, Dot];
      const area = (b.u - a.u) * (c.v - a.v) - (c.u - a.u) * (b.v - a.v);
      if (Math.abs(area) < 1e-9) continue;
      const side = area > 0 ? front : back;
      // Two faces that share an edge leave no line between them.
      const slack = area > 0 ? 0.02 : -0.02;
      for (let v = Math.max(0, Math.ceil(Math.min(a.v, b.v, c.v))); v <= Math.max(a.v, b.v, c.v); v++) {
        for (let u = Math.max(0, Math.ceil(Math.min(a.u, b.u, c.u))); u <= Math.max(a.u, b.u, c.u); u++) {
          const ofB = ((u - a.u) * (c.v - a.v) - (c.u - a.u) * (v - a.v)) / area;
          const ofC = ((b.u - a.u) * (v - a.v) - (u - a.u) * (b.v - a.v)) / area;
          if (ofB < -slack || ofC < -slack || ofB + ofC > 1 + slack) continue;
          const depth = a.w + ofB * (b.w - a.w) + ofC * (c.w - a.w);
          const at = v * wide + u;
          if (depth > (side[at] as number)) side[at] = depth;
        }
      }
    }
  }
  const found: { x: number; z: number }[] = [];
  for (let at = 0; at < front.length; at++) {
    const [ahead, behind] = [front[at] as number, back[at] as number];
    const v = Math.floor(at / wide) / dotsPerUnit + low;
    const x = left + (at % wide) / dotsPerUnit;
    if (ahead === -Infinity) {
      const z = (SEA * COS - v) / SIN;
      if (isLand(x, z)) found.push({ x, z });
    } else if (behind > ahead + 0.02) found.push({ x, z: behind * COS - v * SIN });
  }
  return found;
}
interface Dot {
  readonly u: number;
  readonly v: number;
  readonly w: number;
}

/** How high the highest face over a point of the ground is; −∞ where there is none. */
export function topsOf(shapes: readonly BufferGeometry[]): (x: number, z: number) => number {
  const squares = new Map<string, number[][]>();
  const each = (low: number, high: number, take: (n: number) => void) => {
    for (let n = Math.floor(low); n <= Math.floor(high); n++) take(n);
  };
  for (const shape of shapes) {
    const places = shape.getAttribute('position').array;
    const corners = shape.getIndex()?.array ?? [];
    for (let i = 0; i < corners.length; i += 3) {
      const face = [0, 1, 2].flatMap((k) => {
        const at = (corners[i + k] as number) * 3;
        return [places[at] as number, places[at + 1] as number, places[at + 2] as number];
      });
      const [ax, , az, bx, , bz, cx, , cz] = face as [
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
      ];
      each(Math.min(ax, bx, cx), Math.max(ax, bx, cx), (column) =>
        each(Math.min(az, bz, cz), Math.max(az, bz, cz), (row) => {
          const key = `${column},${row}`;
          const known = squares.get(key);
          if (known) known.push(face);
          else squares.set(key, [face]);
        }),
      );
    }
  }
  return (x, z) => {
    let top = -Infinity;
    for (const face of squares.get(`${Math.floor(x)},${Math.floor(z)}`) ?? []) {
      const [ax, ay, az, bx, by, bz, cx, cy, cz] = face as [
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
      ];
      const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
      if (Math.abs(area) < 1e-9) continue;
      const ofB = ((x - ax) * (cz - az) - (cx - ax) * (z - az)) / area;
      const ofC = ((bx - ax) * (z - az) - (x - ax) * (bz - az)) / area;
      if (ofB < -1e-4 || ofC < -1e-4 || ofB + ofC > 1.0001) continue;
      top = Math.max(top, ay + ofB * (by - ay) + ofC * (cy - ay));
    }
    return top;
  };
}
