// The HUD as the game's flow sees it: it is given a list of things (what.ts), and tells which was pressed. It places the
// list (where.ts), draws it on a layer of its own over the land (paint.ts), and puts real buttons under what is drawn
// (press.ts). When its layer cannot be had, or the phone takes it away, the buttons show themselves and the game goes on.
import { WebGLRenderer } from 'three';
import type { Pieces } from '../scene/pieces.ts';
import type { Block } from '../scene/place.ts';
import type { ValueOf } from '../settings/list.ts';
import type { Copy } from '../ui/copy.ts';
import { el } from '../ui/dom.ts';
import { FAMILY } from './brush.ts';
import { createMotion } from './motion.ts';
import type { Side, Way } from './near.ts';
import { createPainter, type Kit, type LateFaces, type Painter } from './paint.ts';
import { createHands } from './press.ts';
import { SKINS } from './skins.ts';
import { PLACE_TITLE } from './title.ts';
import type { Thing } from './what.ts';
import {
  type Box,
  FINGER,
  type Glass,
  glideFor,
  MORE,
  type Placed,
  type Placer,
  stand,
  type WidthOf,
} from './where.ts';

export interface Hud {
  readonly element: HTMLElement;
  /** Another picture is needed: something moves, or a finger came. */
  readonly busy: boolean;
  /** How often it was drawn, for the test that it rests. */
  readonly drawn: number;
  wear(palette: ValueOf<'palette'>): void;
  /** Screens in a file of their own came: where their things stand, and how they look. */
  learn(placers: readonly Placer[], faces: (kit: Kit) => LateFaces): void;
  /** Another element of the page takes this name: another land has another small map. */
  adopt(id: string, part: HTMLElement): void;
  resize(glass: Glass): void;
  /** What is on the screen from now on. `isOver`: it covers the land, and is all there is. */
  show(things: readonly Thing[], isOver?: boolean): void;
  /** Where the chosen block is, in the page's points, and how what belongs to it stands around it; or none is chosen. */
  near(block: Block | undefined, way: Way): void;
  /**
   * How far the block should move so that all of `things` fits, if it were there. `isNew`: the card may take another side
   * of it than before.
   */
  glide(things: readonly Thing[], block: Block, way: Way, isNew: boolean): { readonly x: number; readonly y: number };
  /** The models to take the pictures of the towers from. */
  dress(pieces: Pieces): void;
  /** These will be on the glass soon: takes a picture of one that has none yet. */
  meet(keys: readonly string[]): void;
  /** Draws what has changed, if anything has. */
  draw(now: number): void;
  focus(id: string): boolean;
  /** Where something stands on the glass, in the page's points; nothing if it is not there. */
  boxOf(id: string): Box | undefined;
  dispose(): void;
}
export interface HudOf {
  readonly copy: Copy;
  readonly calm: boolean;
  /** `isByHand`: by a finger or a mouse, not by a key. */
  press(id: string, isByHand: boolean): void;
  /** A mouse came to a button, or left it. */
  point(id: string, isOn: boolean): void;
  /** The button that had the keys has gone. */
  lost(): void;
}

/** Past 2 dots a point the eye gains little, and the phone holds the layer in its memory. */
const MOST_DOTS = 2;

/** Asks for the letters now, so that they are there with the first picture. */
export const loadLetters = (): Promise<unknown> =>
  Promise.all([600, 800].map((weight) => document.fonts.load(`${weight} 16px "${FAMILY}"`, 'aạ')));

