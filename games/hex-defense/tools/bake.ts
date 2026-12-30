// Bakes the free pack's pieces into the one file a phone loads. Run on the developer's machine: `pnpm bake`. The file is
// checked in, and a test bakes again and compares (test/models.test.ts).
//
// The pack colours by one picture of 32 plain squares, 8 by 4, each a little darker towards its lower edge. So a corner
// needs no picture: it keeps which square it is in and how far down, and the game's own colours do the rest. Corners
// have no direction either, since every face is drawn flat; that lets them be shared, and a far shape be really simple.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { type Accessor, Document, type GLTF, type Node, NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { PIECES, type Piece } from './pieces.ts';

const SOURCE = fileURLToPath(new URL('../assets/source/kaykit-hexagon/', import.meta.url));
export const BAKED = fileURLToPath(new URL('../client/scene/models/world.glb', import.meta.url));

/** The end of a far shape's name. */
export const FAR = '~far';

interface Shape {
  /** Three numbers a corner. */
  readonly places: Float32Array;
  /** Two numbers a corner: which square of the pack's picture, 0 to 31, and how far down in it, 0 to 1. */
  readonly tones: Float32Array;
  /** Three corners a triangle. */
  readonly corners: Uint32Array;
}

const SQUARES = { across: 8, down: 4 } as const;
/** Places are kept in steps of this many to a length of 1. No piece is larger than 32767 steps. */
const STEPS = 8192;

/** All parts of a file as one shape, each corner once for its place and its tone. */
async function readPiece(io: NodeIO, { file, only, down = 0 }: Piece): Promise<Shape> {
  const json = JSON.parse(readFileSync(`${SOURCE}${file}.gltf`, 'utf8')) as GLTF.IGLTF;
  const resources: Record<string, Uint8Array<ArrayBuffer>> = {};
  for (const { uri } of json.buffers ?? []) {
    if (uri)
      resources[uri] = new Uint8Array(readFileSync(`${SOURCE}${file.slice(0, file.lastIndexOf('/') + 1)}${uri}`));
  }
  // The picture is not needed, so it is not kept beside the models.
  for (const { uri } of json.images ?? []) if (uri) resources[uri] = new Uint8Array();
  const document = await io.readJSON({ json, resources });

  const places: number[] = [];
  const tones: number[] = [];
  const corners: number[] = [];
  const known = new Map<string, number>();
  const read = (node: Node) => {
    const matrix = node.getWorldMatrix();
    for (const part of node.getMesh()?.listPrimitives() ?? []) {
      const at = part.getAttribute('POSITION') as Accessor;
      const picture = part.getAttribute('TEXCOORD_0') as Accessor;
      const order = part.getIndices() as Accessor;
      for (let i = 0; i < order.getCount(); i++) {
        const corner = order.getScalar(i);
        const [x, y, z] = at.getElement(corner, [0, 0, 0]) as [number, number, number];
        const [u, v] = picture.getElement(corner, [0, 0]) as [number, number];
        const place = [0, 1, 2].map((axis) =>
          Math.round(
            ((matrix[axis] as number) * x +
              (matrix[4 + axis] as number) * y +
              (matrix[8 + axis] as number) * z +
              (matrix[12 + axis] as number) -
              (axis === 1 ? down : 0)) *
              STEPS,
          ),
        );
        const column = Math.min(SQUARES.across - 1, Math.floor(u * SQUARES.across));
        const row = Math.min(SQUARES.down - 1, Math.floor(v * SQUARES.down));
        const shade = Math.round(Math.min(1, Math.max(0, v * SQUARES.down - row)) * 31);
        const key = [...place, column, row, shade].join();
        let index = known.get(key);
        if (index === undefined) {
          index = known.size;
          known.set(key, index);
          places.push(...place.map((steps) => steps / STEPS));
          tones.push(column + SQUARES.across * row, shade / 31);
        }
        corners.push(index);
      }
    }
  };
  for (const node of document.getRoot().listNodes()) if (!only || only(node.getName())) read(node);
  return { places: new Float32Array(places), tones: new Float32Array(tones), corners: new Uint32Array(corners) };
}

const triples = (count: number, share: number, least: number) =>
  Math.min(count, Math.max(least * 3, Math.floor((count * share) / 3) * 3));

