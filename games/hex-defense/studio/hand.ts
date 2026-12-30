// What the maker's hand holds and does on the land: a brush, a point, the next point of a road. It turns what the stage
// hears into edits of the level (draft/). What is chosen here is no part of the level, so undoing does not bring it back.
import { fromOffset, type Hex, toOffset } from '../rules/hex.ts';
import type { Place } from '../sketch/draw.ts';
import { type Brush, fits, line as lineOf, paint, under } from './draft/brush.ts';
import { type Document, frameOf, withPlay } from './draft/document.ts';
import { addLine, addPoint, isSamePin, type LineKind, movePin, type Pin, pinsOf, removePin } from './draft/points.ts';
import type { Actions, Brushes, Model, Pending, Tool } from './panels/model.ts';
import type { Shown, StageOf } from './view/stage.ts';

export interface HandOf {
  now(): Document;
  edit: Actions['edit'];
  settle(): void;
  /** Something is chosen that is no edit. */
  show(): void;
}

export interface Hand
  extends Pick<Actions, 'choose' | 'brush' | 'chooseLine' | 'begin' | 'removePin'>,
    Pick<Model, 'tool' | 'brushes' | 'line' | 'pin' | 'pending'> {
  /** Another level is on the bench. */
  start(): void;
  /** Nothing is chosen any more. */
  clear(): void;
  /** What the stage tells. */
  readonly heard: Omit<StageOf, 'pieces'>;
  /** How the stage shows it. */
  readonly shown: Pick<Shown, 'paint' | 'lines' | 'chosen' | 'chosenPin' | 'first' | 'brush'>;
}

const isLine = (tool: Tool): tool is LineKind => tool === 'ways' || tool === 'rivers';

export function createHand({ now, edit, settle, show }: HandOf): Hand {
  let tool: Tool = 'land';
  let brushes: Brushes = { height: '0', cover: 't', size: 1 };
  let line: Hand['line'];
  let pin: Pin | undefined;
  let pending: Pending | undefined;
  /** The level when a point was taken hold of. Each step of a drag begins from there, so a point that is drawn over
   * another does not take that one along. */
  let held: { readonly pin: Pin; readonly from: Document } | undefined;

  const linesOf = (kind: LineKind) => now().sketch[kind] ?? [];
  const isInside = ([column, row]: Place) => {
    const { columns, rows } = frameOf(now().sketch);
    return column >= 0 && row >= 0 && column < columns && row < rows;
  };

  function take(next: Tool): void {
    tool = next;
    pin = pending = undefined;
    line = isLine(next) && linesOf(next).length > 0 ? { kind: next, index: 0 } : undefined;
    // Without a road there is only one thing to do.
    if (isLine(next) && !line) pending = { kind: next };
  }
  function choosePin(next: Pin): void {
    pin = next;
    pending = undefined;
    if (next.kind !== 'keep' && !(line?.kind === next.kind && next.lines.includes(line.index))) {
      line = { kind: next.kind, index: next.lines[0] ?? 0 };
    }
    show();
  }
  function move(from: Document, one: Pin, to: Place, run?: string): void {
    edit(() => movePin(from, one, to), run);
    pin = pinsOf(now().sketch).find((other) => other.kind === one.kind && other.at.join() === to.join());
    show();
  }
  function drop(one: Pin): void {
    edit((document) => removePin(document, one));
    pin = undefined;
    show();
  }
  function tap(hex: Hex): void {
    const at: Place = toOffset(hex);
    if (!isLine(tool)) pin = undefined;
    else if (!isInside(at)) return;
    // A river has two ends before it is one.
    else if (pending?.kind === 'rivers' && !pending.from) pending = { ...pending, from: at };
    else if (pending) {
      const { kind, from } = pending;
      pending = undefined;
      line = { kind, index: linesOf(kind).length };
      edit((document) => addLine(document, kind, from ? [from, at] : [at]));
    } else if (line) {
      const { kind, index } = line;
      edit((document) => addPoint(document, kind, index, at));
    }
    show();
  }
  const isBrush = () => tool === 'land' || tool === 'cover';
  const brushNow = (): Brush =>
    tool === 'cover' ? { on: 'cover', mark: brushes.cover } : { on: 'land', mark: brushes.height };

  return {
    get tool() {
      return tool;
    },
    get brushes() {
      return brushes;
    },
    get line() {
      return line && line.index < linesOf(line.kind).length ? line : undefined;
    },
    get pin() {
      return pin && pinsOf(now().sketch).find((one) => isSamePin(one, pin as Pin));
    },
    get pending() {
      return pending;
    },
    start: () => take(linesOf('ways').length > 0 ? 'hand' : 'land'),
    clear() {
      pin = pending = undefined;
      show();
    },
    choose(next) {
      take(next);
      show();
    },
    brush(next) {
      brushes = { ...brushes, ...next };
      show();
    },
    chooseLine(kind, index) {
      line = { kind, index };
      pin = pending = undefined;
      show();
    },
    begin(next) {
      pending = next;
      show();
    },
    removePin: () => {
      if (pin) drop(pin);
    },
    heard: {
      stroke(from, to) {
        const cells = lineOf(from, to).flatMap((hex) => under(hex, brushes.size));
        edit((document) => {
          const sketch = paint(document.sketch, cells, brushNow());
          return sketch === document.sketch ? document : { ...withPlay(document, {}), sketch };
        }, 'stroke');
      },
      release() {
        held = undefined;
        settle();
        show();
      },
      tap,
      choose: choosePin,
      drag(one, to) {
        held ??= { pin: one, from: now() };
        const { columns, rows } = frameOf(held.from.sketch);
        const [column, row] = toOffset(to);
        // A point stays in the drawing.
        const at: Place = [Math.min(Math.max(column, 0), columns - 1), Math.min(Math.max(row, 0), rows - 1)];
        move(held.from, held.pin, at, 'drag');
      },
      nudge(one, right, down) {
        const to: Place = [one.at[0] + right, one.at[1] + down];
        if (isInside(to)) move(now(), one, to);
      },
      remove: drop,
    },
    get shown() {
      return {
        paint: tool === 'land' || tool === 'cover' ? tool : undefined,
        lines: !isBrush(),
        chosen: this.line,
        chosenPin: this.pin,
        first: pending?.from && fromOffset(...pending.from),
        brush: isBrush() ? (hex: Hex) => under(hex, brushes.size).filter(fits) : undefined,
      };
    },
  };
}
