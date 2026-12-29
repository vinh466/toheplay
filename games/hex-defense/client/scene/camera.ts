// Where the map is seen from. It shows the whole map, whatever the screen; `td-camera` lets it move.
import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import type { GameMap } from '../../rules/map.ts';
import { SQRT3, toWorld } from './place.ts';

/** How far the view leans from straight down: 90 is straight down (owner, 2026-12-28: 52). */
export const TILT = MathUtils.degToRad(52);
/** Narrow, so the far cells are nearly as large to the finger as the near ones. */
const FIELD_OF_VIEW = 8;

/** The land's edges on the ground. */
export interface Bounds {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
  readonly middle: Vector3;
  /** From the middle to beyond the farthest corner. */
  readonly reach: number;
}

export function boundsOf(map: GameMap): Bounds {
  const centres = map.cells.map((cell) => toWorld(cell.q, cell.r));
  const left = Math.min(...centres.map((p) => p.x)) - SQRT3 / 2;
  const right = Math.max(...centres.map((p) => p.x)) + SQRT3 / 2;
  const top = Math.min(...centres.map((p) => p.z)) - 1;
  const bottom = Math.max(...centres.map((p) => p.z)) + 1;
  return {
    left,
    right,
    top,
    bottom,
    middle: new Vector3((left + right) / 2, 0, (top + bottom) / 2),
    reach: Math.hypot(right - left, bottom - top) / 2 + 1,
  };
}

export const createCamera = (): PerspectiveCamera => new PerspectiveCamera(FIELD_OF_VIEW, 1, 20, 1000);

/** Puts the camera at the nearest place from which the whole map fits, its middle in the middle of the screen. */
export function frameMap(camera: PerspectiveCamera, bounds: Bounds, aspect: number): void {
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  const eye = new Vector3();
  const aim = bounds.middle.clone();
  const corners = [bounds.left, bounds.right].flatMap((x) =>
    [bounds.top, bounds.bottom].flatMap((z) => [
      new Vector3(x, 0, z),
      new Vector3(x, z === bounds.top ? 1.7 : -0.6, z),
    ]),
  );
  const fits = (distance: number): boolean => {
    for (let i = 0; i < 4; i++) {
      eye.set(0, Math.sin(TILT), Math.cos(TILT)).multiplyScalar(distance).add(aim);
      camera.position.copy(eye);
      camera.lookAt(aim);
      camera.updateMatrixWorld();
      const seen = corners.map((corner) => corner.clone().project(camera).y);
      aim.z -=
        ((Math.max(...seen) + Math.min(...seen)) / 2) *
        distance *
        Math.tan(MathUtils.degToRad(FIELD_OF_VIEW / 2)) *
        1.15;
    }
    return corners.every((corner) => {
      const seen = corner.clone().project(camera);
      return Math.abs(seen.x) <= 0.985 && Math.abs(seen.y) <= 0.985;
    });
  };
  let near = 30;
  let far = 900;
  for (let i = 0; i < 18; i++) {
    const half = (near + far) / 2;
    if (fits(half)) far = half;
    else near = half;
  }
  fits(far);
}
