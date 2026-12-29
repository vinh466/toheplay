// What the shapes are made with, drawn in code: a model is many small parts merged into one geometry, so it costs one
// draw call however rich it is. A part names a paint (hours.ts) and may glow by itself, as a lamp does. A model's colours
// are its own and turn with the hour, so each scene makes its own models.
import {
  BufferAttribute,
  BufferGeometry,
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
import type { Light, Paint } from './hours.ts';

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

export const lamp = (colour: string, power: number) => new Color(colour).multiplyScalar(power);
export const LANTERN = lamp('#ffb04a', 1.5);
/** Lamplight on the stone beside a lantern. */
export const LIT = lamp('#ffa04a', 0.34);

export function builder() {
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
export type Builder = ReturnType<typeof builder>;

export const cylinder = (top: number, bottom: number, height: number, sides: number) =>
  new CylinderGeometry(top, bottom, height, sides);
export const cone = (radius: number, height: number, sides: number) => new ConeGeometry(radius, height, sides);
export const ball = (radius: number, sides = 14) => new SphereGeometry(radius, sides, Math.ceil(sides * 0.7));
export const boulder = (radius: number) => new DodecahedronGeometry(radius);
export const ring = (radius: number, thick: number, sides: number) => new TorusGeometry(radius, thick, 5, sides);
export const FLAT = Math.PI / 2;

/** A hexagonal slab, its top at height 0, with a soft edge. */
export function slab(radius: number, depth: number, bevel: number): BufferGeometry {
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
export const chance = (a: number, b: number, n = 0): number => {
  const wave = Math.sin(a * 127.1 + b * 311.7 + n * 74.7) * 43758.5453;
  return wave - Math.floor(wave);
};

/** A small flag on a pole. */
export function flag(to: Builder, x: number, y: number, z: number, paint: Paint): void {
  to.add(cylinder(0.022, 0.022, 0.46, 4), 'wood', { x, y: y + 0.2, z });
  to.add(cone(0.13, 0.36, 3), paint, { x: x + 0.18, y: y + 0.32, z, turn: [0, 0, -FLAT], size: [1, 1, 0.25] });
}
