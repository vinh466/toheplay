// The first picture of a scene is the dearest by far: its shaders are made, its shapes go to the graphics card, its
// shadows are drawn. Who knows that a scene will be seen soon has all of that done before, a little with each picture.
import type { PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { type Bounds, createCamera, lookAt } from './camera.ts';
import { SQRT3 } from './place.ts';

/** What a scene is drawn with. */
export interface Staged {
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
}
/** One that has all of a land in its picture, however large that is. */
export function cameraOver(bounds: Bounds): PerspectiveCamera {
  const camera = createCamera();
  const { middle, reach } = bounds;
  lookAt(camera, { x: middle.x, z: middle.z, cell: SQRT3 / reach / 3 }, 1, bounds);
  return camera;
}

/** Tells after each part whether the glass has another picture now, which must be drawn over before anyone sees it. */
export type Warming = Generator<boolean, void, undefined>;

/** The browser may make shaders beside us; until it has, asking for one would hold us up. Not in Three's own types. */
const isMade = (program: object): boolean => (program as { isReady?(): boolean }).isReady?.() ?? true;

export function* warm(renderer: WebGLRenderer, staged: readonly Staged[]): Warming {
  for (const { scene, camera } of staged) {
    renderer.compile(scene, camera);
    yield false;
  }
  for (const program of [...(renderer.info.programs ?? [])]) {
    while (program.usedTimes > 0 && !isMade(program)) yield false;
    if (program.usedTimes === 0) continue;
    program.getUniforms();
    yield false;
  }
  for (const { scene, camera } of staged) {
    renderer.render(scene, camera);
    yield true;
  }
}
