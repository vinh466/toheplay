// What the Studio edits: a level as its file has it, but for what is made from the rest, the cells and the name by
// content. It is one value that never changes; every edit gives another one, which shares what is the same. So undoing is
// going back to an older value, and a level that is written without a change is the same file: what was read is still
// there, in its own order.
import { FIRST_LEVEL } from '../../content/levels.ts';
import { FORM, FORMAT, type Group, type Level, type Look, RULES, type Wave } from '../../rules/level.ts';
import { isRecord } from '../../rules/read.ts';
import { type Cells, type Place, withoutCells } from '../../sketch/draw.ts';
import { readTried, type Tried } from './finished.ts';
import { isLikeALevel } from './shape.ts';

/** The sketch as a file has it (docs/architecture/packs-and-studio.md, A sketch). Every row is as long as the first. */
export interface SketchData {
  readonly wish?: number;
  readonly seed: number;
  readonly land: readonly string[];
  readonly cover?: readonly string[];
  readonly keep: Place;
  readonly ways: readonly (readonly Place[])[];
  readonly rivers?: readonly (readonly Place[])[];
  readonly woods: number;
  readonly clear: number;
  readonly bends: number;
  readonly bridges: boolean;
}

/** What of a level's `play` is set by a person and not drawn. */
export interface PlayData {
  readonly waves: readonly Wave[];
  readonly strength: number;
  readonly gold: number;
  readonly lives: number;
  readonly towers: Level['towers'];
  readonly look: Look;
  /** What the map allows beyond that (rules/options.ts), as its file says it. */
  readonly options?: Readonly<Record<string, unknown>>;
}

export interface Document {
  readonly id: string;
  /** The version of the rules it was made for. */
  readonly rules: number;
  readonly sketch: SketchData;
  readonly play: PlayData;
  /** What the file has at its top that the Studio does not know or does not edit, in its place among the names it does,
   * which are empty here. It is written again as it was read. Not there if there is none. */
  readonly beside?: Readonly<Record<string, unknown>>;
}

/**
 * A level that is not whole yet, to be put away and opened again: the form of a level's file with another name, so that
 * the game and the shelf refuse it as what it is. Its cells are the last good ones, if there were any; its sketch may
 * have faults.
 */
export const UNFINISHED = 'thu-thanh/unfinished';

/** Why a file cannot be opened. */
export type Trouble = 'no-json' | 'not-a-level' | 'newer-form' | 'newer-rules' | 'no-sketch' | 'broken';

export interface Opened {
  readonly document: Document;
  /** It says that it is a whole level, so its cells are those of its sketch; an unfinished one has the last good ones. */
  readonly isWhole: boolean;
  /** The cells the file has beside its sketch; nobody has checked them. */
  readonly cells: Cells | undefined;
  readonly tried: Tried | undefined;
}

/**
 * Takes a file apart. It never throws. Values out of their range are let in, for they are faults that one sees and mends
 * in the Studio; a file of another build is not.
 */
export function open(raw: unknown): Opened | { readonly trouble: Trouble } {
  if (!isRecord(raw) || (raw.format !== FORMAT && raw.format !== UNFINISHED)) return { trouble: 'not-a-level' };
  const { version, rules, id, play, draft } = raw;
  if (!Number.isSafeInteger(version) || !Number.isSafeInteger(rules)) return { trouble: 'broken' };
  if ((version as number) > FORM) return { trouble: 'newer-form' };
  if ((rules as number) > RULES) return { trouble: 'newer-rules' };
  if (draft === undefined) return { trouble: 'no-sketch' };
  if (typeof id !== 'string' || !isRecord(play) || !isRecord(draft)) return { trouble: 'broken' };
  const { tried, ...sketch } = draft;
  const rest = withoutCells(play);
  if (!isLikeALevel(sketch, rest)) return { trouble: 'broken' };
  return {
    document: {
      id,
      rules: rules as number,
      sketch: sketch as unknown as SketchData,
      play: rest as unknown as PlayData,
      ...besideIn(raw),
    },
    isWhole: raw.format === FORMAT,
    cells: cellsIn(play),
    tried: readTried(tried),
  };
}

export function openText(text: string): Opened | { readonly trouble: Trouble } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { trouble: 'no-json' };
  }
  return open(raw);
}