/** Fewer triangles that look the same from near: edges between two colours stay where they are. */
function thin({ places, tones, corners }: Shape, share: number): Uint32Array {
  if (share >= 1) return corners;
  const colours = new Float32Array(places.length);
  for (let i = 0; i < places.length / 3; i++) {
    // Squares side by side in the picture have nothing to do with each other: their numbers are spread out.
    colours[i * 3] = (((tones[i * 2] as number) * 7) % 32) / 4;
    colours[i * 3 + 1] = tones[i * 2 + 1] as number;
  }
  const wanted = triples(corners.length, share, 4);
  const weights = [0.5, 0.25, 0];
  return MeshoptSimplifier.simplifyWithAttributes(corners, places, 3, colours, 3, weights, null, wanted, 0.02)[0];
}

/** A few triangles for each colour, for a shape a few dots high. */
function coarse({ places, tones, corners }: Shape, share: number): Uint32Array {
  const byColour = new Map<number, number[]>();
  for (let i = 0; i < corners.length; i += 3) {
    const colour = tones[(corners[i] as number) * 2] as number;
    const list = byColour.get(colour) ?? [];
    byColour.set(colour, list);
    list.push(corners[i] as number, corners[i + 1] as number, corners[i + 2] as number);
  }
  const kept: number[] = [];
  for (const list of byColour.values()) {
    const wanted = triples(list.length, share, 6);
    const from = new Uint32Array(list);
    const [fine] = MeshoptSimplifier.simplify(from, places, 3, wanted, 0.12, ['Prune']);
    const [rough] =
      fine.length > wanted * 1.6 ? MeshoptSimplifier.simplifySloppy(from, places, 3, null, wanted, 0.16) : [fine];
    kept.push(...(rough.length >= 12 ? rough : fine));
  }
  return new Uint32Array(kept);
}

export interface Baked {
  readonly file: Uint8Array;
  /** Triangles by name: as in the pack, near, far. */
  readonly triangles: Readonly<Record<string, readonly [source: number, near: number, far: number]>>;
}

/** An empty file for a phone, packed when it is written. */
export function newFile(name: string) {
  const io = new NodeIO()
    .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
  const document = new Document();
  document.createExtension(KHRMeshQuantization).setRequired(true);
  document
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  return {
    io,
    document,
    buffer: document.createBuffer(),
    scene: document.createScene(name),
    write: () => io.writeBinary(document),
  };
}

export async function bake(): Promise<Baked> {
  await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
  const { io, document: out, buffer, scene, write } = newFile('world');

  const put = (name: string, { places, tones }: Shape, corners: Uint32Array): number => {
    // In the order the graphics card reads best, which also packs best; corners no triangle uses fall away.
    const order = corners.slice();
    const [remap, count] = MeshoptEncoder.reorderMesh(order, true, true);
    const steps = new Int16Array(count * 3);
    const tone = new Uint8Array(count * 4);
    for (const [from, to] of remap.entries()) {
      if (to === 0xffffffff) continue;
      for (let axis = 0; axis < 3; axis++) {
        const value = Math.round((places[from * 3 + axis] as number) * STEPS);
        if (Math.abs(value) > 32767) throw new Error(`${name} is larger than ${32767 / STEPS}`);
        steps[to * 3 + axis] = value;
      }
      tone[to * 4] = tones[from * 2] as number;
      tone[to * 4 + 1] = Math.round((tones[from * 2 + 1] as number) * 31);
    }
    const accessor = (type: GLTF.AccessorType, array: Int16Array | Uint8Array | Uint16Array) =>
      out
        .createAccessor()
        .setType(type)
        .setArray(array as Int16Array<ArrayBuffer>)
        .setBuffer(buffer);
    const part = out
      .createPrimitive()
      .setAttribute('POSITION', accessor('VEC3', steps))
      .setAttribute('_TONE', accessor('VEC4', tone))
      .setIndices(accessor('SCALAR', new Uint16Array(order)));
    const size = 1 / STEPS;
    const mesh = out.createMesh(name).addPrimitive(part);
    scene.addChild(out.createNode(name).setMesh(mesh).setScale([size, size, size]));
    return order.length / 3;
  };

  const triangles: Record<string, readonly [number, number, number]> = {};
  for (const piece of PIECES) {
    const shape = await readPiece(io, piece);
    const near = put(piece.name, shape, thin(shape, piece.near));
    const far = piece.far === undefined ? near : put(piece.name + FAR, shape, coarse(shape, piece.far));
    triangles[piece.name] = [shape.corners.length / 3, near, far];
  }
  return { file: await write(), triangles };
}
