// The map as something to act on: a tap or the arrow keys choose a cell. It knows no picture; it is told which cell lies
// under a point of the screen.
import { fromOffset, type Hex, hexKey } from '../../rules/hex.ts';
import type { GameMap } from '../../rules/map.ts';
import type { Copy } from './copy.ts';
import { el, write } from './dom.ts';

export interface Board {
  readonly element: HTMLElement;
  /** Tells a screen reader. */
  say(text: string): void;
  /** A line over the map, or none. A screen reader hears it too. */
  note(text: string): void;
}

export interface BoardAsks {
  readonly map: GameMap;
  /** The cell under a point of the screen. */
  pick(clientX: number, clientY: number): Hex | undefined;
  /** A cell can be chosen now. */
  open(): boolean;
  chosen(): Hex | undefined;
  choose(hex: Hex | undefined): void;
}

/** Columns and rows to move for each arrow key. */
const ARROWS: ReadonlyMap<string, readonly [columns: number, rows: number]> = new Map([
  ['ArrowRight', [1, 0]],
  ['ArrowLeft', [-1, 0]],
  ['ArrowDown', [0, 1]],
  ['ArrowUp', [0, -1]],
]);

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
  const element = el('div', 'board');
  // On the board and not on the canvas, which is the page's and outlives a level.
  element.addEventListener('click', (event) => asks.choose(asks.pick(event.clientX, event.clientY)));
  element.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') return asks.choose(undefined);
    if (!ARROWS.has(event.key) || !asks.open()) return;
    event.preventDefault();
    const next = walk(asks.map, asks.chosen() ?? (asks.map.gates[0] as Hex), event.key);
    if (next) asks.choose(next);
  });
  const spoken = el('p', 'unseen');
  spoken.setAttribute('aria-live', 'polite');
  const note = el('p', 'note');
  // Always there, if empty: what appears together with its words is not read out everywhere.
  note.setAttribute('role', 'status');
  element.append(canvas, note, spoken);
  return {
    element,
    say(text) {
      spoken.textContent = text;
    },
    note: (text) => write(note, text),
  };
}