const KNOWN = ['format', 'version', 'rules', 'id', 'hash', 'play', 'draft'];
/** Known to the game, and not edited here: what a level is called for its players, and how strong "Dễ" and "Khó" are. */
const UNEDITED = ['text', 'grades'];
function besideIn(raw: Readonly<Record<string, unknown>>): Pick<Document, 'beside'> {
  const all = Object.entries(raw);
  if (all.every(([name]) => KNOWN.includes(name))) return {};
  return { beside: Object.fromEntries(all.map(([name, value]) => [name, KNOWN.includes(name) ? null : value])) };
}
/** The names at the top of its file that the Studio does not know. */
export const strangersIn = ({ beside = {} }: Pick<Document, 'beside'>): readonly string[] =>
  Object.keys(beside).filter((name) => !KNOWN.includes(name) && !UNEDITED.includes(name));

function cellsIn(play: Readonly<Record<string, unknown>>): Cells | undefined {
  const { land, gates, heights, slopes, rivers } = play;
  if (land === undefined) return undefined;
  return { land, gates, heights, ...(slopes ? { slopes } : {}), ...(rivers ? { rivers } : {}) } as unknown as Cells;
}

/** Two for which the search finds the same strength have the same name: neither how it is called nor the rules it was
 * read with matter, for machines play it under those of now. */
export const nameWithoutStrength = ({ sketch, play }: Document): string =>
  JSON.stringify([sketch, { ...play, strength: 0 }]);
/** Two that are the same land have the same name. */
export const nameOfCells = ({ land, heights, gates, slopes, rivers }: Cells): string =>
  JSON.stringify([land, heights, gates, slopes, rivers]);

/** A level's file, but for its hash. */
export const fileOf = ({ id, rules, sketch, play, beside }: Document, cells: Cells, tried: Tried | undefined) => ({
  ...beside,
  format: FORMAT,
  version: FORM,
  rules,
  id,
  hash: '',
  play: { ...cells, ...play },
  draft: tried ? { ...sketch, tried } : sketch,
});

/** The file of a level that is not whole: with the last good cells, or without any. */
export const unfinishedOf = (document: Document, cells: Cells | undefined, tried: Tried | undefined) => ({
  ...fileOf(document, cells ?? ({} as Cells), tried),
  format: UNFINISHED,
});

/**
 * How large the drawing of a new level is. It grows to the right and down, not to the left or up, so it begins wider than
 * most levels are. Not wider than that: the scene dresses all of its sea, and each picture pays for it (at 40 by 44, 200
 * cells take half as long again).
 */
const NEW = { columns: 30, rows: 36 } as const;

/** How often of 100 games an ordinary player should win, where the maker has not said. */
const WISH = 80;
export const wishOf = ({ sketch }: Document): number => sketch.wish ?? WISH;

/** What a new level begins with: the first level's waves and purse, for something must come before it can be tuned. */
function settings(gates: number): PlayData {
  const { waves, strength, gold, lives, towers, look } = FIRST_LEVEL;
  // Each group through a gate of its own, in turn: shared out among all of them a crowd is none.
  const dealt = waves.map((wave, i) => ({
    ...wave,
    groups: wave.groups.map((group, k): Group => ({ ...group, gate: (i + k) % Math.max(1, gates) })),
  }));
  return { waves: dealt, strength, gold, lives, towers, look };
}

export function newDocument(id: string): Document {
  const sketch: SketchData = {
    wish: WISH,
    seed: 1,
    land: Array.from({ length: NEW.rows }, () => ' '.repeat(NEW.columns)),
    keep: [NEW.columns / 2, NEW.rows / 2],
    ways: [],
    woods: 30,
    clear: 2,
    bends: 40,
    bridges: false,
  };
  return { id, rules: RULES, sketch, play: settings(1) };
}

/** A new level on a land that is drawn already but is no level yet. */
export function startFrom(id: string, sketch: SketchData): Document {
  return { id, rules: RULES, sketch: { wish: WISH, ...sketch }, play: settings(gatesOf(sketch).length) };
}

/** The gates in the order in which a level has them: where the ways begin, each once. */
export function gatesOf({ ways }: Pick<SketchData, 'ways'>): readonly Place[] {
  return [...new Map(ways.flatMap(([gate]) => (gate ? [[gate.join(), gate] as const] : []))).values()];
}

/** How large the drawing is. */
export const frameOf = ({ land }: Pick<SketchData, 'land'>) => ({ columns: land[0]?.length ?? 1, rows: land.length });

/** An edit: a level that is changed is made for the rules it is changed under. */
export const withSketch = (document: Document, change: Partial<SketchData>): Document => ({
  ...document,
  rules: RULES,
  sketch: { ...document.sketch, ...change },
});
export const withPlay = (document: Document, change: Partial<PlayData>): Document => ({
  ...document,
  rules: RULES,
  play: { ...document.play, ...change },
});
