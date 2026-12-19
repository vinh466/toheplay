// Pointer input on a canvas: positions in the canvas's CSS pixels, and a grid's cell under a point. One finger at a
// time `[A]`: both games are played with one. Give the canvas `touch-action: none`, or Android Chrome takes a drag
// for a scroll and cancels the pointer.

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Grid {
  /** The grid's top-left corner and one cell's size, in CSS pixels. */
  readonly x: number;
  readonly y: number;
  readonly cell: number;
  readonly columns: number;
  readonly rows: number;
  /** The space between cells; a point in it is in no cell. Default 0. */
  readonly gap?: number;
}

/** The cell under a point, or `undefined` outside the grid or in a gap. */
export function cellAt(grid: Grid, point: Point): { column: number; row: number } | undefined {
  const gap = grid.gap ?? 0;
  const pitch = grid.cell + gap;
  const dx = point.x - grid.x;
  const dy = point.y - grid.y;
  if (dx < 0 || dy < 0 || pitch <= 0) return undefined;
  const column = Math.floor(dx / pitch);
  const row = Math.floor(dy / pitch);
  if (column >= grid.columns || row >= grid.rows) return undefined;
  if (dx - column * pitch >= grid.cell || dy - row * pitch >= grid.cell) return undefined;
  return { column, row };
}

/** A cell's top-left corner, in CSS pixels. */
export function cellOrigin(grid: Grid, column: number, row: number): Point {
  const pitch = grid.cell + (grid.gap ?? 0);
  return { x: grid.x + column * pitch, y: grid.y + row * pitch };
}

export interface PointerHandlers {
  down?(point: Point): void;
  move?(point: Point): void;
  /** The finger lifted, or the browser took the gesture away (`cancelled`). */
  up?(point: Point, cancelled: boolean): void;
}

/** Listens to one pointer at a time on `element`; returns the function that stops listening. */
export function onPointer(element: HTMLElement, handlers: PointerHandlers): () => void {
  let active: number | undefined;
  const at = (event: PointerEvent): Point => {
    const box = element.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };
  const down = (event: PointerEvent) => {
    if (active !== undefined) return;
    active = event.pointerId;
    element.setPointerCapture?.(event.pointerId);
    handlers.down?.(at(event));
  };
  const move = (event: PointerEvent) => {
    if (event.pointerId === active) handlers.move?.(at(event));
  };
  const end = (event: PointerEvent) => {
    if (event.pointerId !== active) return;
    active = undefined;
    // Capture lost without a pointerup counts as a cancel, or every later touch would be ignored.
    handlers.up?.(at(event), event.type !== 'pointerup');
  };
  element.addEventListener('pointerdown', down);
  element.addEventListener('pointermove', move);
  element.addEventListener('pointerup', end);
  element.addEventListener('pointercancel', end);
  element.addEventListener('lostpointercapture', end);
  return () => {
    element.removeEventListener('lostpointercapture', end);
    element.removeEventListener('pointerdown', down);
    element.removeEventListener('pointermove', move);
    element.removeEventListener('pointerup', end);
    element.removeEventListener('pointercancel', end);
  };
}
