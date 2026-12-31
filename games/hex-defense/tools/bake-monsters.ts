// Bakes each monster of the free pack into a small file of its own (tools/monsters.ts). Run with `pnpm bake`; the files
// are checked in, and a test bakes again and compares.
//
// A phone gets no skeleton. How each bone lies at each moment is worked out here and written down as a table, a row for
// each line of a bone's matrix and a column for each moment; the graphics card looks up what it needs, so a crowd of one
// kind is one draw however many walk. Bones that go with another are left out, and a corner follows two at most.
import { fileURLToPath } from 'node:url';
import { type Animation, type Document, type Node, NodeIO } from '@gltf-transform/core';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { columnOf } from '../client/scene/paints.ts';
import { glowOf } from '../client/scene/shapes.ts';
import type { EnemyKind } from '../content/units.ts';
import { newFile } from './bake.ts';
import { MONSTERS, type MonsterSource } from './monsters.ts';

const SOURCE = fileURLToPath(new URL('../assets/source/quaternius-monsters/', import.meta.url));
export const monsterFile = (kind: EnemyKind): string =>
  fileURLToPath(new URL(`../client/scene/models/monsters/${kind}.glb`, import.meta.url));

/** Moments a second. Between two of them the card takes the way straight. */
const MOMENTS = 16;
/** Places and moves are kept in steps of this many to its size on the road. */
const STEPS = 8192;
/** So far, of its size on the road, a corner may be from where its own bone would have it: less than half a dot. */
const SLACK = 0.045;
/** How sharp an edge must be to be seen as one. */
const EDGE = Math.cos((50 * Math.PI) / 180);

/** What a node's place, turn and size are at a moment of a clip. */
function posesOf(document: Document, clip: string): { long: number; at(time: number): Map<Node, Matrix4> } {
  const root = document.getRoot();
  const animation = root.listAnimations().find((each) => each.getName().endsWith(`|${clip}`)) as Animation | undefined;
  if (!animation) throw new Error(`no clip ${clip}`);
  const tracks = animation.listChannels().map((channel) => {
    const sampler = channel.getSampler();
    if (sampler?.getInterpolation() !== 'LINEAR') throw new Error(`${clip}: only straight ways are read`);
    const [times, values] = [sampler.getInput()?.getArray(), sampler.getOutput()?.getArray()];
    if (!times || !values) throw new Error(`${clip}: an empty track`);
    return { node: channel.getTargetNode(), path: channel.getTargetPath(), times, values };
  });
  const long = Math.max(...tracks.map(({ times }) => times.at(-1) as number));

  function valueAt({ times, values, path }: (typeof tracks)[number], time: number): number[] {
    const width = values.length / times.length;
    const after = Math.max(
      1,
      times.findIndex((each) => each >= time) + (time > (times.at(-1) as number) ? times.length : 0),
    );
    const to = Math.min(times.length - 1, after);
    const from = Math.max(0, to - 1);
    const [begins, ends] = [times[from] as number, times[to] as number];
    const share = ends > begins ? Math.min(1, Math.max(0, (time - begins) / (ends - begins))) : 0;
    const read = (key: number) => Array.from(values.subarray(key * width, (key + 1) * width));
    const [one, two] = [read(from), read(to)];
    // The short way round, for a turn.
    const isFar = path === 'rotation' && one.reduce((sum, value, i) => sum + value * (two[i] as number), 0) < 0;
    return one.map((value, i) => value * (1 - share) + (two[i] as number) * (isFar ? -share : share));
  }

  return {
    long,
    at(time) {
      const moved = new Map<Node, Partial<Record<string, number[]>>>();
      for (const track of tracks) {
        if (!track.node) continue;
        const own = moved.get(track.node) ?? {};
        own[track.path as string] = valueAt(track, time);
        moved.set(track.node, own);
      }
      const world = new Map<Node, Matrix4>();
      const place = (node: Node, parent: Matrix4) => {
        const own = moved.get(node) ?? {};
        const here = new Matrix4()
          .compose(
            new Vector3(...(own.translation ?? node.getTranslation())),
            new Quaternion(...(own.rotation ?? node.getRotation())).normalize(),
            new Vector3(...(own.scale ?? node.getScale())),
          )
          .premultiply(parent);
        world.set(node, here);
        for (const child of node.listChildren()) place(child, here);
      };
      for (const scene of root.listScenes()) for (const node of scene.listChildren()) place(node, new Matrix4());
      return world;
    },
  };
}

interface Corner {
  readonly place: Vector3;
  readonly face: Vector3;
  readonly column: number;
  readonly glow: number;
  /** Which bones it follows, and how much; all of it together is 1. */
  readonly follows: [bone: number, share: number][];
}

