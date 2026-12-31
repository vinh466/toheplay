// The middle of the Studio: the land as the game shows it, with the sketch over it, and the pointer on both. A new land
// comes as a new scene, which is drawn before the old one goes, so there is never an empty picture, and the view stays
// where it was. It knows no server and no worker; the flow (main.ts) tells it what to show and hears what was done.
import { boundsOf } from '../../client/scene/camera.ts';
import type { Pieces } from '../../client/scene/pieces.ts';
import { surfaceAt, toWorld } from '../../client/scene/place.ts';
import { createRenderer, createScene, type LevelScene } from '../../client/scene/scene.ts';
import { el } from '../../client/ui/dom.ts';
import type { State } from '../../rules/game.ts';
import { fromOffset, type Hex, sameHex } from '../../rules/hex.ts';
import type { Hour, Season } from '../../rules/level.ts';
import type { GameMap } from '../../rules/map.ts';
import type { Place } from '../../sketch/draw.ts';
import type { Said } from '../draft/faults.ts';
import type { Pin } from '../draft/points.ts';
import { createAim, type HeightOf, type Point } from './aim.ts';
import { type Frame, framed } from './framed.ts';
import { createMarks } from './marks.ts';
import { drawPaper, type PaperOf } from './paper.ts';

/** What a land took, in milliseconds: until the graphics card has its picture to draw, and until that is drawn. */
export interface Took {
  readonly handed: number;
  readonly full: number;
}

export interface Land {
  /** Without one there is the sea. */
  readonly map: GameMap | undefined;
  readonly frame: Frame;
  readonly keep: Place;
  readonly season: Season;
}

export interface Shown extends Omit<PaperOf, 'under'> {
  readonly pins: readonly Pin[];
  readonly chosenPin: Pin | undefined;
  readonly faults: readonly Said[];
  /** Where a line begins that has no second point yet. */
  readonly first: Hex | undefined;
  /** A brush is in the hand; it gives the cells it would paint. */
  readonly brush: ((middle: Hex) => readonly Hex[]) | undefined;
}

export interface StageOf {
  readonly pieces: Pieces;
  /** The brush goes over these cells: from where it was to where it is. */
  stroke(from: Hex, to: Hex): void;
  /** The brush, or the point, is let go. */
  release(): void;
  /** A cell is pressed without going anywhere. */
  tap(hex: Hex): void;
  drag(pin: Pin, to: Hex): void;
  choose(pin: Pin): void;
  nudge(pin: Pin, right: number, down: number): void;
  remove(pin: Pin): void;
}

export interface Stage {
  readonly element: HTMLElement;
  /** Another land; gives how long it took. */
  setLand(land: Land): Took;
  setHour(hour: Hour): void;
  show(what: Shown): void;
  /** Nearer or farther, about the middle. */
  zoom(by: number): void;
  showWhole(): void;
  /** Begins at a level: at its land if it has some, else near enough to paint. */
  start(): void;
  flyTo(hex: Hex): void;
  /** Where a cell is on the page: for tests. */
  where(hex: Hex): Point;
  /** No picture is still to come: the marks over the land stand where they belong. */
  readonly isDrawn: boolean;
}

/** How wide a cell is where one begins to paint. */
const FIRST_CELL = 34;
/** What one turn of the wheel does. */
const WHEEL = 0.0016;
/** The land as it stands: nobody plays here. */
const STILL = { phase: 'ready', step: 0, wave: 0, waveStep: 0, towers: [], foes: [], shots: [] } as unknown as State;

