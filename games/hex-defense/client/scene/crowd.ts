// One shape in many places, drawn in one call. It is filled again for each picture. Its room is taken once, for the most
// there can be, so nothing is made while playing; only what is filled goes to the graphics card.
import {
  type BufferGeometry,
  type Color,
  InstancedBufferAttribute,
  InstancedMesh,
  type Material,
  Object3D,
  type Scene,
} from 'three';

export interface Crowd {
  readonly mesh: InstancedMesh;
  clear(): void;
  /** Puts one more in the picture; past the room, nothing. */
  add(
    x: number,
    y: number,
    z: number,
    colour: Color,
    size?: number,
    height?: number,
    turn?: number,
    pose?: number,
  ): void;
  /** Sends what was added to the graphics card. */
  commit(): void;
  dispose(): void;
}

/** With `poses` each has a moment of its own in the table of moves (monsters.ts). */
export function createCrowd(
  scene: Scene,
  geometry: BufferGeometry,
  material: Material,
  room: number,
  { poses: hasPoses = false } = {},
): Crowd {
  const poses = hasPoses ? new InstancedBufferAttribute(new Float32Array(room), 1) : undefined;
  if (poses) geometry.setAttribute('pose', poses);
  const mesh = new InstancedMesh(geometry, material, room);
  // There from the start: the first one in the picture needs no other shader.
  mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(room * 3), 3);
  // The instances move about the whole map, so the mesh's own bounds say nothing.
  mesh.frustumCulled = false;
  mesh.count = 0;
  scene.add(mesh);
  const slot = new Object3D();
  return {
    mesh,
    clear() {
      mesh.count = 0;
    },
    add(x, y, z, colour, size = 1, height = size, turn = 0, pose = 0) {
      if (mesh.count >= room) return;
      slot.position.set(x, y, z);
      slot.rotation.set(0, turn, 0);
      slot.scale.set(size, height, size);
      slot.updateMatrix();
      mesh.setMatrixAt(mesh.count, slot.matrix);
      mesh.setColorAt(mesh.count, colour);
      poses?.setX(mesh.count, pose);
      mesh.count += 1;
    },
    commit() {
      if (mesh.count === 0) return;
      for (const values of [mesh.instanceMatrix, mesh.instanceColor, poses]) {
        if (!values) continue;
        values.clearUpdateRanges();
        values.addUpdateRange(0, mesh.count * values.itemSize);
        values.needsUpdate = true;
      }
    },
    dispose() {
      scene.remove(mesh);
      geometry.dispose();
      mesh.dispose();
    },
  };
}