export interface BakedMonster {
  readonly file: Uint8Array;
  readonly triangles: readonly [source: number, near: number, far: number];
  readonly bones: readonly [source: number, kept: number];
  /** How far a corner is from where the pack has it, of its size on the road: at most. */
  readonly off: number;
}

/** All meshes of the pack's file, upright and of our size, with how each bone moves at each moment. */
async function readMonster(io: NodeIO, source: MonsterSource) {
  const document = await io.read(`${SOURCE}${source.file}.glb`);
  const [walk, fall] = [posesOf(document, source.walk), posesOf(document, source.fall)];
  const rounds = Math.max(6, Math.round(walk.long * MOMENTS));
  const falls = Math.max(5, Math.round(fall.long * MOMENTS));
  const moments = [
    // The first again at the end: a round is without a seam.
    ...Array.from({ length: rounds + 1 }, (_, i) => walk.at(((i % rounds) / rounds) * walk.long)),
    ...Array.from({ length: falls + 1 }, (_, i) => fall.at((i / falls) * fall.long)),
  ];

  const corners: Corner[] = [];
  const order: number[] = [];
  /** By bone, then by moment. */
  const moves: Matrix4[][] = [];
  const known = new Map<string, number>();
  let triangles = 0;
  for (const node of document.getRoot().listNodes()) {
    const [mesh, skin] = [node.getMesh(), node.getSkin()];
    if (!mesh || !skin) continue;
    const first = moves.length;
    const inverse = skin.getInverseBindMatrices();
    for (const [i, joint] of skin.listJoints().entries()) {
      const bind = new Matrix4().fromArray(inverse?.getElement(i, []) ?? new Matrix4().elements);
      moves.push(moments.map((world) => (world.get(joint) as Matrix4).clone().multiply(bind)));
    }
    for (const part of mesh.listPrimitives()) {
      const material = part.getMaterial()?.getName() ?? '';
      const wear = source.wears[`${node.getName()}/${material}`] ?? source.wears[material];
      if (!wear) throw new Error(`${source.file}: what does ${node.getName()}/${material} wear?`);
      const { paint, glow } = typeof wear === 'string' ? { paint: wear, glow: 'none' as const } : wear;
      const [at, joints, weights] = ['POSITION', 'JOINTS_0', 'WEIGHTS_0'].map((name) => part.getAttribute(name));
      const list = part.getIndices();
      if (!at || !joints || !weights || !list) throw new Error(`${source.file}: a part without bones`);
      triangles += list.getCount() / 3;
      for (let i = 0; i < list.getCount(); i++) {
        const corner = list.getScalar(i);
        const place = at.getElement(corner, []);
        const key = [first, columnOf(paint), ...place.map((value) => Math.round(value * 1e5))].join();
        let index = known.get(key);
        if (index === undefined) {
          index = corners.length;
          known.set(key, index);
          const shares = weights.getElement(corner, []);
          const all = joints
            .getElement(corner, [])
            .map((bone, k): [bone: number, share: number] => [first + bone, shares[k] ?? 0])
            .filter(([, share]) => share > 0)
            .toSorted((a, b) => b[1] - a[1]);
          corners.push({
            place: new Vector3(...place),
            face: new Vector3(),
            column: columnOf(paint),
            glow: glowOf(glow),
            follows: all,
          });
        }
        order.push(index);
      }
    }
  }
  return { corners, order, moves, rounds, falls, fallLong: fall.long, triangles };
}

const moved = ({ place, follows }: Corner, moves: readonly Matrix4[][], moment: number): Vector3 => {
  const [sum, one] = [new Vector3(), new Vector3()];
  let shares = 0;
  for (const [bone, share] of follows) {
    sum.addScaledVector(one.copy(place).applyMatrix4(moves[bone]?.[moment] as Matrix4), share);
    shares += share;
  }
  return sum.divideScalar(shares);
};

/** Bones whose corners stay where they are if they follow another are left out. */
function fewerBones(corners: readonly Corner[], moves: readonly Matrix4[][]): Map<number, number> {
  const mine = new Map<number, [Vector3, number][]>();
  for (const { place, follows } of corners)
    for (const [bone, share] of follows) mine.set(bone, [...(mine.get(bone) ?? []), [place, share]]);
  const used = [...mine.keys()].toSorted((a, b) => a - b);
  const [one, two] = [new Vector3(), new Vector3()];
  const costs = new Map<string, number>();
  const cost = (from: number, to: number): number => {
    const key = `${from},${to}`;
    let most = costs.get(key);
    if (most !== undefined) return most;
    most = 0;
    for (const [place, share] of mine.get(from) ?? [])
      for (const [i, move] of (moves[from] ?? []).entries())
        most = Math.max(
          most,
          share *
            one
              .copy(place)
              .applyMatrix4(move)
              .distanceTo(two.copy(place).applyMatrix4(moves[to]?.[i] as Matrix4)),
        );
    costs.set(key, most);
    return most;
  };
  const groups = new Map(used.map((bone) => [bone, [bone]]));
  for (;;) {
    let best: { from: number; to: number; most: number } | undefined;
    for (const [from, members] of groups)
      for (const to of groups.keys()) {
        if (from === to) continue;
        const most = Math.max(...members.map((bone) => cost(bone, to)));
        if (most < SLACK && (!best || most < best.most)) best = { from, to, most };
      }
    if (!best) break;
    groups.get(best.to)?.push(...(groups.get(best.from) ?? []));
    groups.delete(best.from);
  }
  return new Map([...groups].flatMap(([bone, members]) => members.map((member) => [member, bone] as const)));
}

