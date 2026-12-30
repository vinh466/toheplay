// From a point of the picture to a cell and back, with the camera of the game (client/scene/camera.ts). The scene's own
// `pick` finds only what is land; here one also paints on the sea.
import { Raycaster, Vector2, Vector3 } from 'three';
import { type Bounds, createCamera, leaveRoom, lookAt, NO_ROOM, type View } from '../../client/scene/camera.ts';
import { SEA, toHex, toWorld } from '../../client/scene/place.ts';
import type { Hex } from '../../rules/hex.ts';

export interface Point {
  readonly x: number;
  readonly y: number;
}
/** How high the ground of a cell is; the sea's for one that is no land. */
export type HeightOf = (hex: Hex) => number;

export interface Aim {
  /** Looks from where the scene does. */
  look(view: View, width: number, height: number, bounds: Bounds): void;
  /** The cell one sees at a point, land or sea. */
  cellAt(at: Point, heightOf: HeightOf): Hex;
  /** Where a place beside a cell's middle is seen; without one, the middle. */
  pointOf(hex: Hex, height: number, beside?: Point): Point;
}

const STEP = 0.05;

export function createAim(): Aim {
  const camera = createCamera();
  const ray = new Raycaster();
  const place = new Vector3();
  let [width, height, highest] = [1, 1, 0];
  return {
    look(view, wide, high, bounds) {
      [width, height, highest] = [wide, high, bounds.highest];
      leaveRoom(camera, width, height, NO_ROOM);
      lookAt(camera, view, height, bounds);
    },
    cellAt({ x, y }, heightOf) {
      ray.setFromCamera(new Vector2((x / width) * 2 - 1, 1 - (y / height) * 2), camera);
      const { origin, direction } = ray.ray;
      const hexAt = (level: number): Hex => {
        const far = (level - origin.y) / direction.y;
        return toHex(origin.x + direction.x * far, origin.z + direction.z * far);
      };
      // From above down to the sea: what is seen first is what is meant.
      for (let level = Math.max(highest, SEA); level > SEA; level -= STEP) {
        const hex = hexAt(level);
        if (heightOf(hex) >= level) return hex;
      }
      return hexAt(SEA);
    },
    pointOf({ q, r }, level, beside = { x: 0, y: 0 }) {
      const { x, z } = toWorld(q, r);
      place.set(x + beside.x, level, z + beside.y).project(camera);
      return { x: ((place.x + 1) / 2) * width, y: ((1 - place.y) / 2) * height };
    },
  };
}
