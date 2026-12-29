// The marks for the finger: the chosen cell and the reach of its tower. They are for reading, not for looks: pure white,
// whatever the light, with a dark edge on pale grass.
import {
  BufferGeometry,
  CircleGeometry,
  Float32BufferAttribute,
  Mesh,
  MeshBasicMaterial,
  RingGeometry,
  type Scene,
} from 'three';

export interface Marks {
  /** Shows them on a cell's ground, or none. `reach` is 0 for no reach. */
  show(place: { readonly x: number; readonly z: number; readonly ground: number } | undefined, reach: number): void;
  dispose(): void;
}

/** A thin ring in the shape of a cell. */
function outline(outer: number, inner: number): BufferGeometry {
  const points: number[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i + Math.PI / 6;
    const b = a + Math.PI / 3;
    const at = (angle: number, radius: number) => [Math.cos(angle) * radius, 0, Math.sin(angle) * radius];
    points.push(...at(a, outer), ...at(b, inner), ...at(b, outer), ...at(a, outer), ...at(a, inner), ...at(b, inner));
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
  return geometry;
}

/** `level` is the height at which the reach lies, over the ground. */
export function createMarks(scene: Scene, level: number): Marks {
  const mark = (geometry: BufferGeometry, color: string, opacity = 1) =>
    new Mesh(
      geometry,
      new MeshBasicMaterial({ color, depthTest: false, opacity, toneMapped: false, transparent: true }),
    );
  const edge = mark(outline(1, 0.75), '#0a0e22', 0.7);
  const chosen = mark(outline(0.95, 0.8), '#ffffff');
  const range = mark(new RingGeometry(0.985, 1, 72).rotateX(-Math.PI / 2), '#ffffff');
  const disc = mark(new CircleGeometry(1, 72).rotateX(-Math.PI / 2), '#ffffff', 0.12);
  const all = [disc, range, edge, chosen];
  for (const [i, each] of all.entries()) {
    each.renderOrder = 2 + i;
    each.visible = false;
    scene.add(each);
  }
  return {
    show(place, reach) {
      chosen.visible = edge.visible = place !== undefined;
      range.visible = disc.visible = place !== undefined && reach > 0;
      if (!place) return;
      for (const each of [chosen, edge]) each.position.set(place.x, place.ground + 0.02, place.z);
      for (const each of [range, disc]) {
        each.position.set(place.x, level + 0.02, place.z);
        each.scale.setScalar(Math.max(0.01, reach));
      }
    },
    dispose() {
      scene.remove(...all);
      for (const each of all) {
        each.geometry.dispose();
        each.material.dispose();
      }
    },
  };
}
