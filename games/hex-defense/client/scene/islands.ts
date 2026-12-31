// The islands of the campaign in one sea: each is the land itself (isle.ts), as large as another, and the sea around
// them is one (open-sea.ts). It has the renderer to itself while it is open. Each island is drawn by a camera of its
// own: the one of the sea, moved to where it would be if that land were not small. So nothing of a land is changed, and
// going down to one ends where the player begins on it.
import { MathUtils, Vector3, type WebGLRenderer } from 'three';
import type { Level } from '../../rules/level.ts';
import {
  type Bounds,
  boundsOf,
  createCamera,
  leaveRoom,
  lookAt,
  pictured,
  type Room,
  seenAt,
  TILT,
  type View,
} from './camera.ts';
import { around, type Isle, MADE, mainHour, type Stock, seaAt } from './isle.ts';
import { BETWEEN, createOpenSea, type OpenSea, type Spot } from './open-sea.ts';
import { SQRT3 } from './place.ts';

export interface Shore {
  readonly land: Pick<Level, 'map' | 'look' | 'waves'>;
  readonly isOpen: boolean;
}
export interface Islands {
  /** It is on its way somewhere, or an island is still being made: another picture is needed. */
  readonly busy: boolean;
  /** `isUpright`: the way goes up the glass, else to the right. */
  resize(width: number, height: number, room: Room, unit: number, isUpright: boolean): void;
  /** Goes softly to an island. */
  goTo(index: number): void;
  /** A finger moves the sea by so many points of the page. */
  drag(right: number, down: number): void;
  /** Which island is nearest to where the view would come to rest, at this speed in points a millisecond. */
  nearest(speedRight: number, speedDown: number): number;
  /** The island under a point of the picture. */
  under(x: number, y: number): number | undefined;
  /** The view goes down to an island; `done` is told once, when it is there. */
  dive(index: number, done: () => void): void;
  /** Where each one's name belongs, in the page's points, and then where the way goes on after the last. */
  places(): { readonly x: number; readonly y: number }[];
  /** `isStale`: something of it looks another way since the last picture. */
  draw(now: number, isStale?: boolean): void;
  /** Nothing goes anywhere, and still the mist drifts and the lights of the way wander: a picture now and then. */
  drift(now: number): void;
  /** Draws it as it is: nothing moves on, and no way comes to its end. */
  show(): void;
  dispose(): void;
}

/** How wide each island is, whatever its land, so that a small one is no smaller to the finger. */
export const ACROSS = 6.4;
/** The last of them is still to come, and farther off. */
const FARTHER = 3.6;
/** From one to the next: along the way, and to the side in turn. Upright the way goes up, else to the right. */
const UPRIGHT = { along: 8.8, aside: 1.7 } as const;
const SIDEWAYS = { along: 7, aside: 1 } as const;
/** Points for one of the sea's lengths, at most. */
const LARGEST = 76;
/** An island and its water reach so far around its middle, and the land itself so far up from it. */
const REACH = 4.6;
const HALF_HIGH = 3;
/** Up to this many of the HUD's points the plate leaves nothing free beside it. */
const NARROW = 470;
/** Making one takes no longer of a picture than this, or than one step. */
export const MAKING_MS = 6;
const DIVE_MS = 620;
/** The view covers this much of what is left in so many milliseconds. */
const FOLLOWS_MS = 190;
/** A finger that lets go at speed still carries the sea so far, but never by more than from one island to the next. */
const CARRY_MS = 220;
/** While only the mist moves, thirty pictures a second are enough; and where one takes longer than this to be seen, a
 * fifth of the time is. */
const DRIFT_MS = 32;
const LONG_MS = 25;

/** Where the islands lie around the way, in the order of the campaign. */
const placeOf = (index: number, isUpright: boolean): Spot => {
  const { along, aside } = isUpright ? UPRIGHT : SIDEWAYS;
  const side = index % 2 === 0 ? -aside : aside;
  return isUpright ? { x: side, z: -index * along } : { x: index * along, z: side };
};
/** How far an island reaches down the picture from its middle, for one as wide as `ACROSS`. */
const sizeOf = ({ left, right, top, bottom }: Bounds, across: number) =>
  across / Math.max(right - left, (bottom - top) * 0.92);

