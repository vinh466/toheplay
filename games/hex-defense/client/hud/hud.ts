// The HUD as the game's flow sees it: it is given a list of things (what.ts), and tells which was pressed. It places the
// list (where.ts), draws it on a layer of its own over the land (paint.ts), and puts real buttons under what is drawn
// (press.ts). When its layer cannot be had, or the phone takes it away, the buttons show themselves and the game goes on.
import { WebGLRenderer } from 'three';
import type { ValueOf } from '../settings/list.ts';
import type { Copy } from '../ui/copy.ts';
import { el } from '../ui/dom.ts';
import { FAMILY } from './brush.ts';
import { createMotion } from './motion.ts';
import { createPainter, type Painter } from './paint.ts';
import { createHands } from './press.ts';
import { SKINS } from './skins.ts';
import type { Thing } from './what.ts';
import { FINGER, type Glass, MORE, type Placed, stand, type WidthOf } from './where.ts';

export interface Hud {
  readonly element: HTMLElement;
  /** Another picture is needed: something moves, or a finger came. */
  readonly busy: boolean;
  /** How often it was drawn, for the test that it rests. */
  readonly drawn: number;
  wear(palette: ValueOf<'palette'>): void;
  resize(glass: Glass): void;
  /** What is on the screen from now on. `isOver`: it covers the land, and is all there is. */
  show(things: readonly Thing[], isOver?: boolean): void;
  /** Draws what has changed, if anything has. */
  draw(now: number): void;
  focus(id: string): boolean;
  dispose(): void;
}
export interface HudOf {
  readonly copy: Copy;
  readonly calm: boolean;
  /** The page's own elements that the list may name, by their ids. */
  readonly parts: Readonly<Record<string, HTMLElement>>;
  press(id: string): void;
  /** The button that had the keys has gone. */
  lost(): void;
}

/** Past 2 dots a point the eye gains little, and the phone holds the layer in its memory. */
const MOST_DOTS = 2;

/** Asks for the letters now, so that they are there with the first picture. */
export const loadLetters = (): Promise<unknown> =>
  Promise.all([600, 800].map((weight) => document.fonts.load(`${weight} 16px "${FAMILY}"`, 'aạ')));

export function createHud({ copy, calm, parts, press, lost }: HudOf): Hud {
  const element = el('div', 'hud');
  const canvas = el('canvas', 'layer');
  canvas.setAttribute('aria-hidden', 'true');
  let glass: Glass = { width: 1, height: 1, insets: { top: 0, right: 0, bottom: 0, left: 0 }, measure: 1 };
  let things: readonly Thing[] = [];
  let placed: readonly Placed[] = [];
  let key = '';
  let stale = true;
  let drawn = 0;
  /** Dots of the layer in a point of the page. */
  let dots = 1;
  const pages = new Map<string, number>();
  const motion = createMotion(calm);

  let renderer: WebGLRenderer | undefined;
  let painter: Painter | undefined;
  try {
    // No smoothing of its own: every shape is smooth by itself.
    renderer = new WebGLRenderer({ canvas, alpha: true, antialias: false, depth: true, powerPreference: 'low-power' });
    renderer.setClearColor(0, 0);
    painter = createPainter(renderer, motion);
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
    touched: () => {
      stale = true;
    },
    press(id) {
      if (!id.startsWith(MORE)) {
        press(id);
        return;
      }
      pages.set(id, (pages.get(id) ?? 0) + 1);
      place();
    },
  });
  element.append(...Object.values(parts), hands.element);
  if (painter) element.prepend(canvas);

  /** Without the letters' real widths, a little more than they could be. */
  const widthOf: WidthOf = painter?.widthOf ?? ((text, { size }) => text.length * size * 0.62);

  function place(): void {
    const next = stand(things, { glass, widthOf, copy, pages });
    const nextKey = JSON.stringify([next, glass]);
    if (nextKey === key) return;
    [key, placed, stale] = [nextKey, next, true];
    const { measure } = glass;
    hands.show(placed, measure);
    painter?.show(placed);
    for (const [id, part] of Object.entries(parts)) {
      const { box, ratio } = placed.find((thing) => thing.id === id) ?? {};
      part.hidden = !box;
      if (!box) continue;
      part.style.translate = `${box.x * measure}px ${box.y * measure}px`;
      part.style.width = `${box.w * measure}px`;
      // A part without a shape of its own is as high as its words, and says so (`height` in what.ts).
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
    dispose() {
      painter?.dispose();
      renderer?.dispose();
    },
  };
}