/** Throws where there is no 3D. */
export function createStage(on: StageOf): Stage {
  const renderer = createRenderer();
  const canvas = renderer.domElement;
  const paper = el('canvas', 'paper');
  const pen = paper.getContext('2d') as CanvasRenderingContext2D;
  const aim = createAim();
  const element = el('div', 'stage');
  element.tabIndex = -1;

  let scene: LevelScene | undefined;
  let land: GameMap | undefined;
  let bounds = boundsOf(framed(undefined, { columns: 1, rows: 1 }, [0, 0]));
  let hour: Hour = 'day';
  let shown: Shown | undefined;
  let size = { width: 1, height: 1 };
  let asked = 0;
  /** The picture of the land is not the one that is asked for. */
  let isOld = true;

  /** The cell under the pointer, for the brush to show itself. */
  let hovered: Hex | undefined;
  /** What the pointer does while it is down. The ground it aims at stays that of the beginning: land that rises under the
   * brush would else push it to another cell. */
  let held:
    | { readonly as: 'brush'; readonly heightOf: HeightOf; last: Hex }
    | { readonly as: 'pin'; readonly heightOf: HeightOf; readonly pin: Pin; last: Hex }
    | { readonly as: 'pan'; readonly isTap: boolean; readonly on: Hex; last: Point }
    | undefined;
  let isSpaceDown = false;

  const heightIn =
    (map: GameMap | undefined): HeightOf =>
    (hex) =>
      surfaceAt(map ?? { byKey: new Map() }, hex);
  const pointOf = (hex: Hex) => aim.pointOf(hex, Math.max(0, heightIn(land)(hex)));
  const isBrush = () => shown?.brush !== undefined && !isSpaceDown;

  const marks = createMarks({
    take: (pin, event) => {
      event.preventDefault();
      on.choose(pin);
      held = { as: 'pin', pin, heightOf: heightIn(land), last: fromOffset(...pin.at) };
      element.setPointerCapture(event.pointerId);
    },
    nudge: on.nudge,
    remove: on.remove,
    choose: on.choose,
  });
  element.append(canvas, paper, marks.element);

  function ask(): void {
    if (asked === 0) asked = requestAnimationFrame(draw);
  }
  /** By night one sees what the keep lights. What shows it is here by the next picture or a little later. */
  function light(of: LevelScene | undefined): void {
    if (hour !== 'night') return;
    void of?.loadLight().then(() => {
      isOld = true;
      ask();
    });
  }
  function draw(): void {
    cancelAnimationFrame(asked);
    asked = 0;
    if (!scene || !shown) return;
    const { view } = scene.view;
    // While only the pointer or the sketch moves, the land stays as it is: drawing it again would hold up the next one.
    if (isOld || scene.busy) scene.draw(STILL, 0, 0, undefined);
    isOld = false;
    aim.look(view, size.width, size.height, bounds);
    pen.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    pen.clearRect(0, 0, size.width, size.height);
    const { first, brush } = shown;
    const under = [...(isBrush() && hovered ? (brush?.(hovered) ?? []) : []), ...(first ? [first] : [])];
    drawPaper(pen, aim, view.cell, { ...shown, under }, heightIn(land));
    marks.place(pointOf);
  }
  function fit(): void {
    const { width, height } = element.getBoundingClientRect();
    if (width === 0 || height === 0) return;
    size = { width, height };
    paper.width = width * devicePixelRatio;
    paper.height = height * devicePixelRatio;
    scene?.resize(width, height);
    isOld = true;
    // At once: a canvas that got a new size is empty.
    draw();
  }
  new ResizeObserver(fit).observe(element);

  const at = ({ clientX, clientY }: MouseEvent): Point => {
    const box = element.getBoundingClientRect();
    return { x: clientX - box.left, y: clientY - box.top };
  };
  const cursor = () => {
    const isPan = held?.as === 'pan';
    element.style.cursor = isPan ? 'grabbing' : isBrush() ? 'crosshair' : isSpaceDown ? 'grab' : 'default';
  };

  element.addEventListener('pointerdown', (event) => {
    if (held || !scene || (event.target as Element).closest('.pin, .wrong')) return;
    const point = at(event);
    element.setPointerCapture(event.pointerId);
    if (event.button === 0 && isBrush()) {
      const heightOf = heightIn(land);
      const last = aim.cellAt(point, heightOf);
      held = { as: 'brush', heightOf, last };
      on.stroke(last, last);
    } else {
      const isTap = event.button === 0 && !isSpaceDown;
      held = { as: 'pan', isTap, on: aim.cellAt(point, heightIn(land)), last: point };
      scene.view.down(1, point.x, point.y, event.timeStamp);
    }
    cursor();
    ask();
  });
  element.addEventListener('pointermove', (event) => {
    const point = at(event);
    if (held?.as === 'pan') {
      held.last = point;
      scene?.view.move(1, point.x, point.y, event.timeStamp);
    } else if (held) {
      const hex = aim.cellAt(point, held.heightOf);
      hovered = hex;
      if (!sameHex(hex, held.last)) {
        const from = held.last;
        held.last = hex;
        if (held.as === 'brush') on.stroke(from, hex);
        else on.drag(held.pin, hex);
      }
    } else hovered = aim.cellAt(point, heightIn(land));
    ask();
  });
  const letGo = (event: PointerEvent) => {
    const was = held;
    held = undefined;
    if (was?.as === 'pan' && scene) {
      const isTap = was.isTap && scene.view.tapped && event.type === 'pointerup';
      scene.view.up(1, event.timeStamp);
      scene.view.letGo();
      // What was seen when the button went down is what is meant.
      if (isTap) on.tap(was.on);
    } else if (was) on.release();
    cursor();
    ask();
  };
  element.addEventListener('pointerup', letGo);
  element.addEventListener('pointercancel', letGo);
  element.addEventListener('pointerleave', () => {
    hovered = undefined;
    ask();
  });
  element.addEventListener('contextmenu', (event) => event.preventDefault());
  element.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      if (held) return;
      const { x, y } = at(event);
      scene?.view.zoom(Math.exp(-event.deltaY * WHEEL), x, y);
      ask();
    },
    { passive: false },
  );
  /** The space bar belongs to a field that is written in, and to a button unless the pointer is over the land: who has
   * just chosen a brush still has the keyboard on it. */
  const isTaken = ({ target }: KeyboardEvent) =>
    target instanceof Element && target.closest(hovered ? 'input, select' : 'input, select, button, summary') !== null;
  const space = (isDown: boolean) => (event: KeyboardEvent) => {
    if (event.key !== ' ' || (isDown && isTaken(event))) return;
    if (isDown) event.preventDefault();
    isSpaceDown = isDown;
    cursor();
    ask();
  };
  addEventListener('keydown', space(true));
  addEventListener('keyup', space(false));

  return {
    element,
    setLand({ map, frame, keep, season }) {
      const began = performance.now();
      const old = scene;
      const whole = framed(map, frame, keep);
      const next = createScene(renderer, {
        map: whole,
        season,
        pieces: on.pieces,
        calm: true,
        onSky: (colour) => element.style.setProperty('--sky', colour),
      });
      next.setHour(hour);
      light(next);
      next.resize(size.width, size.height);
      if (old) next.view.set(old.view.view);
      // A land comes when it is drawn, also in the middle of a press: that goes on in the new scene, or it would be lost.
      if (old && held?.as === 'pan') {
        held = { ...held, isTap: held.isTap && old.view.tapped };
        next.view.down(1, held.last.x, held.last.y, began);
      }
      scene = next;
      land = map;
      bounds = boundsOf(whole);
      isOld = true;
      draw();
      const handed = performance.now() - began;
      // Reading one dot waits until the card has drawn all.
      const gl = renderer.getContext();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
      old?.dispose();
      return { handed, full: performance.now() - began };
    },
    setHour(next) {
      hour = next;
      scene?.setHour(next);
      light(scene);
      isOld = true;
      ask();
    },
    show(what) {
      shown = what;
      marks.show(what.pins, what.chosenPin, what.faults, what.brush !== undefined);
      cursor();
      ask();
    },
    zoom(by) {
      scene?.view.zoom(by);
      ask();
    },
    showWhole() {
      scene?.view.showWhole();
      ask();
    },
    start() {
      if (!scene) return;
      const cells = land?.cells ?? [];
      if (cells.length === 0) scene.view.set({ ...middleOf(bounds), cell: FIRST_CELL });
      else {
        // The land alone, not the sea its drawing leaves around it.
        const own = boundsOf(land as GameMap);
        const wide = own.right - own.left + 2;
        const high = own.bottom - own.top + 2;
        const cell = Math.min((size.width / wide) * Math.sqrt(3), (size.height / high) * 2.1);
        scene.view.set({ ...middleOf(own), cell });
      }
      ask();
    },
    flyTo({ q, r }) {
      // Into the middle, where no panel lies over it.
      if (scene) scene.view.set({ ...toWorld(q, r), cell: Math.max(scene.view.view.cell, FIRST_CELL) });
      ask();
    },
    get isDrawn() {
      return asked === 0;
    },
    where(hex) {
      // As it is, and not as it was in the last picture.
      if (asked !== 0) draw();
      const box = element.getBoundingClientRect();
      const { x, y } = pointOf(hex);
      return { x: x + box.left, y: y + box.top };
    },
  };
}

const middleOf = ({ middle }: { middle: { x: number; z: number } }) => ({ x: middle.x, z: middle.z });