export function createIslands(
  renderer: WebGLRenderer,
  shores: readonly Shore[],
  { calm, stock, onSky }: { readonly calm: boolean; readonly stock: Stock; onSky(colour: string): void },
): Islands {
  const camera = createCamera();
  /** Another one to find places with, which sees only what the HUD leaves free. */
  const scout = createCamera();
  /** And one for each island in turn. */
  const own = createCamera();
  const colours = [...shores.map(({ land }) => seaAt(mainHour(land))), seaAt('dusk')];
  let sea: OpenSea | undefined;
  onSky(`#${BETWEEN.getHexString()}`);

  let isUpright = true;
  let [width, height, unit] = [1, 1, 1];
  let room: Room = { top: 0, right: 0, bottom: 0, left: 0 };
  let picked = 0;
  let target: View = { x: 0, z: 0, cell: 50 };
  let view = target;
  let drawn: View | undefined;
  let last = 0;
  /** How long the last picture took, once the next was asked for. */
  let took: number | undefined;
  /** Seconds in which it moved. */
  let drifted = 0;
  let diving: { readonly index: number; readonly from: View; since: number; readonly done: () => void } | undefined;

  const lands = shores.map(({ land }) => land);
  const isleAt = (index: number): Isle => {
    const shore = shores[index];
    return shore ? stock.of(shore.land) : stock.farther();
  };
  const bounds = lands.map(({ map }) => boundsOf(map));
  /** The island in the middle of the picture. A finger may have gone far from the chosen one. */
  const here = () => nearestTo(view);
  /** Those around it; and the one that is still to come, if it is as near. */
  const near = (): number[] => around(here(), shores.length + 1, MADE);

  const freeWidth = () => width - room.left - room.right;
  const freeHeight = () => height - room.top - room.bottom;
  /** Points of the page for one of the sea's lengths. */
  const scale = (cell: number) => cell / SQRT3;
  /** The chosen one whole, and of its neighbours two thirds. */
  const cellFor = () => {
    const { along, aside } = isUpright ? UPRIGHT : SIDEWAYS;
    const both = 2 * along + ACROSS / 3;
    const whole = ACROSS + 2 * aside + 0.4;
    const [across, down] = isUpright ? [whole, both] : [both, whole];
    return Math.min(freeWidth() / across, freeHeight() / (down * Math.sin(TILT)), LARGEST * unit) * SQRT3;
  };
  /**
   * Where the view rests for an island: on the way, not over the island itself, for its neighbours are to be seen as
   * well. At the first one more of the way is seen, and less of the empty sea.
   */
  const restFor = (index: number): View => {
    const { x, z } = placeOf(index, isUpright);
    const { along } = isUpright ? UPRIGHT : SIDEWAYS;
    const inward = index === 0 && shores.length > 1 ? along * 0.14 : 0;
    // Its name stands under it.
    return { x: isUpright ? 0 : x + inward, z: 0.5 + (isUpright ? z - inward : 0), cell: cellFor() };
  };

  function arrange(): void {
    sea?.dispose();
    const spots = colours.map((_, index) => placeOf(index, isUpright));
    sea = createOpenSea(spots, colours, (index) => shores[index]?.isOpen === true);
  }

  const aim = (which: typeof camera, at: View) => lookAt(which, at, freeHeight(), FLAT);
  function show(): void {
    aim(camera, view);
    const seen = pictured(view, width, height, room);
    const time = calm ? 0 : drifted;
    // On a narrow glass the plate is as wide as it is, and what lies all under it would only show as a strip below.
    const isNarrow = isUpright && width < NARROW * unit;
    const lowest = isNarrow ? view.z + freeHeight() / scale(view.cell) / Math.sin(TILT) / 2 + HALF_HIGH : Infinity;
    sea?.drift(time, isNarrow ? lowest - HALF_HIGH : 1e4);
    // One picture of many: the sea first, then the islands, each over what is behind it.
    renderer.autoClear = false;
    if (sea) renderer.render(sea.scene, camera);
    const inSight = near()
      .map((index) => ({ index, at: placeOf(index, isUpright), isle: isleAt(index) }))
      .filter(
        ({ at, isle }) =>
          isle.isReady && Math.abs(at.x - seen.x) < seen.across + REACH && Math.abs(at.z - seen.z) < seen.down + REACH,
      )
      .filter(({ at }) => at.z < lowest)
      .toSorted((a, b) => a.at.z - b.at.z);
    for (const { index, at, isle } of inSight) {
      const shore = shores[index];
      isle.wear(!shore?.isOpen, time);
      stand(isle.bounds, at, shore ? ACROSS : FARTHER);
      renderer.clearDepth();
      renderer.render(isle.scene, own);
    }
    renderer.autoClear = true;
    drawn = view;
  }
  function drift(now: number): void {
    if (calm) return;
    // After a rest of the whole game it is neither slow nor far on.
    took ??= Math.min(200, now - last);
    if (now - last < (took > LONG_MS ? 5 * took : DRIFT_MS)) return;
    drifted += Math.min(1000, now - last) / 1000;
    [last, took] = [now, undefined];
    show();
  }
  /** Puts the camera of an island where it sees it as large and as far as it lies in the sea. */
  function stand(land: Bounds, at: Spot, across: number): void {
    const size = sizeOf(land, across);
    const { middle, reach } = land;
    own.copy(camera);
    own.position.set(
      (camera.position.x - at.x) / size + middle.x,
      camera.position.y / size,
      (camera.position.z - at.z) / size + middle.z,
    );
    const away = own.position.distanceTo(middle);
    [own.near, own.far] = [Math.max(1, away - 2 * reach), away + 2 * reach];
    own.updateProjectionMatrix();
    own.updateMatrixWorld();
  }
  const seen = (x: number, y: number, z: number) => seenAt(scout, new Vector3(x, y, z), width, height, room);
  const held = (at: View): View => {
    const end = placeOf(shores.length, isUpright);
    return isUpright
      ? { ...at, x: MathUtils.clamp(at.x, -2, 2), z: MathUtils.clamp(at.z, end.z, 2) }
      : { ...at, x: MathUtils.clamp(at.x, -2, end.x), z: MathUtils.clamp(at.z, -1.5, 1.5) };
  };
  const nearestTo = ({ x, z }: View): number => {
    const far = (index: number) => {
      const place = restFor(index);
      return Math.hypot(place.x - x, place.z - z);
    };
    return shores.reduce((best, _, i) => (far(i) < far(best) ? i : best), 0);
  };
  const moved = (from: View, right: number, down: number): View =>
    held({ ...from, x: from.x - right / scale(from.cell), z: from.z - down / scale(from.cell) / Math.sin(TILT) });

  return {
    get busy() {
      return (
        drawn !== view || view !== target || diving !== undefined || near().some((index) => !isleAt(index).isReady)
      );
    },
    resize(nextWidth, nextHeight, nextRoom, nextUnit, nextUpright) {
      [width, height, room, unit] = [nextWidth, nextHeight, nextRoom, nextUnit];
      leaveRoom(camera, width, height, room);
      scout.aspect = freeWidth() / freeHeight();
      const isTurned = nextUpright !== isUpright;
      isUpright = nextUpright;
      if (!sea || isTurned) arrange();
      target = restFor(picked);
      view = target;
      drawn = undefined;
    },
    goTo(index) {
      picked = index;
      // There is always the one that is looked at.
      isleAt(index).finish();
      target = restFor(index);
      if (calm || drawn === undefined) view = target;
    },
    drag(right, down) {
      target = moved(view, right, down);
      view = target;
    },
    nearest(right, down) {
      const most = (isUpright ? UPRIGHT : SIDEWAYS).along * scale(view.cell);
      const carry = Math.min(CARRY_MS, most / Math.max(Math.hypot(right, down), 1e-6));
      return nearestTo(moved(view, right * carry, down * carry));
    },
    under(x, y) {
      aim(scout, view);
      let best: { index: number; off: number } | undefined;
      shores.forEach((_, index) => {
        const place = placeOf(index, isUpright);
        const at = seen(place.x, 0.2, place.z);
        const off = Math.hypot(at.x - x, (at.y - y) / Math.sin(TILT)) / scale(view.cell);
        if (off < ACROSS * 0.56 && (!best || off < best.off)) best = { index, off };
      });
      return best?.index;
    },
    dive(index, done) {
      if (diving) return;
      if (calm) done();
      else diving = { index, from: view, since: 0, done };
    },
    places() {
      aim(scout, view);
      return colours.map((_, index) => {
        const { x, z } = placeOf(index, isUpright);
        const own = bounds[index] ?? stock.farther().bounds;
        const low = (own.bottom - own.middle.z) * sizeOf(own, bounds[index] ? ACROSS : FARTHER);
        // Under its near shore.
        return seen(x, 0, z + low + 0.35);
      });
    },
    draw(now, isStale = false) {
      const isMore = !diving && stock.makeReady(lands, here(), MAKING_MS);
      if (!isMore && !isStale && drawn === view && view === target && !diving) {
        // One is being made, and there is nothing new to see.
        drift(now);
        return;
      }
      const elapsed = Math.min(50, Math.max(0, now - last));
      [last, took] = [now, undefined];
      drifted += elapsed / 1000;
      if (diving) {
        if (diving.since === 0) diving.since = now;
        const share = Math.min(1, (now - diving.since) / DIVE_MS);
        const soft = share * share * (3 - 2 * share);
        const to = placeOf(diving.index, isUpright);
        const { from, done } = diving;
        view = {
          x: from.x + (to.x - from.x) * soft,
          z: from.z + (to.z - from.z) * soft,
          cell: from.cell * (1 + 2.4 * share * share),
        };
        target = view;
        if (share >= 1) {
          diving = undefined;
          done();
          return;
        }
      } else if (view !== target) {
        const part = 1 - Math.exp((-3 * elapsed) / FOLLOWS_MS);
        const [x, z, cell] = (['x', 'z', 'cell'] as const).map((of) => view[of] + (target[of] - view[of]) * part) as [
          number,
          number,
          number,
        ];
        const isThere = Math.hypot(target.x - x, target.z - z) < 0.004 && Math.abs(target.cell - cell) < 0.1;
        view = isThere ? target : { x, z, cell };
      }
      show();
    },
    drift,
    show,
    dispose() {
      sea?.dispose();
      stock.rest();
    },
  };
}

/** The sea is level, and has no edge near by. */
const FLAT: Bounds = { left: 0, right: 0, top: 0, bottom: 0, middle: new Vector3(), highest: 1, reach: 60 };
