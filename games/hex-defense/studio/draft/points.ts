// The points of roads and rivers, and the keep: setting, moving and taking away. A point is one place on the land
// however many roads pass it: where two roads join, the file has it in both, and it moves in both.
import { fromOffset, type Hex, hexDistance } from '../../rules/hex.ts';
import type { Place } from '../../sketch/draw.ts';
import { type Document, gatesOf, type SketchData, withPlay, withSketch } from './document.ts';

export type LineKind = 'ways' | 'rivers';
/** One that can be taken hold of. */
export type Pin =
  | { readonly kind: 'keep'; readonly at: Place }
  | {
      readonly kind: LineKind;
      readonly at: Place;
      /** The lines that pass it, as places in the sketch's list. */
      readonly lines: readonly number[];
      /** Where roads begin; its number is the gate's. */
      readonly gate?: number;
    };

const isSame = (a: Place, b: Place): boolean => a[0] === b[0] && a[1] === b[1];
const linesOf = (sketch: SketchData, kind: LineKind): readonly (readonly Place[])[] => sketch[kind] ?? [];
const hexOf = ([column, row]: Place): Hex => fromOffset(column, row);
const apart = (a: Place, b: Place): number => hexDistance(hexOf(a), hexOf(b));

export function pinsOf(sketch: SketchData): Pin[] {
  const gates = gatesOf(sketch);
  const ofKind = (kind: LineKind): Pin[] => {
    const pins = new Map<string, { at: Place; lines: number[] }>();
    for (const [i, points] of linesOf(sketch, kind).entries()) {
      for (const at of points) {
        const pin = pins.get(at.join()) ?? { at, lines: [] };
        if (!pin.lines.includes(i)) pin.lines.push(i);
        pins.set(at.join(), pin);
      }
    }
    return [...pins.values()].map((pin) => {
      const gate = kind === 'ways' ? gates.findIndex((at) => isSame(at, pin.at)) : -1;
      return { kind, ...pin, ...(gate >= 0 ? { gate } : {}) };
    });
  };
  // The keep last, so that it lies above a point that was dropped on it.
  return [...ofKind('rivers'), ...ofKind('ways'), { kind: 'keep', at: sketch.keep }];
}

/** The same place as a pin in a changed sketch, to go on holding it. */
export const isSamePin = (a: Pin, b: Pin): boolean => a.kind === b.kind && isSame(a.at, b.at);

/** The lines without a key where there are none: the form knows no empty list of rivers. */
function withLines(document: Document, kind: LineKind, lines: readonly (readonly Place[])[]): Document {
  if (kind === 'rivers' && lines.length === 0) {
    const { rivers: _rivers, ...sketch } = document.sketch;
    return { ...withSketch(document, {}), sketch };
  }
  return withSketch(document, { [kind]: lines });
}

/** Groups come through a gate by its number; when gates come or go, each stays with the gate it had. */
function withGates(document: Document, numberOf: (gate: number) => number): Document {
  let isChanged = false;
  const waves = document.play.waves.map((wave) => ({
    ...wave,
    groups: wave.groups.map((group) => {
      const gate = numberOf(group.gate);
      isChanged ||= gate !== group.gate;
      return { ...group, gate };
    }),
  }));
  return isChanged ? withPlay(document, { waves }) : document;
}

/** The new ways, and each group at the gate it had; one whose gate is gone takes the first. */
function withWays(document: Document, ways: readonly (readonly Place[])[], moved = (at: Place): Place => at): Document {
  const [before, after] = [gatesOf(document.sketch), gatesOf({ ways })];
  return withGates(withLines(document, 'ways', ways), (gate) => {
    const at = before[gate];
    if (!at) return gate;
    return Math.max(
      0,
      after.findIndex((other) => isSame(other, moved(at))),
    );
  });
}

const withKind = (
  document: Document,
  kind: LineKind,
  lines: readonly (readonly Place[])[],
  moved?: (at: Place) => Place,
): Document => (kind === 'ways' ? withWays(document, lines, moved) : withLines(document, kind, lines));

export function movePin(document: Document, pin: Pin, to: Place): Document {
  if (isSame(pin.at, to)) return document;
  if (pin.kind === 'keep') return withSketch(document, { keep: to });
  const moved = (at: Place) => (isSame(at, pin.at) ? to : at);
  return withKind(
    document,
    pin.kind,
    linesOf(document.sketch, pin.kind).map((points) => points.map(moved)),
    moved,
  );
}

/** Without a point. A road without any is gone, and a river needs two. The next point of a road is its gate then. */
export function removePin(document: Document, pin: Pin): Document {
  if (pin.kind === 'keep') return document;
  const least = pin.kind === 'ways' ? 1 : 2;
  const lines = linesOf(document.sketch, pin.kind)
    .map((points) => points.filter((at) => !isSame(at, pin.at)))
    .filter((points) => points.length >= least);
  return withKind(document, pin.kind, lines);
}

export const removeLine = (document: Document, kind: LineKind, index: number): Document =>
  withKind(
    document,
    kind,
    linesOf(document.sketch, kind).filter((_, i) => i !== index),
  );

/** A line of its own: a road by its gate, and a point after it if the gate has other roads; a river by its two ends. */
export const addLine = (document: Document, kind: LineKind, points: readonly Place[]): Document =>
  withKind(document, kind, [...linesOf(document.sketch, kind), points]);

/**
 * Sets a point where it lengthens the line least: between the two it is nearest to; a river also before its first and
 * after its last. If other lines have the same two after each other, they are one road there, and get it too.
 */
export function addPoint(document: Document, kind: LineKind, index: number, at: Place): Document {
  const lines = linesOf(document.sketch, kind);
  const line = lines[index];
  if (!line || line.some((other) => isSame(other, at))) return document;
  const ends = kind === 'ways' ? [...line, document.sketch.keep] : line;
  const last = ends.at(-1) as Place;
  const ways = ends.slice(1).map((to, i) => {
    const from = ends[i] as Place;
    return { place: i + 1, longer: apart(from, at) + apart(at, to) - apart(from, to) };
  });
  if (kind === 'rivers') {
    ways.push({ place: 0, longer: apart(at, ends[0] as Place) }, { place: ends.length, longer: apart(last, at) });
  }
  const { place } = ways.reduce((best, way) => (way.longer < best.longer ? way : best));
  const [from, to] = [ends[place - 1], ends[place]];
  const next = lines.map((points, i) => {
    if (i === index) return points.toSpliced(place, 0, at);
    const all = kind === 'ways' ? [...points, document.sketch.keep] : points;
    const after = all.findIndex(
      (other, k) => k > 0 && from && to && isSame(all[k - 1] as Place, from) && isSame(other, to),
    );
    return after > 0 && !points.some((other) => isSame(other, at)) ? points.toSpliced(after, 0, at) : points;
  });
  return withKind(document, kind, next);
}
