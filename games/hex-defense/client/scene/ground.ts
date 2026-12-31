// What takes longest of a land: its shapes, and how far each spot of the sea is from it. It is the same for each game on
// it, so who has the time makes it before it is needed, a step at a time (voyage.ts); else the scene does all at once.
import type { GameMap } from '../../rules/map.ts';
import { boundsOf } from './camera.ts';
import { type LandShape, landShapes, type Scenery, withIslets } from './land.ts';
import type { Pieces } from './pieces.ts';
import type { Steps } from './steps.ts';
import { findShore, NEAR, type Shore } from './water.ts';

/** For one scene: it gives the shapes back with all else it holds. */
export interface Ground {
  readonly scenery: Scenery;
  readonly squares: readonly LandShape[];
  readonly shore: Shore;
}

export function* layGroundOf(map: GameMap, pieces: Pieces): Steps<Ground> {
  const scenery = withIslets(map);
  yield;
  const squares = yield* landShapes(map, scenery, pieces);
  yield;
  return { scenery, squares, shore: yield* findShore(scenery, pieces, boundsOf(map), NEAR) };
}