export function createHud({ copy, calm, press, point, lost }: HudOf): Hud {
  const element = el('div', 'hud');
  const canvas = el('canvas', 'layer');
  canvas.setAttribute('aria-hidden', 'true');
  let glass: Glass = { width: 1, height: 1, insets: { top: 0, right: 0, bottom: 0, left: 0 }, measure: 1 };
  /** The page's own elements that the list may name. */
  const parts = new Map<string, HTMLElement>();
  let things: readonly Thing[] = [];
  let placed: readonly Placed[] = [];
  let key = '';
  let block: Block | undefined;
  let way: Way = 'updown';
  /** Where the card stands: it does not change its side while one looks. */
  let side: Side | undefined;
  let stale = true;
  let drawn = 0;
  /** Dots of the layer in a point of the page. */
  let dots = 1;
  const pages = new Map<string, number>();
  const placers: Placer[] = [PLACE_TITLE];
  const motion = createMotion(calm);

  let renderer: WebGLRenderer | undefined;
  let painter: Painter | undefined;
  try {
    // No smoothing of its own: every shape is smooth by itself.
    renderer = new WebGLRenderer({ canvas, alpha: true, antialias: false, depth: true, powerPreference: 'low-power' });
    renderer.setClearColor(0, 0);
    painter = createPainter(renderer, motion, copy);
  } catch {
    renderer = undefined;
  }
  const setPlain = (isPlain: boolean) => element.classList.toggle('plain', isPlain);
  setPlain(!painter);
  let isLost = false;
  canvas.addEventListener('webglcontextlost', () => {
    isLost = true;
    setPlain(true);
  });
  canvas.addEventListener('webglcontextrestored', () => {
    isLost = false;
    setPlain(false);
    // Pictures taken meanwhile are empty.
    painter?.forget();
    stale = true;
  });

  const hands = createHands({
    lost,
    point,
    touched: () => {
      stale = true;
    },
    press(id, isByHand) {
      if (!id.startsWith(MORE)) {
        press(id, isByHand);
        return;
      }
      pages.set(id, (pages.get(id) ?? 0) + 1);
      place();
    },
  });
  element.append(hands.element);
  if (painter) element.prepend(canvas);

  /** Without the letters' real widths, a little more than they could be. */
  const widthOf: WidthOf = painter?.widthOf ?? ((text, { size }) => text.length * size * 0.62);

  function place(): void {
    const next = stand(things, { glass, widthOf, copy, pages, placers, near: block && { block, way, side } });
    const nextKey = JSON.stringify([next, glass]);
    if (nextKey === key) return;
    [key, placed, stale] = [nextKey, next, true];
    const { measure } = glass;
    hands.show(placed, measure);
    painter?.show(placed);
    for (const [id, part] of parts) {
      const { box, ratio, isFaint = false } = placed.find((thing) => thing.id === id) ?? {};
      part.hidden = !box;
      if (!box) continue;
      part.style.translate = `${box.x * measure}px ${box.y * measure}px`;
      part.style.width = `${box.w * measure}px`;
      part.classList.toggle('faint', isFaint);
      part.style.height = ratio ? `${box.h * measure}px` : '';
    }
  }

  const fonts = loadLetters().then(
    () => {
      painter?.forget();
      key = '';
      place();
    },
    // The browser's own letters do.
    () => {},
  );
  void fonts;

  return {
    element,
    get busy() {
      return stale || (painter?.moving ?? false);
    },
    get drawn() {
      return drawn;
    },
    wear(palette) {
      const skin = SKINS[palette];
      painter?.wear(skin);
      stale = true;
      const { plate, tile, next, off } = skin.stuffs;
      const style = document.documentElement.style;
      for (const [name, colour] of Object.entries({
        plate: plate.face,
        'plate-low': plate.low,
        ink: plate.ink,
        soft: skin.soft,
        bad: skin.bad,
        tile: tile.face,
        'tile-low': tile.low,
        'on-tile': tile.ink,
        go: next.face,
        'go-low': next.low,
        'on-go': next.ink,
        off: off.face,
        'on-off': off.ink,
      }))
        style.setProperty(`--${name}`, colour);
    },
    learn(more, faces) {
      placers.push(...more);
      painter?.learn(faces);
      key = '';
      place();
    },
    adopt(id, part) {
      const old = parts.get(id);
      // In its place, for what comes later lies over what is before it.
      if (old) old.replaceWith(part);
      else hands.element.before(part);
      parts.set(id, part);
      part.hidden = true;
      key = '';
    },
    resize(next) {
      glass = next;
      document.documentElement.style.setProperty('--measure', String(next.measure));
      document.documentElement.style.setProperty('--finger', `${FINGER}px`);
      dots = Math.min(window.devicePixelRatio, MOST_DOTS);
      renderer?.setSize(Math.round(next.width * dots), Math.round(next.height * dots), false);
      place();
      stale = true;
    },
    show(next, isOver = false) {
      things = next;
      hands.element.setAttribute('role', isOver ? 'dialog' : 'group');
      const title = isOver ? next.find(({ place }) => place === 'head' || place === 'sheet')?.id : undefined;
      hands.element.setAttribute('aria-labelledby', title ?? '');
      place();
    },
    near(next, how) {
      [block, way] = [next, how];
    },
    glide(list, at, how, isNew) {
      const near = { block: at, way: how, side: isNew ? undefined : side };
      const found = glideFor(list, { glass, widthOf, copy, pages, placers, near });
      side = found.side;
      return found;
    },
    dress(pieces) {
      painter?.dress(pieces);
      stale = true;
    },
    meet(keys) {
      if (painter?.meet(keys)) stale = true;
    },
    draw(now) {
      if (!painter || isLost || (!stale && !painter.moving)) {
        stale = false;
        return;
      }
      stale = false;
      drawn += 1;
      const { width, height, measure } = glass;
      painter.draw(now, width / measure, height / measure, dots * measure, hands.touchOf);
    },
    focus: hands.focus,
    boxOf(id) {
      const box = placed.find((thing) => thing.id === id)?.box;
      const { measure } = glass;
      return box && { x: box.x * measure, y: box.y * measure, w: box.w * measure, h: box.h * measure };
    },
    dispose() {
      painter?.dispose();
      renderer?.dispose();
    },
  };
}
