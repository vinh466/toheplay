// Reads the file of models (pieces.ts), which loads this only then: a seventh of the game's script, and the first picture
// can do without.
import type { BufferAttribute, BufferGeometry, Mesh } from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { Piece, Pieces } from './pieces.ts';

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
