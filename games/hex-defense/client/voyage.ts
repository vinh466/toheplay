// Out on the sea between the islands: opens and closes their scene (scene/islands.ts), which has the picture to itself
// meanwhile, and lets a finger, a wheel and the flow move over it. The land that was left waits as it is.
import type { WebGLRenderer } from 'three';
import { seaRoom } from './hud/journey-where.ts';
import { type Glass, standsUpright } from './hud/where.ts';
import { createIslands, type Islands, MAKING_MS, type Shore } from './scene/islands.ts';
import { createStock, type StockOf } from './scene/isle.ts';
import { el } from './ui/dom.ts';

export interface Voyage {
  /** What takes the finger, for the HUD to lay under its things. */
  readonly element: HTMLElement;
  readonly isOpen: boolean;
  /** Another picture is needed. */
  readonly busy: boolean;
  /** It may be opened soon, at this island: makes a little more of what is seen then. Costs nothing once it is made. */
  makeReady(road: readonly Shore['land'][], at: number): void;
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
  dive(index: number, done: () => void): void;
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
}

/** A finger that went no farther than this has tapped. */
const TAP = 9;
/** Its speed is that of the last moments. */
const SPEED_MS = 90;

export function createVoyage({ renderer, calm, pieces, isFine, isAwake, isDouble, pick }: VoyageOf): Voyage {
  const element = el('div', 'sea');
  let islands: Islands | undefined;
  /** The sky of the land, for the page around the picture, while the sea has its own. */
  let sky = '';
  let isDiving = false;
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
    if (event.button !== 0 || !isAwake() || isDiving || finger) return;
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
      if (!islands || !isAwake() || isDiving) return;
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

  return {
    element,
    get isOpen() {
      return islands !== undefined;
    },
    get busy() {
      return stale || (islands?.busy ?? false);
    },
    makeReady: (road, at) => void stock.makeReady(road, at, MAKING_MS),
    open(shores, picked, glass) {
      if (islands) return;
      const { style } = document.documentElement;
      sky = style.getPropertyValue('--sky');
      islands = createIslands(renderer, shores, { calm, stock, onSky: (own) => style.setProperty('--sky', own) });
      islands.goTo(picked);
      fit(glass);
    },
    close() {
      if (!islands) return;
      islands.dispose();
      document.documentElement.style.setProperty('--sky', sky);
      [islands, finger, isDiving] = [undefined, undefined, false];
    },
    fit,
    draw(now) {
      const was = stale;
      stale = false;
      islands?.draw(now, was);
    },
    drift: (now) => islands?.drift(now),
    show() {
      stale = false;
      islands?.show();
    },
    places: () => islands?.places() ?? [],
    goTo: (index) => islands?.goTo(index),
    dive(index, done) {
      if (!islands || isDiving) return;
      isDiving = true;
      islands.dive(index, done);
    },
  };
}

interface Spot {
  readonly x: number;
  readonly y: number;
  readonly at: number;
}