/** Each shape's triangles in the order a graphics card reads best, one shape after the other, and the corners' new numbers. */
function inOrder(shapes: readonly Uint32Array[]): [list: number[], numbers: Map<number, number>] {
  const numbers = new Map<number, number>();
  const list: number[] = [];
  for (const shape of shapes) {
    const order = shape.slice();
    const [remap] = MeshoptEncoder.reorderMesh(order, true, true);
    const old = new Map([...remap.entries()].map(([from, to]) => [to, from]));
    for (const corner of order) {
      const from = old.get(corner) as number;
      if (!numbers.has(from)) numbers.set(from, numbers.size);
      list.push(numbers.get(from) as number);
    }
  }
  return [list, numbers];
}

export async function bakeMonster(kind: EnemyKind): Promise<BakedMonster> {
  await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
  const source = MONSTERS[kind];
  if (!source) throw new Error(`${kind} has no file of its own`);
  const {
    corners: raw,
    order,
    moves: rawMoves,
    rounds,
    falls,
    fallLong,
    triangles,
  } = await readMonster(new NodeIO(), source);

  // Ours: 1 to a side, its feet on the ground at 0, over its own middle while it walks.
  const [low, high] = [new Vector3(1e9, 1e9, 1e9), new Vector3(-1e9, -1e9, -1e9)];
  for (let moment = 0; moment < rounds; moment++)
    for (const corner of raw) {
      const at = moved(corner, rawMoves, moment);
      low.min(at);
      high.max(at);
    }
  const size = (2 * source.reach) / (high.x - low.x);
  const ours = new Matrix4()
    .makeScale(size, size, size)
    .multiply(new Matrix4().makeTranslation(-(low.x + high.x) / 2, -low.y, -(low.z + high.z) / 2));
  // Where a corner is before it moves is where the first moment has it, by the bone that holds most of it. So the numbers
  // of a move are small, and without one the shape is still whole.
  const holds = new Map<number, number>();
  for (const { follows } of raw) for (const [bone, share] of follows) holds.set(bone, (holds.get(bone) ?? 0) + share);
  const main = [...holds].toSorted((a, b) => b[1] - a[1])[0]?.[0] as number;
  const rest = ours.clone().multiply(rawMoves[main]?.[0] as Matrix4);
  const back = rest.clone().invert();
  const moves = rawMoves.map((each) => each.map((move) => ours.clone().multiply(move).multiply(back)));
  const corners: Corner[] = raw.map((corner) => ({ ...corner, place: corner.place.clone().applyMatrix4(rest) }));

  // The direction each corner faces: of all faces there, larger ones more; its own where an edge is sharp.
  const faces: Vector3[] = [];
  for (let i = 0; i < order.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => (corners[order[i + k] as number] as Corner).place) as [
      Vector3,
      Vector3,
      Vector3,
    ];
    faces.push(b.clone().sub(a).cross(c.clone().sub(a)));
  }
  const around = new Map<number, number[]>();
  for (const [i, corner] of order.entries()) around.set(corner, [...(around.get(corner) ?? []), Math.floor(i / 3)]);
  const sharp: Corner[] = [];
  const sharpOrder: number[] = [];
  const split = new Map<string, number>();
  for (const [i, corner] of order.entries()) {
    const own = (faces[Math.floor(i / 3)] as Vector3).clone().normalize();
    const face = new Vector3();
    for (const other of around.get(corner) ?? []) {
      const each = faces[other] as Vector3;
      if (each.clone().normalize().dot(own) >= EDGE) face.add(each);
    }
    face.normalize();
    const key = `${corner}:${face
      .toArray()
      .map((value) => Math.round(value * 8))
      .join()}`;
    let index = split.get(key);
    if (index === undefined) {
      index = sharp.length;
      split.set(key, index);
      sharp.push({ ...(corners[corner] as Corner), face });
    }
    sharpOrder.push(index);
  }

  // Bones that are needed, and two at most for a corner.
  const into = fewerBones(sharp, moves);
  const kept = [...new Set(into.values())].toSorted((a, b) => a - b);
  const slim = sharp.map((corner): Corner => {
    const shares = new Map<number, number>();
    for (const [bone, share] of corner.follows) {
      const to = kept.indexOf(into.get(bone) as number);
      shares.set(to, (shares.get(to) ?? 0) + share);
    }
    const two = [...shares].toSorted((a, b) => b[1] - a[1]).slice(0, 2);
    const all = two.reduce((sum, [, share]) => sum + share, 0);
    return { ...corner, follows: two.map(([bone, share]): [number, number] => [bone, share / all]) };
  });
  const slimMoves = kept.map((bone) => moves[bone] as Matrix4[]);
  let off = 0;
  for (let moment = 0; moment < rounds + falls + 2; moment++)
    for (const [i, corner] of slim.entries())
      off = Math.max(off, moved(corner, slimMoves, moment).distanceTo(moved(sharp[i] as Corner, moves, moment)));

  // Fewer triangles. An edge between two colours stays where it is.
  const places = new Float32Array(slim.flatMap(({ place }) => place.toArray()));
  const traits = new Float32Array(slim.flatMap(({ face, column }) => [...face.toArray(), ((column * 7) % 32) / 4]));
  const fewer = (from: Uint32Array, wanted: number, error: number, flags?: ('Prune' | 'Permissive')[]) =>
    MeshoptSimplifier.simplifyWithAttributes(
      from,
      places,
      3,
      traits,
      4,
      [0.3, 0.3, 0.3, 1],
      null,
      wanted * 3,
      error,
      flags,
    )[0];
  const all = new Uint32Array(sharpOrder);
  const near = fewer(all, source.near, 0.05);
  const far = fewer(near, source.far, 0.3, ['Prune', 'Permissive']);

  const { document, buffer, scene, write } = newFile(kind);
  const [list, remap] = inOrder([near, far]);
  const count = remap.size;
  const place = new Int16Array(count * 3);
  const face = new Int8Array(count * 4);
  const tone = new Uint8Array(count * 4);
  const bones = new Uint8Array(count * 4);
  const top = Math.max(...slim.map((corner) => moved(corner, slimMoves, 0).y));
  for (const [from, to] of remap) {
    const corner = slim[from] as Corner;
    place.set(
      corner.place.toArray().map((value) => Math.round(value * STEPS)),
      to * 3,
    );
    face.set(
      corner.face.toArray().map((value) => Math.round(value * 127)),
      to * 4,
    );
    // Darker towards the ground.
    const down = Math.min(1, Math.max(0, 1 - corner.place.y / top));
    tone.set([corner.column, Math.round(down * 31), corner.glow, 0], to * 4);
    const [one, two] = corner.follows as [[number, number], [number, number] | undefined];
    bones.set([one[0], two?.[0] ?? one[0], Math.round(one[1] * 255), 0], to * 4);
  }
  const accessor = (type: 'VEC3' | 'VEC4' | 'SCALAR', array: Int16Array | Int8Array | Uint8Array | Uint16Array) =>
    document
      .createAccessor()
      .setType(type)
      .setArray(array as Int16Array<ArrayBuffer>)
      .setBuffer(buffer);
  // Near ones first, then far ones: which are drawn is a matter of where one begins.
  const body = document
    .createPrimitive()
    .setAttribute('POSITION', accessor('VEC3', place))
    .setAttribute('_FACE', accessor('VEC4', face))
    .setAttribute('_TONE', accessor('VEC4', tone))
    .setAttribute('_BONES', accessor('VEC4', bones))
    .setIndices(accessor('SCALAR', new Uint16Array(list)));
  const columns = rounds + falls + 2;
  const table = new Int16Array(kept.length * 3 * columns * 4);
  let at = 0;
  for (const bone of slimMoves)
    for (let row = 0; row < 3; row++)
      for (const move of bone)
        for (let k = 0; k < 4; k++) {
          const value = Math.round((move.elements[k * 4 + row] as number) * STEPS);
          if (Math.abs(value) > 32767) throw new Error(`${kind} moves too far`);
          table[at++] = value;
        }
  const rows = document.createPrimitive().setMode(0).setAttribute('_ROWS', accessor('VEC4', table));
  // Whole numbers in the file: what they mean is for the reader (client/scene/reader.ts).
  scene
    .addChild(document.createNode('body').setMesh(document.createMesh('body').addPrimitive(body)))
    .addChild(document.createNode('moves').setMesh(document.createMesh('moves').addPrimitive(rows)))
    .setExtras({
      steps: STEPS,
      near: near.length,
      walk: rounds,
      fall: falls,
      fallMs: Math.round(fallLong * 1000),
      stride: source.stride,
      top: Math.round(top * 100) / 100,
    });
  return {
    file: await write(),
    triangles: [triangles, near.length / 3, far.length / 3],
    bones: [rawMoves.length, kept.length],
    off,
  };
}
