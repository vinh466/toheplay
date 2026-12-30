// Reads the file of models (pieces.ts), which loads this only then: a seventh of the game's script, and the first picture
// can do without.
import { BufferAttribute, BufferGeometry, DataTexture, FloatType, type Mesh, type Object3D, RGBAFormat } from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Monster } from './monsters.ts';
import type { Piece, Pieces } from './pieces.ts';

/** The end of a far shape's name in the file. */
const FAR = '~far';

const read = (bytes: ArrayBuffer) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes, '');

/** Reads the bytes of the land's and the towers' file. */
export async function readPieces(bytes: ArrayBuffer): Promise<Pieces> {
  const { scene } = await read(bytes);
  const pieces = new Map<string, Piece>();
  for (const node of scene.children) {
    const { geometry } = node as Mesh<BufferGeometry>;
    const place = geometry.getAttribute('position') as BufferAttribute;
    const tone = geometry.getAttribute('_tone') as BufferAttribute;
    const places = new Float32Array(place.count * 3);
    const tones = new Uint8Array(place.count * 2);
    for (let i = 0; i < place.count; i++) {
      places.set([place.getX(i), place.getY(i), place.getZ(i)], i * 3);
      tones.set([tone.getX(i), tone.getY(i)], i * 2);
    }
    // The file keeps places in whole steps; the node says how long one is.
    for (let i = 0; i < places.length; i++) places[i] = (places[i] as number) * node.scale.x;
    pieces.set(node.userData.name ?? node.name, { places, tones, corners: geometry.getIndex()?.array ?? [] });
  }
  return {
    real: true,
    monsters: {},
    get(name, far = false) {
      const piece = (far && pieces.get(name + FAR)) || pieces.get(name);
      if (!piece) throw new Error(`the models have no ${name}`);
      return piece;
    },
  };
}

/** What tools/bake-monsters.ts writes down beside the shape. */
interface Told {
  /** Whole numbers in the file are so many to a length of 1. */
  readonly steps: number;
  readonly near: number;
  /** Moments of a round, without the first that comes again; and of a fall. */
  readonly walk: number;
  readonly fall: number;
  readonly fallMs: number;
  readonly stride: number;
  readonly top: number;
}

/** Reads the bytes of one monster's file. */
export async function readMonster(bytes: ArrayBuffer): Promise<Monster> {
  const { scene } = await read(bytes);
  const { steps, near, walk, fall, fallMs, stride, top } = scene.userData as Told;
  const part = (name: string) =>
    (scene.getObjectByName(name) as Object3D & Pick<Mesh<BufferGeometry>, 'geometry'>).geometry;
  const [body, table] = [part('body'), part('moves').getAttribute('_rows')];
  const numbers = (name: string, width: number) => {
    const from = body.getAttribute(name);
    return Float32Array.from({ length: from.count * width }, (_, i) =>
      from.getComponent(Math.floor(i / width), i % width),
    );
  };
  const [places, faces] = [numbers('position', 3).map((value) => value / steps), numbers('_face', 3)];
  const [tones, bones] = [Uint8Array.from(numbers('_tone', 4)), Uint8Array.from(numbers('_bones', 4))];
  const moves = Float32Array.from({ length: table.count * 4 }, (_, i) => table.getComponent(i >> 2, i & 3) / steps);
  const columns = walk + fall + 2;
  return {
    shape() {
      const shape = new BufferGeometry();
      shape.setAttribute('position', new BufferAttribute(places, 3));
      shape.setAttribute('normal', new BufferAttribute(faces, 3));
      shape.setAttribute('tone', new BufferAttribute(tones, 4));
      shape.setAttribute('bones', new BufferAttribute(bones, 4));
      const order = body.getIndex();
      if (order) shape.setIndex(new BufferAttribute(order.array, 1));
      return shape;
    },
    moves() {
      const image = new DataTexture(moves, columns, moves.length / 4 / columns, RGBAFormat, FloatType);
      image.needsUpdate = true;
      return image;
    },
    near,
    walk: { from: 0, count: walk },
    fall: { from: walk + 1, count: fall },
    fallMs,
    stride,
    top,
  };
}
