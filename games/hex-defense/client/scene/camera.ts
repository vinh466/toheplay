// Where the land is seen from: always from the same side and at the same lean, from anywhere and as near as one likes.
// How the player moves is in rig.ts.
import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import type { GameMap } from '../../rules/map.ts';
import { SQRT3, surfaceAt, toWorld } from './place.ts';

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
  /** The highest ground. */
  readonly highest: number;
}

export function boundsOf(map: Pick<GameMap, 'cells' | 'byKey'>): Bounds {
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
    highest: Math.max(...map.cells.map((cell) => surfaceAt(map, cell))),
  };
}

export const createCamera = (): PerspectiveCamera => new PerspectiveCamera(FIELD_OF_VIEW);

/** What the player looks at: a place on the ground, in the middle of the screen, and how near. */
export interface View {
  readonly x: number;
  readonly z: number;
  /** How wide a cell there is, in the screen's points. */
  readonly cell: number;
}

const HALF = Math.tan(MathUtils.degToRad(FIELD_OF_VIEW / 2));
/** How far away one stands to see a cell so wide on a screen of this height; and the other way round. */
const distanceFor = (cell: number, height: number): number => (SQRT3 * height) / (2 * HALF * cell);

/** What the HUD takes at each side of the picture, in the screen's points: the land leaves it free when all is shown. */
export interface Room {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}
export const NO_ROOM: Room = { top: 0, right: 0, bottom: 0, left: 0 };

/** Half of what a view shows, on the ground: across, and up and down. */
export const halfSeen = (cell: number, width: number, height: number) => ({
  across: ((width / cell) * SQRT3) / 2,
  down: ((height / cell) * SQRT3) / 2 / Math.sin(TILT),
});

/** The middle of the whole picture on the ground, and half of what is in it: also what lies under the HUD. */
export function pictured({ x, z, cell }: View, width: number, height: number, room: Room) {
  const unit = SQRT3 / cell / 2;
  return {
    x: x + (room.right - room.left) * unit,
    z: z + ((room.bottom - room.top) * unit) / Math.sin(TILT),
    ...halfSeen(cell, width, height),
  };
}

/** The camera shows a view in the middle of what the HUD leaves free, and the land goes on beneath the HUD. */
export function leaveRoom(camera: PerspectiveCamera, width: number, height: number, room: Room): void {
  const [freeWidth, freeHeight] = [width - room.left - room.right, height - room.top - room.bottom];
  camera.aspect = freeWidth / freeHeight;
  camera.setViewOffset(freeWidth, freeHeight, -room.left, -room.top, width, height);
}

/** Puts the camera where it sees a view; `height` is what the HUD leaves of the picture's. */
export function lookAt(camera: PerspectiveCamera, { x, z, cell }: View, height: number, { reach }: Bounds): void {
  const distance = distanceFor(cell, height);
  camera.position.set(x, Math.sin(TILT) * distance, z + Math.cos(TILT) * distance);
  camera.lookAt(x, 0, z);
  // Just before and just behind the land, wherever on it one looks: what is near in depth stays apart from afar.
  camera.near = Math.max(1, distance - reach * 2);
  camera.far = distance + reach * 2 + 60;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

/** Where a place is on the screen for a camera that shows its view in what the HUD leaves free. */
export function seenAt(camera: PerspectiveCamera, place: Vector3, width: number, height: number, room: Room) {
  const { x, y } = place.project(camera);
  return {
    x: room.left + ((x + 1) / 2) * (width - room.left - room.right),
    y: room.top + ((1 - y) / 2) * (height - room.top - room.bottom),
  };
}

/** The nearest view that shows the whole map, its middle in the middle of the screen. */
export function wholeView(bounds: Bounds, width: number, height: number): View {
  const camera = createCamera();
  camera.aspect = width / height;
  const { middle } = bounds;
  let z = middle.z;
  const corners = [bounds.left, bounds.right].flatMap((x) =>
    [bounds.top, bounds.bottom].flatMap((side) => [
      new Vector3(x, 0, side),
      new Vector3(x, side === bounds.top ? bounds.highest + 1.7 : -0.6, side),
    ]),
  );
  const fits = (distance: number): boolean => {
    const cell = distanceFor(distance, height);
    for (let i = 0; i < 4; i++) {
      lookAt(camera, { x: middle.x, z, cell }, height, bounds);
      const seen = corners.map((corner) => corner.clone().project(camera).y);
      z -= ((Math.max(...seen) + Math.min(...seen)) / 2) * distance * HALF * 1.15;
    }
    return corners.every((corner) => {
      const seen = corner.clone().project(camera);
      return Math.abs(seen.x) <= 0.985 && Math.abs(seen.y) <= 0.985;
    });
  };
  let near = 30;
  let far = 4000;
  for (let i = 0; i < 20; i++) {
    const half = (near + far) / 2;
    if (fits(half)) far = half;
    else near = half;
  }
  fits(far);
  return { x: middle.x, z, cell: distanceFor(far, height) };
}
