// The free pack's pieces, as numbers, from the one file they are baked into (tools/bake.ts). If the file does not come,
// each has a plain shape of its colour: missing is not broken, and the game can be played.
import { type BufferAttribute, type BufferGeometry, CylinderGeometry, type Mesh } from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export interface Piece {
  /** Three numbers a corner. */
  readonly places: ArrayLike<number>;
  /** Two numbers a corner: which of the pack's 32 squares, and how far down in it, 0 to 31. */
  readonly tones: ArrayLike<number>;
  /** Three corners a triangle. */
  readonly corners: ArrayLike<number>;
}

export interface Pieces {
  /** `far`: a simpler one, where there is one. */
  get(name: string, far?: boolean): Piece;
  /** They came, and are not stand-ins. */
  readonly real: boolean;
}

/** The end of a far shape's name in the file. */
const FAR = '~far';

/** Reads the file's bytes. */
export async function readPieces(bytes: ArrayBuffer): Promise<Pieces> {
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes, '');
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
    get(name, far = false) {
      const piece = (far && pieces.get(name + FAR)) || pieces.get(name);
      if (!piece) throw new Error(`the models have no ${name}`);
      return piece;
    },
  };
}

/** Never fails: without the file there are stand-ins. */
export async function loadPieces(): Promise<Pieces> {
  try {
    const answer = await fetch(new URL('./models/world.glb', import.meta.url));
    if (!answer.ok) throw new Error(`models: ${answer.status}`);
    return await readPieces(await answer.arrayBuffer());
  } catch (error) {
    console.warn('Thủ Thành plays with plain shapes:', error);
    return standIns();
  }
}

/** Radius at the top and at the foot, where it begins and how high it is, and one of the pack's squares. */
type Plain = readonly [top: number, foot: number, from: number, height: number, square: number];
/** By the beginning of the name; the first that fits. */
const PLAIN: readonly (readonly [begins: string, shape: Plain])[] = [
  ['road', [1.15, 1.15, -1, 1, 13]],
  ['river_crossing', [1.15, 1.15, -1, 1, 13]],
  ['river', [1.15, 1.15, -1, 0.7, 5]],
  ['grass', [1.15, 1.15, -1, 1, 16]],
  ['coast', [1.15, 1.15, -1, 1, 16]],
  ['bridge', [0.7, 0.7, 0, 0.12, 5]],
  ['trees', [0, 0.8, 0, 1.3, 17]],
  ['hills', [0.3, 0.9, 0, 0.9, 17]],
  ['mountain', [0, 0.9, 0, 1.6, 14]],
  ['rock', [0.1, 0.25, 0, 0.25, 14]],
  ['castle', [0.6, 0.8, 0, 2.6, 24]],
  ['tower', [0.35, 0.45, 0, 1.7, 1]],
  ['catapult_gun', [0.2, 0.2, 0, 0.35, 0]],
  ['catapult', [0.4, 0.5, 0, 1.2, 1]],
];
const OTHER = ['', [0.05, 0.4, 0, 0.8, 24]] as const satisfies (typeof PLAIN)[number];

export function standIns(): Pieces {
  const made = new Map<string, Piece>();
  return {
    real: false,
    get(name) {
      const known = made.get(name);
      if (known) return known;
      const [, plain] = PLAIN.find(([begins]) => name.startsWith(begins)) ?? OTHER;
      const [top, foot, from, height, square] = plain;
      const shape = new CylinderGeometry(top, foot, height, 6).translate(0, from + height / 2, 0);
      const places = shape.getAttribute('position').array;
      // A slope climbs towards its first side, as the pack's do.
      const rise = name.endsWith('_low') ? 0.5 : name.endsWith('_high') ? 1 : 0;
      for (let i = 0; i < places.length; i += 3)
        if ((places[i + 1] as number) > -0.5)
          places[i + 1] = (places[i + 1] as number) + (rise * (1 + (places[i] as number))) / 2;
      const tones = Array.from({ length: (places.length / 3) * 2 }, (_, i) => (i % 2 === 0 ? square : 8));
      const piece = { places, tones, corners: shape.getIndex()?.array ?? [] };
      made.set(name, piece);
      return piece;
    },
  };
}
