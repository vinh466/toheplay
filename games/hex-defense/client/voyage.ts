// Out on the sea between the islands: opens and closes their scene (scene/islands.ts), which has the picture to itself
// meanwhile, and lets a finger, a wheel and the flow move over it. The land that was left waits as it is.
import type { WebGLRenderer } from 'three';
import { seaRoom } from './hud/journey-where.ts';
import { type Glass, standsUpright } from './hud/where.ts';
import { createCamera } from './scene/camera.ts';
import { type Ground, layGroundOf } from './scene/ground.ts';
import { createIslands, type Islands, MAKING_MS, type Shore } from './scene/islands.ts';
import { createStock, type Isle, type StockOf } from './scene/isle.ts';
import { BETWEEN, createOpenSea, type OpenSea } from './scene/open-sea.ts';
import type { Pieces } from './scene/pieces.ts';
import { atOnce, type Steps } from './scene/steps.ts';
import { cameraOver, type Warming, warm } from './scene/warm.ts';
import { el } from './ui/dom.ts';

export interface Voyage {
  /** What takes the finger, for the HUD to lay under its things. */
  readonly element: HTMLElement;
  readonly isOpen: boolean;
  /** Another picture is needed. */
  readonly busy: boolean;
  /** It may be opened soon, at this island: makes a little more of what is seen then. Costs nothing once it is made. True:
   * something of it was drawn, so the land must be drawn once more before anyone sees it. */
  makeReady(road: readonly Shore['land'][], at: number): boolean;
  /** One plays: the graphics card is the land's. */
  rest(): void;
  /** One may go down to this land next: its ground is made a little at a time, whenever nothing moves. */
  lookAt(land: Shore['land'] | undefined): void;
  /** The ground of a land, if it was begun with the shapes there are now: what is left of it is done at once. It is for
   * one scene only. */
  groundOf(land: Shore['land']): Ground | undefined;
  open(shores: readonly Shore[], picked: number, glass: Glass): void;
  close(): void;
  fit(glass: Glass): void;
  draw(now: number): void;
  /** Nothing else moves, but the mist does. */
  drift(now: number): void;
  /** Draws it as it is, and nothing moves on. */
  show(): void;
  places(): readonly { readonly x: number; readonly y: number }[];
  goTo(index: number): void;
  /** The middle of the chosen island on the glass. */
  middle(): { readonly x: number; readonly y: number } | undefined;
}
export interface VoyageOf extends Pick<StockOf, 'pieces' | 'isFine'> {
  readonly renderer: WebGLRenderer;
  readonly calm: boolean;
  /** The hub lets the game go on. */
  isAwake(): boolean;
  /** The finger that went down last did so twice. */
  isDouble(): boolean;
  /** An island was touched, or the sea came to rest at one. */
  pick(index: number): void;
  /** One will be on this land, or on the one that is there: who comes first may have a picture taken, one at a time. */
  meet(land: Shore['land'] | undefined): void;
}

/** A finger that went no farther than this has tapped. */
const TAP = 9;
/** Its speed is that of the last moments. */
const SPEED_MS = 90;

