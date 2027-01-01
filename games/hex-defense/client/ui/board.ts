// The land as something to act on: fingers, a mouse and keys move the view and choose cells. It knows no picture; it is
// told which cell lies under a point of the screen.
import { fromOffset, type Hex, hexKey } from '../../rules/hex.ts';
import type { GameMap } from '../../rules/map.ts';
import type { Copy } from './copy.ts';
import { el, write } from './dom.ts';

export interface Board {
  readonly element: HTMLElement;
  /** What is read aloud: what the last act did, and the line that holds now. */
  readonly voices: readonly HTMLElement[];
  /** Tells a screen reader. */
  say(text: string): void;
  /** The same in the place of another text, unless something was said after that. */
  sayInstead(text: string, of: string): void;
  /** What the HUD's line says now, or nothing: a screen reader hears it. */
  note(text: string): void;
  /** Lets go of every finger and key: the game stands still. */
  letGo(): void;
}

/** What moves the view. Points are counted from the picture's upper left corner. */
export interface Mover {
  /** Cells are too small to choose one. */
  readonly isFar: boolean;
  /** The last touch was a tap: it went nowhere, and stopped nothing. */
  readonly tapped: boolean;
  down(id: number, x: number, y: number, now: number): void;
  move(id: number, x: number, y: number, now: number): void;
  up(id: number, now: number): void;
  cancel(id: number): void;
  zoom(by: number, x: number, y: number): void;
  drive(right: number, down: number): void;
  approach(x: number, y: number): void;
  goHome(): void;
  showWhole(): void;
  letGo(): void;
}

export interface BoardAsks {
  /** Another one when the level is another; so is the view. */
  map(): GameMap;
  /** Another one when the scene is another. */
  view(): Mover;
  /** The cell under a point of the screen. */
  pick(clientX: number, clientY: number): Hex | undefined;
  /** The game listens: the hub has not paused it. */
  awake(): boolean;
  /** A cell can be chosen now. */
  open(): boolean;
  chosen(): Hex | undefined;
  /** The cell to begin with by keys: the one nearest to the middle of the screen that can hold a tower. */
  middle(): Hex | undefined;
  choose(hex: Hex | undefined): void;
  /** Nearer or farther by a factor, about what one looks at. */
  zoom(by: number): void;
  /** Brings a cell well into sight. */
  reveal(hex: Hex): void;
}

/** Columns and rows to move for each arrow key. */
const ARROWS: ReadonlyMap<string, readonly [columns: number, rows: number]> = new Map([
  ['ArrowRight', [1, 0]],
  ['ArrowLeft', [-1, 0]],
  ['ArrowDown', [0, 1]],
  ['ArrowUp', [0, -1]],
]);
/** The keys that move the view, by where they are on the keyboard and not by their letter. */
const DRIVES: ReadonlyMap<string, readonly [right: number, down: number]> = new Map([
  ['KeyD', [1, 0]],
  ['KeyA', [-1, 0]],
  ['KeyS', [0, 1]],
  ['KeyW', [0, -1]],
]);
/** One press of a key or a button. */
export const NEARER = 1.6;
/** How much nearer for each point the wheel turns: about a sixth for a notch. */
const WHEEL = 0.0015;
/** Two fingers on a touchpad come as a wheel with Ctrl, in smaller turns. */
const PINCH = 0.01;
/** One turn never does more than this, for a real wheel with Ctrl turns ten times as far as two fingers. */
const TURN = 0.25;
/** Points of the screen for a line, where a browser counts the wheel in lines. */
const LINE = 33;

/** The next cell for an arrow key, keeping the column of a map whose odd rows sit half a cell to the right. */
const stepTo = (hex: Hex, [columns, rows]: readonly [number, number]): Hex =>
  fromOffset(hex.q + (hex.r - (hex.r & 1)) / 2 + columns, hex.r + rows);

/** Where an arrow key goes from a cell: what cannot hold a tower is stepped over, and the map's edge stops the walk. */
export function walk(map: GameMap, from: Hex, key: string): Hex | undefined {
  const turn = ARROWS.get(key);
  if (!turn) return undefined;
  for (let next = stepTo(from, turn); map.byKey.has(hexKey(next)); next = stepTo(next, turn)) {
    if (map.byKey.get(hexKey(next))?.ground === 'grass') return next;
  }
  return undefined;
}

