// What the shapes are made with: a model is many small parts, drawn in code or taken from the free pack, merged into one
// geometry, so it costs one draw call however rich it is. A corner names a column of the picture of colours (paints.ts)
// and never a colour, so one model serves every hour and season.
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  Euler,
  Matrix4,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import { columnOf, type Paint, packColumn } from './paints.ts';
import type { Piece } from './pieces.ts';

const lamp = (colour: string, power: number) => new Color(colour).multiplyScalar(power);
/** What a part gives off by itself, as strongly as the lamps burn. */
const GLOWS = {
  none: new Color(0, 0, 0),
  lantern: lamp('#ffb04a', 1.5),
  /** Lamplight on the stone beside a lantern. */
  lit: lamp('#ffa04a', 0.34),
  portal: lamp('#7a35f0', 1.1),
  frost: lamp('#2aa9d8', 0.75),
  frostLit: lamp('#2aa9d8', 0.25),
  eye: lamp('#fff2c0', 0.4),
  /** A lantern with cloth about its flame: warmer, and no edge of it is white. */
  silk: lamp('#ff9a3a', 1.1),
  /** What poisons, and what stands in its light; and the cap above it, which is never as dark as the night. */
  venom: lamp('#c3e265', 1.25),
  venomLit: lamp('#c3e265', 0.3),
  plum: lamp('#c45cc8', 0.3),
} as const;
export type Glow = keyof typeof GLOWS;
const glowNames = Object.keys(GLOWS) as Glow[];
/** In the order in which a corner names them. */
export const GLOW_COLOURS: readonly Color[] = Object.values(GLOWS);

/** How a corner names what it gives off. */
export const glowOf = (glow: Glow): number => glowNames.indexOf(glow);

export interface Where {
  readonly x?: number;
  readonly y?: number;
  readonly z?: number;
  /** Turns about x, y and z. */
  readonly turn?: readonly [number, number, number];
  readonly size?: number | readonly [number, number, number];
}
export interface Part extends Where {
  readonly glow?: Glow;
  /** Round, and not a face for each triangle. Only what is drawn with the smooth material shows it. */
  readonly smooth?: boolean;
}
export interface PackPart extends Where {
  /** 0 to 1: which of the greens its grass and leaves have. */
  readonly roll?: number;
  /** All of it in this colour, and not in those it comes with. */
  readonly paint?: Paint;
  /** Whether a triangle is wanted. */
  readonly keep?: (triangle: number) => boolean;
}

export interface Builder {
  add(shape: BufferGeometry, paint: Paint, part?: Part): void;
  put(piece: Piece, part?: PackPart): void;
  build(): BufferGeometry;
}

/** A list of numbers that grows by itself. */
class Numbers<A extends Float32Array | Uint8Array | Uint32Array> {
  length = 0;
  list: A;
  readonly #make: (length: number) => A;
  constructor(make: (length: number) => A) {
    this.#make = make;
    this.list = make(1024);
  }
  /** Room for `more` numbers; gives the place of the first. */
  room(more: number): number {
    const from = this.length;
    this.length += more;
    if (this.length > this.list.length) {
      const larger = this.#make(Math.max(this.length, this.list.length * 2));
      larger.set(this.list);
      this.list = larger;
    }
    return from;
  }
  done(): A {
    return this.list.slice(0, this.length) as A;
  }
}

