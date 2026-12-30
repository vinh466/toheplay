// What the panels are shown, and what they may ask for. They hold nothing of the level themselves: the flow (main.ts)
// changes it and shows it again.
import type { Hour } from '../../rules/level.ts';
import type { Document } from '../draft/document.ts';
import type { Said } from '../draft/faults.ts';
import type { Finished, Miss, Wins } from '../draft/finished.ts';
import type { LineKind, Pin } from '../draft/points.ts';
import type { Scores } from '../work/playing.ts';

/** What the pointer does on the land. */
export type Tool = 'hand' | 'land' | 'cover' | 'ways' | 'rivers';
export type CoverMark = '.' | 't' | 'o' | ' ';

export interface Brushes {
  /** A digit, or a space for the sea. */
  readonly height: string;
  readonly cover: CoverMark;
  /** How many rings there are around its middle. */
  readonly size: number;
}

/** A line whose first point is still to be set; a road from a gate that is there already has that one. */
export interface Pending {
  readonly kind: LineKind;
  readonly from?: readonly [column: number, row: number];
}

/** One that can be opened. */
export interface Listed {
  readonly key: string;
  readonly name: string;
  /** What is kept in this browser is not what is on the shelf. */
  readonly isChanged: boolean;
}
export interface Lists {
  readonly levels: readonly Listed[];
  /** Kept in this browser alone. */
  readonly drafts: readonly Listed[];
  readonly starts: readonly Listed[];
}

export interface Machines {
  /** What they do now, and how many games are over. */
  readonly busy: { readonly what: 'try' | 'search'; readonly played: number } | undefined;
  /** What came of the last try-out of this very level; without `scores` only the wins are known, from its file. */
  readonly scores: Scores | undefined;
  readonly misses: readonly Miss[];
}

export interface Model {
  readonly document: Document;
  readonly key: string;
  /** A level on the shelf keeps its name. */
  readonly isOnShelf: boolean;
  readonly lists: Lists;
  readonly tool: Tool;
  readonly brushes: Brushes;
  readonly line: { readonly kind: LineKind; readonly index: number } | undefined;
  readonly pin: Pin | undefined;
  readonly pending: Pending | undefined;
  readonly hour: Hour;
  readonly faults: readonly Said[];
  /** There is a land to show: the one of now, or while something is wrong the last good one. */
  readonly hasLand: boolean;
  readonly finished: Finished;
  readonly wins: Wins | undefined;
  readonly machines: Machines;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  /** The level is whole, and it is the one that is shown. */
  readonly isReady: boolean;
  /** How long the last land took. */
  readonly took: { readonly handed: number; readonly full: number } | undefined;
}

export interface Actions {
  /** Changes the level. Edits with the same `run` are one step until `settle`. */
  edit(change: (document: Document) => Document, run?: string): void;
  settle(): void;
  undo(): void;
  redo(): void;
  open(key: string): void;
  create(): void;
  /** Throws away what is kept in this browser. */
  forget(key: string): void;
  openFile(file: File): void;
  exportFile(): void;
  write(): void;
  play(): void;
  tryOut(): void;
  search(): void;
  stop(): void;
  choose(tool: Tool): void;
  brush(change: Partial<Brushes>): void;
  chooseLine(kind: LineKind, index: number): void;
  begin(pending: Pending | undefined): void;
  removePin(): void;
  setHour(hour: Hour): void;
  show(fault: Said): void;
}

/** A part of the page around the land. */
export interface Panel {
  readonly element: HTMLElement;
  show(model: Model): void;
}
