// From a document to a level: the tool draws the sketch, the game's own reader reads the result, and both say what is
// wrong. It never throws. It runs in a worker (studio/work/drawer.ts), and in Node for the tests.
import { type Fault, FORM, FORMAT, type Level, RULES, readLevel } from '../../rules/level.ts';
import type { GameMap } from '../../rules/map.ts';
import { type Cells, cellsOf, drawSketch } from '../../sketch/draw.ts';
import type { SketchFault } from '../../sketch/sketch.ts';
import { type Document, fileOf, newDocument } from './document.ts';
import { LONGEST_ID } from './limits.ts';

/** What is wrong with a document. A `field` of the sketch has the path it has in the file: `draft.ways.0.2`. */
export type AnyFault = Fault | SketchFault;

export interface Checked {
  /** What the sketch gives, if it can be drawn. */
  readonly cells: Cells | undefined;
  /** The land to show: that of these cells. A land that breaks a rule of levels is none. */
  readonly map: GameMap | undefined;
  /** The whole level, only if nothing at all is wrong. */
  readonly level: Level | undefined;
  readonly faults: readonly AnyFault[];
}

export function check(document: Document): Checked {
  const { drawn, faults: ofSketch = [] } = drawSketch(document.sketch);
  const cells = drawn && cellsOf(drawn);
  const { level, faults = [] } = readLevel(named(document, cells));
  // The game takes any length; the shelf does not.
  const isLong = document.id.length > LONGEST_ID && !faults.some((fault) => 'path' in fault && fault.path === 'id');
  const ofName: AnyFault[] = isLong ? [{ code: 'field', path: 'id' }] : [];
  if (level) return { cells, map: level.map, level: isLong ? undefined : level, faults: ofName };
  // Without cells every word about the land is only that it is not there.
  const others = cells
    ? faults
    : faults.filter((fault) => !('path' in fault) || !/^play\.(land|gates)/.test(fault.path));
  return {
    cells,
    map: cells && mapOf(cells),
    level: undefined,
    faults: [
      ...ofName,
      ...ofSketch.map((fault) => (fault.code === 'field' ? { ...fault, path: `draft.${fault.path}` } : fault)),
      // A gate that no longer is there is counted only when one knows how many there are.
      ...others.filter((fault) => cells || !('path' in fault) || !fault.path.endsWith('.gate')),
    ],
  };
}

/** The land of some cells, whatever is wrong with the waves around them. */
export function mapOf(cells: Cells): GameMap | undefined {
  const { play } = newDocument('land');
  return readLevel({ ...PLAIN, id: 'land', play: { ...cells, ...play } }).level?.map;
}

const PLAIN = { format: FORMAT, version: FORM, rules: RULES, hash: '0'.repeat(64) } as const;
/** The file with some name by content: the right one is worked out once the level is whole (studio/work/seal.ts). */
const named = (document: Document, cells: Cells | undefined) => {
  const { draft: _draft, ...file } = fileOf(document, cells ?? ({} as Cells), undefined);
  return { ...file, hash: PLAIN.hash };
};