/** `round`: corners keep the direction they face, for the smooth material; without, every face is flat. */
export function builder({ round = false } = {}): Builder {
  const places = new Numbers((length) => new Float32Array(length));
  const faces = new Numbers((length) => new Float32Array(length));
  /** Four a corner: its column, how far down, what it gives off, and one to spare. */
  const tones = new Numbers((length) => new Uint8Array(length));
  const corners = new Numbers((length) => new Uint32Array(length));
  const matrix = new Matrix4();
  const [place, turned, angles, scale] = [new Vector3(), new Quaternion(), new Euler(), new Vector3()];

  function placed({ x = 0, y = 0, z = 0, turn = [0, 0, 0], size = 1 }: Where): Matrix4 {
    if (typeof size === 'number') scale.setScalar(size);
    else scale.set(...size);
    return matrix.compose(place.set(x, y, z), turned.setFromEuler(angles.set(...turn)), scale);
  }
  function putPlaces(from: ArrayLike<number>, count: number): number {
    const at = places.room(count * 3);
    const { list } = places;
    const m = matrix.elements as unknown as readonly number[] & { readonly [i: number]: number };
    for (let i = 0; i < count * 3; i += 3) {
      const [x, y, z] = [from[i] as number, from[i + 1] as number, from[i + 2] as number];
      for (let axis = 0; axis < 3; axis++)
        list[at + i + axis] =
          (m[axis] as number) * x +
          (m[4 + axis] as number) * y +
          (m[8 + axis] as number) * z +
          (m[12 + axis] as number);
    }
    return at / 3;
  }

  return {
    add(shape, paint, { glow = 'none', smooth = false, ...where } = {}) {
      placed(where);
      const own = round && !smooth && shape.index ? shape.toNonIndexed() : shape;
      const from = own.getAttribute('position');
      const first = putPlaces(from.array, from.count);
      const tone = [columnOf(paint), 0, glowOf(glow), 0];
      const at = tones.room(from.count * 4);
      for (let i = 0; i < from.count; i++) tones.list.set(tone, at + i * 4);
      if (round) {
        const turnedShape = own.clone().applyMatrix4(matrix);
        if (!smooth) turnedShape.computeVertexNormals();
        const to = faces.room(from.count * 3);
        faces.list.set(turnedShape.getAttribute('normal').array, to);
      }
      const order = own.getIndex()?.array;
      const count = order?.length ?? from.count;
      const to = corners.room(count);
      for (let i = 0; i < count; i++) corners.list[to + i] = first + (order?.[i] ?? i);
    },
    put(piece, { roll = 0, paint, keep, ...where } = {}) {
      if (round) throw new Error("the pack's pieces have flat faces");
      placed(where);
      const count = piece.places.length / 3;
      const first = putPlaces(piece.places, count);
      const at = tones.room(count * 4);
      const column = paint && columnOf(paint);
      for (let i = 0; i < count; i++) {
        tones.list[at + i * 4] = column ?? packColumn(piece.tones[i * 2] as number, roll);
        tones.list[at + i * 4 + 1] = piece.tones[i * 2 + 1] as number;
        tones.list[at + i * 4 + 2] = tones.list[at + i * 4 + 3] = 0;
      }
      for (let i = 0; i < piece.corners.length; i += 3) {
        if (keep && !keep(i / 3)) continue;
        const to = corners.room(3);
        for (let k = 0; k < 3; k++) corners.list[to + k] = first + (piece.corners[i + k] as number);
      }
    },
    build() {
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new BufferAttribute(places.done(), 3));
      geometry.setAttribute('tone', new BufferAttribute(tones.done(), 4));
      if (round) geometry.setAttribute('normal', new BufferAttribute(faces.done(), 3));
      const order = corners.done();
      geometry.setIndex(new BufferAttribute(places.length / 3 > 65535 ? order : new Uint16Array(order), 1));
      return geometry;
    },
  };
}

export const cylinder = (top: number, bottom: number, height: number, sides: number) =>
  new CylinderGeometry(top, bottom, height, sides);
export const cone = (radius: number, height: number, sides: number) => new ConeGeometry(radius, height, sides);
export const ball = (radius: number, sides = 14) => new SphereGeometry(radius, sides, Math.ceil(sides * 0.7));
export const boulder = (radius: number) => new DodecahedronGeometry(radius);
export const ring = (radius: number, thick: number, sides: number) => new TorusGeometry(radius, thick, 5, sides);
export const FLAT = Math.PI / 2;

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
