// Whether what came from outside is built like a level that the Studio can hold. Only its build is asked: a number that is
// too large, a gate that is not there, is a fault that one sees and mends (faults.ts). Without this a file from elsewhere
// could have a word where a list must be, and break the page.
import { isRecord } from '../../rules/read.ts';
import { MOST } from '../../sketch/sketch.ts';

type Is = (value: unknown) => boolean;
const isNumber: Is = (value) => Number.isFinite(value);
const isText: Is = (value) => typeof value === 'string';
const isListOf =
  (is: Is, most: number): Is =>
  (value) =>
    Array.isArray(value) && value.length <= most && Array.from(value).every(is);
/** A record with these names and no others; those with a `?` may be missing. */
const isRecordOf =
  (form: Readonly<Record<string, Is>>): Is =>
  (value) =>
    isRecord(value) &&
    Object.keys(value).every((name) => name in form || `${name}?` in form) &&
    Object.entries(form).every(([name, is]) => {
      const its = value[name.replace('?', '')];
      return (its === undefined && name.endsWith('?')) || is(its);
    });

/** Far more than any level has; what is beyond the level's own limits is told as a fault. */
const MANY = 200;
const isPlace: Is = (value) =>
  Array.isArray(value) && value.length === 2 && value.every((each) => Number.isSafeInteger(each) && each >= 0);
const isLine = isListOf(isPlace, MANY);
/** Rows of one length, so that a place in one is a place in all. */
const areRows =
  (marks: RegExp): Is =>
  (value) =>
    isListOf(isText, MOST.rows)(value) &&
    (value as string[]).length > 0 &&
    (value as string[]).every((row, _, [first = '']) => row.length === first.length && marks.test(row)) &&
    ((value as string[])[0]?.length ?? 0) <= MOST.columns;

const isSketch = isRecordOf({
  'wish?': isNumber,
  seed: isNumber,
  land: areRows(/^[0-9 ]+$/),
  'cover?': areRows(/^[.to ]+$/),
  keep: isPlace,
  ways: isListOf(isLine, MANY),
  'rivers?': isListOf(isLine, MANY),
  woods: isNumber,
  clear: isNumber,
  bends: isNumber,
  bridges: (value) => typeof value === 'boolean',
});
const isPlay = isRecordOf({
  waves: isListOf(
    isRecordOf({
      groups: isListOf(
        isRecordOf({ enemy: isText, count: isNumber, gap: isNumber, after: isNumber, gate: isNumber }),
        MANY,
      ),
      health: isNumber,
      reward: isNumber,
    }),
    MANY,
  ),
  strength: isNumber,
  gold: isNumber,
  lives: isNumber,
  towers: isListOf(isText, MANY),
  look: isRecordOf({ season: isText, hours: isListOf(isRecordOf({ from: isNumber, hour: isText }), MANY) }),
  // Not edited here yet; what is wrong in it is a fault like any other.
  'options?': isRecord,
});

export function isLikeALevel(sketch: unknown, play: unknown): boolean {
  if (!isSketch(sketch) || !isPlay(play)) return false;
  const { land, cover } = sketch as { land: string[]; cover?: string[] };
  return cover === undefined || (cover.length === land.length && cover[0]?.length === land[0]?.length);
}