export function createVoyage({ renderer, calm, pieces, isFine, isAwake, isDouble, pick, meet }: VoyageOf): Voyage {
  const element = el('div', 'sea');
  let islands: Islands | undefined;
  let stale = false;
  const stock = createStock({
    ...{ pieces, isFine },
    changed: () => {
      stale = true;
    },
  });
  let finger: { readonly id: number; readonly from: Spot; last: Spot; way: Spot[]; isDrag: boolean } | undefined;

  const spotOf = ({ clientX, clientY, timeStamp }: MouseEvent): Spot => {
    const { left, top } = element.getBoundingClientRect();
    return { x: clientX - left, y: clientY - top, at: timeStamp };
  };
  // Listened to on the sea's own element, which is there once for the whole page.
  element.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || !isAwake() || finger) return;
    element.setPointerCapture(event.pointerId);
    const from = spotOf(event);
    finger = { id: event.pointerId, from, last: from, way: [from], isDrag: false };
  });
  element.addEventListener('pointermove', (event) => {
    if (!finger || event.pointerId !== finger.id || !isAwake()) return;
    const at = spotOf(event);
    finger.isDrag ||= Math.hypot(at.x - finger.from.x, at.y - finger.from.y) > TAP;
    if (finger.isDrag) islands?.drag(at.x - finger.last.x, at.y - finger.last.y);
    finger.last = at;
    finger.way = [...finger.way.filter((spot) => at.at - spot.at < SPEED_MS), at];
  });
  element.addEventListener('pointerup', (event) => {
    if (!finger || event.pointerId !== finger.id) return;
    const { isDrag, last, way } = finger;
    finger = undefined;
    // The sea may have come under a finger that was still at the button that led here.
    if (!islands || !isAwake() || (!isDrag && isDouble())) return;
    const first = way[0] ?? last;
    const long = Math.max(16, last.at - first.at);
    const index = isDrag
      ? islands.nearest((last.x - first.x) / long, (last.y - first.y) / long)
      : islands.under(last.x, last.y);
    if (index !== undefined) pick(index);
  });
  element.addEventListener('pointercancel', () => {
    finger = undefined;
  });
  let turned = 0;
  element.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      if (!islands || !isAwake()) return;
      islands.drag(-event.deltaX, -event.deltaY);
      const now = ++turned;
      // It comes to rest at an island once the wheel does.
      setTimeout(() => {
        if (now === turned && islands && isAwake()) pick(islands.nearest(0, 0));
      }, 160);
    },
    { passive: false },
  );

  function fit(glass: Glass): void {
    const { width, height, measure } = glass;
    islands?.resize(width, height, seaRoom(glass), measure, standsUpright(width, height));
    stale = true;
  }

  /** Islands that were drawn once, so that they are on the glass at once when the sea opens; and who has their turn. */
  let warmed = new WeakSet<Isle>();
  let warming: { readonly isles: readonly Isle[]; readonly parts: Warming } | undefined;
  /** Without shadows the islands have other shaders. */
  let wasFine = isFine();
  function forget(): void {
    [warmed, warming] = [new WeakSet(), undefined];
  }
  // A phone may take the graphics memory back at any time. Three.js fills it again, but for the shadows, which are kept.
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    stock.castAgain();
    forget();
    stale = true;
  });
  /** A sea that nobody sees keeps the shaders for all that come. */
  let first: OpenSea | undefined;
  /** One part more; true if the glass has another picture now. */
  function makeWarm(near: readonly Isle[]): boolean {
    // Better models came, or the player is elsewhere: those islands are gone.
    if (!warming?.isles.every((isle) => near.includes(isle))) warming = undefined;
    const isles = near.filter((isle) => !warmed.has(isle));
    if (!warming && isles.length > 0) {
      const staged = isles.map((isle) => {
        isle.wear(false, 0);
        return { scene: isle.scene, camera: cameraOver(isle.bounds) };
      });
      const camera = createCamera();
      first ??= createOpenSea([{ x: 0, z: 0 }], [BETWEEN], () => true);
      warming = { isles, parts: warm(renderer, [{ scene: first.scene, camera }, ...staged]) };
      for (const isle of isles) warmed.add(isle);
    }
    if (!warming) return false;
    const { done, value } = warming.parts.next();
    if (done) warming = undefined;
    return value === true;
  }

  /** The land one looks at, its ground so far, and what it is made of. */
  let next: { readonly land: Shore['land']; readonly get: Pieces['get']; readonly steps: Steps<Ground> } | undefined;
  let ground: Ground | undefined;
  let chosen = 0;
  function lookAt(land: Shore['land'] | undefined): void {
    const { get } = pieces();
    if (land === next?.land && get === next?.get) return;
    [next, ground] = [land && { land, get, steps: layGroundOf(land.map, pieces()) }, undefined];
  }
  function layMore(): void {
    if (!next || ground) {
      meet(next?.land);
      return;
    }
    const until = performance.now() + MAKING_MS;
    do ground = next.steps.next().value ?? undefined;
    while (!ground && performance.now() < until);
  }

  return {
    element,
    get isOpen() {
      return islands !== undefined;
    },
    get busy() {
      return stale || (islands?.busy ?? false);
    },
    makeReady(road, at) {
      if (wasFine !== isFine()) forget();
      wasFine = isFine();
      const near = stock.ready(road, at);
      if (!near) stock.makeReady(road, at, MAKING_MS);
      else if (warming || near.some((isle) => !warmed.has(isle))) return makeWarm(near);
      else layMore();
      return false;
    },
    rest() {
      // Else it would go on with what is no longer there.
      warming = undefined;
      stock.rest();
    },
    lookAt,
    groundOf(land) {
      const isIt = land === next?.land && pieces().get === next.get;
      const all = isIt ? (ground ?? atOnce(next?.steps as Steps<Ground>)) : undefined;
      [next, ground] = [undefined, undefined];
      return all;
    },
    open(shores, picked, glass) {
      if (islands) return;
      // Before that of the land, which may turn to its own hour meanwhile (ui/style.css).
      const onSky = (own: string) => document.documentElement.style.setProperty('--sea-sky', own);
      islands = createIslands(renderer, shores, { calm, stock, onSky });
      islands.goTo(picked);
      chosen = picked;
      fit(glass);
    },
    close() {
      if (!islands) return;
      islands.dispose();
      document.documentElement.style.removeProperty('--sea-sky');
      [islands, finger] = [undefined, undefined];
    },
    fit,
    draw(now) {
      const was = stale;
      stale = false;
      islands?.draw(now, was);
    },
    drift(now) {
      islands?.drift(now);
      layMore();
    },
    show() {
      stale = false;
      islands?.show();
    },
    places: () => islands?.places() ?? [],
    goTo(index) {
      chosen = index;
      islands?.goTo(index);
    },
    middle: () => islands?.middleOf(chosen),
  };
}

interface Spot {
  readonly x: number;
  readonly y: number;
  readonly at: number;
}