export function createBoard(canvas: HTMLCanvasElement, copy: Copy, asks: BoardAsks): Board {
  canvas.id = 'board';
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'application');
  canvas.setAttribute('aria-label', copy.board);
  // Listened to on the board and not on the canvas, which is the page's and outlives a level. What lies over the canvas
  // answers for itself.
  const element = el('div', 'board');
  const on = <K extends keyof HTMLElementEventMap>(
    type: K,
    hear: (event: HTMLElementEventMap[K], x: number, y: number) => void,
    options?: AddEventListenerOptions,
  ) =>
    element.addEventListener(
      type,
      (event) => {
        if (event.target !== canvas) return;
        const { left, top } = canvas.getBoundingClientRect();
        const { clientX = 0, clientY = 0 } = event as Partial<MouseEvent>;
        hear(event, clientX - left, clientY - top);
      },
      options,
    );

  on('pointerdown', (event, x, y) => {
    if (event.button !== 0 || !asks.awake()) return;
    canvas.setPointerCapture(event.pointerId);
    asks.view().down(event.pointerId, x, y, event.timeStamp);
  });
  on('pointermove', (event, x, y) => asks.view().move(event.pointerId, x, y, event.timeStamp));
  on('pointerup', (event) => asks.view().up(event.pointerId, event.timeStamp));
  on('pointercancel', (event) => asks.view().cancel(event.pointerId));
  on('click', (event, x, y) => {
    const view = asks.view();
    if (!view.tapped || !asks.awake()) return;
    if (view.isFar) view.approach(x, y);
    else asks.choose(asks.pick(event.clientX, event.clientY));
  });
  on(
    'wheel',
    (event, x, y) => {
      event.preventDefault();
      if (!asks.awake()) return;
      const turned = event.deltaY * (event.deltaMode === WheelEvent.DOM_DELTA_LINE ? LINE : 1);
      const by = turned * (event.ctrlKey ? PINCH : WHEEL);
      asks.view().zoom(Math.exp(-Math.max(-TURN, Math.min(TURN, by))), x, y);
    },
    { passive: false },
  );

  const held = new Set<string>();
  function drive(): void {
    const ways = [...held].map((code) => DRIVES.get(code) ?? [0, 0]);
    const sum = (axis: 0 | 1) => Math.sign(ways.reduce((all, way) => all + way[axis], 0));
    asks.view().drive(sum(0), sum(1));
  }
  function release(): void {
    if (held.size === 0) return;
    held.clear();
    drive();
  }
  const views: Readonly<Record<string, () => void>> = {
    '+': () => asks.zoom(NEARER),
    // The same key without Shift.
    '=': () => asks.zoom(NEARER),
    '-': () => asks.zoom(1 / NEARER),
    '0': () => asks.view().showWhole(),
    h: () => asks.view().goHome(),
  };
  // Whatever has the keys: a player with a mouse has just pressed a button, and the land answers all the same. Nothing
  // that stands on the land needs one of these for itself.
  document.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || !asks.awake()) return;
    if (DRIVES.has(event.code)) {
      // A key that is still down after a pause goes on.
      if (held.has(event.code)) return;
      held.add(event.code);
      drive();
      return;
    }
    const look = views[event.key.toLowerCase()];
    if (look) return look();
    if (!ARROWS.has(event.key) || !asks.open()) return;
    event.preventDefault();
    const from = asks.chosen();
    const next = from ? walk(asks.map(), from, event.key) : asks.middle();
    if (!next) return;
    // Or Enter would press the button, and a screen reader would not know that one is on the map now.
    canvas.focus();
    asks.choose(next);
    asks.reveal(next);
  });
  document.addEventListener('keyup', (event) => {
    if (held.delete(event.code)) drive();
  });
  // Nobody hears a key let go after the window was left.
  window.addEventListener('blur', release);

  const spoken = el('p', 'unseen');
  spoken.setAttribute('aria-live', 'polite');
  const note = el('p', 'unseen');
  // Always there, if empty: what appears together with its words is not read out everywhere.
  note.setAttribute('role', 'status');
  element.append(canvas);
  return {
    element,
    voices: [note, spoken],
    say(text) {
      spoken.textContent = text;
    },
    sayInstead(text, of) {
      if (spoken.textContent === of) spoken.textContent = text;
    },
    note: (text) => write(note, text),
    letGo() {
      held.clear();
      asks.view().letGo();
    },
  };
}
