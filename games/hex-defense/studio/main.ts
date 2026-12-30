// The Studio's flow: it holds the level one works on, has it drawn after every change, and shows everybody what came of
// it. The parts know nothing of each other: the land and the pointer (view/, hand.ts), the panels (panels/), what a level
// is and how it changes (draft/), the workers (work/), the shelf behind the server (shelf.ts), what the browser keeps
// (kept.ts).
import './studio.css';
import { loadPieces } from '../client/scene/pieces.ts';
import { ENEMIES, type EnemyKind } from '../content/units.ts';
import { fromOffset } from '../rules/hex.ts';
import type { Hour } from '../rules/level.ts';
import type { GameMap } from '../rules/map.ts';
import type { Cells, Place } from '../sketch/draw.ts';
import { mapOf } from './draft/check.ts';
import {
  type Document,
  fileOf,
  frameOf,
  newDocument,
  open as openLevel,
  openText,
  type SketchData,
  startFrom,
  unfinishedOf,
  wishOf,
  withPlay,
} from './draft/document.ts';
import { say, TROUBLES } from './draft/faults.ts';
import { finishedAs, missesOf, nowTried, type Tried, triedFor } from './draft/finished.ts';
import { edit, type History, historyOf, redo, settle, undo } from './draft/history.ts';
import { pinsOf } from './draft/points.ts';
import { giveFile } from './give.ts';
import { createHand } from './hand.ts';
import * as browser from './kept.ts';
import type { Actions, Model } from './panels/model.ts';
import { createPage } from './panels/page.ts';
import { createTalk } from './panels/talk.ts';
import { openTry } from './panels/trying.ts';
import { WORDS } from './panels/words.ts';
import { readShelf, type Shelf, writeLevel } from './shelf.ts';
import { createTrial } from './trial.ts';
import { createStage } from './view/stage.ts';
import { createDrawing, type Drawn } from './work/drawing.ts';

/** The level on the bench, and where it came from. */
interface Bench {
  /** The name it is kept under: `level:` with its id for one of the game, `new:` with a number for others. */
  readonly key: string;
  /** What the shelf has: while the level is that, there is nothing to keep. */
  readonly began?: { readonly document: Document; readonly tried: Tried | undefined };
  /** The version of its file; none for a level that is not on the shelf. */
  readonly from?: string | undefined;
}
/** What one works on: a level, what was tried of it, and the last good cells. */
interface Work {
  readonly document: Document;
  readonly tried?: Tried | undefined;
  readonly cells?: Cells | undefined;
}
/** A level on its way through the drawing worker. */
interface Wish {
  readonly document: Document;
  readonly key: string;
  readonly at: number;
}

const root = document.querySelector<HTMLElement>('#studio');
if (!root) throw new Error('#studio is missing from index.html');

let shelf: Shelf = { levels: [], starts: [] };
let bench: Bench = { key: '' };
let history: History<Document> = historyOf(newDocument('x'));
let tried: Tried | undefined;
/** The newest drawing, and what it was drawn from. */
let drawn: (Drawn & { readonly of: Document }) | undefined;
/** The last land that could be drawn. */
let good: { readonly cells: Cells; readonly map: GameMap } | undefined;
/** The cells in the file that was opened, until the tool has drawn its sketch once. */
let cellsInFile: Cells | undefined;
/** Names the land that the stage shows. */
let onStage = '';
let took: Model['took'];
let hour: Hour = 'day';

const talk = createTalk();
const drawing = createDrawing<Wish>(take, (error) => trouble(WORDS.noDrawing, error));

function trouble(words: string, error?: unknown): void {
  if (error !== undefined) console.error(error);
  talk.say(words, true);
}

// ---- the level changes, and is drawn

const change: Actions['edit'] = (make, run) => {
  const next = edit(history, make(history.now), run);
  if (next === history) return;
  history = next;
  changed();
};
function step(way: (history: History<Document>) => History<Document>): void {
  const next = way(history);
  if (next.now === history.now) return;
  history = next;
  changed();
}
function changed(): void {
  trial.drop();
  drawing.ask({ document: history.now, key: bench.key, at: performance.now() });
  keepSoon();
  show();
}

/** What the drawing worker made of a level. */
function take(result: Drawn, { document: of, key, at }: Wish): void {
  // Meanwhile another level was opened.
  if (key !== bench.key) return;
  const hadLand = good !== undefined;
  const isFirst = drawn === undefined;
  drawn = { ...result, of };
  if (result.cells && result.map) good = { cells: result.cells, map: result.map };
  if (cellsInFile && result.cells && nameOf(cellsInFile) !== nameOf(result.cells)) trouble(WORDS.redrawn);
  cellsInFile = undefined;
  // First what is written over the land, for the stage draws both at once.
  show();
  const land = setLand();
  if (land) {
    if (isFirst && !hadLand) stage.start();
    const before = performance.now() - at - land.full;
    took = { handed: before + land.handed, full: before + land.full };
    show();
  }
  trial.drawn();
}

const nameOf = (cells: Cells) => JSON.stringify([cells.land, cells.heights, cells.gates, cells.slopes, cells.rivers]);
/** The level is whole, and what is drawn is the level as it is now. */
const isReady = () => drawn?.level !== undefined && drawn.of === history.now;

/** Gives the stage another land, if it is another; then it says how long that took. */
function setLand() {
  const { sketch, play } = history.now;
  const { season } = play.look;
  const frame = frameOf(sketch);
  // Without a land there is only the keep, where it is set.
  const next = JSON.stringify([good ? nameOf(good.cells) : sketch.keep, frame, season]);
  if (next === onStage) return undefined;
  onStage = next;
  return stage.setLand({ map: good?.map, frame, keep: sketch.keep, season });
}

// ---- opening and keeping

let timer = 0;
function keepSoon(): void {
  clearTimeout(timer);
  timer = window.setTimeout(keepNow, 300);
}
function keepNow(): void {
  clearTimeout(timer);
  const { key, began, from } = bench;
  if (key === '') return;
  browser.rememberLast(key);
  const { now } = history;
  if (now === began?.document && tried === began.tried) browser.forget(key);
  else if (!browser.keep(key, now, good?.cells, tried, from)) trouble(WORDS.notKept);
}

const levelKey = (id: string) => `level:${id}`;
const inShelf = (key: string) => shelf.levels.find(({ id }) => levelKey(id) === key);
/** A key and a name that nothing else has. */
function freshKey(): string {
  for (let i = 1; ; i++) {
    const key = `new:${i}`;
    if (key !== bench.key && !browser.keptNames.has(key)) return key;
  }
}
function freshId(base: string): string {
  const taken = new Set([...shelf.levels.map(({ id }) => id), ...browser.keptNames.values()]);
  for (let i = 1; ; i++) {
    const id = i === 1 ? base : `${base}-${i}`;
    if (!taken.has(id)) return id;
  }
}

/** Puts a level on the bench. */
function put(next: Bench, work: Work): void {
  talk.clear();
  bench = next;
  history = historyOf(work.document);
  tried = work.tried;
  drawn = took = cellsInFile = undefined;
  const map = work.cells && mapOf(work.cells);
  good = work.cells && map ? { cells: work.cells, map } : undefined;
  hand.start();
  show();
  setLand();
  stage.start();
  changed();
}
/** A level that is on no shelf yet. While it is as it `began`, there is nothing to keep. */
const begin = (work: Work, began?: Bench['began']) => put({ key: freshKey(), ...(began ? { began } : {}) }, work);
const beginWith = (document: Document) => begin({ document }, { document, tried: undefined });

function openKey(key: string): void {
  keepNow();
  const start = shelf.starts.find(({ id }) => `start:${id}` === key);
  if (start) {
    beginWith(startFrom(freshId(start.id), start.draft as SketchData));
    return;
  }
  const mine = browser.kept(key);
  const onShelf = inShelf(key);
  const file = onShelf && openLevel(onShelf.file);
  if (file && 'trouble' in file) trouble(TROUBLES[file.trouble]);
  else if (mine) {
    put({ key, ...(file ? { began: file } : {}), from: mine.from }, mine);
    // Better said now than after another hour of work on it.
    if (onShelf && onShelf.version !== mine.from) trouble(WORDS.refused.changed ?? WORDS.notWritten);
  } else if (file) {
    put({ key, began: file, from: onShelf?.version }, file);
    cellsInFile = file.cells;
  } else beginWith(newDocument(freshId(WORDS.newId)));
}

async function openFile(chosen: File): Promise<void> {
  const file = openText(await chosen.text());
  if ('trouble' in file) {
    trouble(TROUBLES[file.trouble]);
    return;
  }
  keepNow();
  const key = levelKey(file.document.id);
  const onShelf = inShelf(key);
  if (!onShelf) {
    begin(file);
    return;
  }
  // It is another state of a level of the game, so it goes to that level.
  if (browser.keptNames.has(key) && !confirm(WORDS.replaces)) return;
  put({ key, from: onShelf.version }, file);
}

function forget(key: string): void {
  if (!confirm(WORDS.forgets)) return;
  if (key !== bench.key) {
    browser.forget(key);
    show();
    return;
  }
  // Nothing of it is to be kept again on the way out.
  clearTimeout(timer);
  bench = { key: '' };
  browser.forget(key);
  openKey(inShelf(key) ? key : levelKey(shelf.levels[0]?.id ?? ''));
}

/** The level's file with its name by content, if it is whole. */
const wholeFile = () =>
  drawn?.cells && drawn.hash && isReady()
    ? { ...fileOf(history.now, drawn.cells, triedFor(tried, drawn.hash)), hash: drawn.hash }
    : undefined;

function exportFile(): void {
  const whole = wholeFile();
  const { id } = history.now;
  if (whole) giveFile(`${id}.json`, whole);
  else giveFile(`${id || WORDS.newId}.unfinished.json`, unfinishedOf(history.now, good?.cells, tried));
  talk.say(whole ? WORDS.exported : WORDS.exportedUnfinished);
}

async function write(): Promise<void> {
  const file = wholeFile();
  if (!file) return;
  const { key, from } = bench;
  if (from === undefined && inShelf(levelKey(file.id))) {
    trouble(WORDS.taken);
    return;
  }
  const document = history.now;
  try {
    const answer = await writeLevel(file.id, file, from);
    if ('refused' in answer) {
      trouble(WORDS.refused[answer.refused] ?? WORDS.notWritten);
      return;
    }
    shelf = await readShelf();
    talk.say(WORDS.written(file.id));
    if (bench.key !== key) return;
    // From here on it is a level of the game, and undoing still goes back beyond this.
    browser.forget(key);
    tried = triedFor(tried, file.hash);
    bench = { key: levelKey(file.id), began: { document, tried }, from: answer.version };
    keepNow();
    show();
  } catch (error) {
    trouble(WORDS.noShelf, error);
  }
}

// ---- machines play, and the maker

const trial = createTrial({
  level: () => (isReady() ? drawn?.level : undefined),
  wish: () => wishOf(history.now),
  setStrength: (strength) => change((document) => withPlay(document, { strength })),
  played: (hash, wins) => nowIsTried(hash, { wins }),
  failed: (error) => trouble(WORDS.noPlaying, error),
  show,
});
function nowIsTried(hash: string, what: Parameters<typeof nowTried>[2]): void {
  tried = nowTried(tried, hash, what);
  keepSoon();
  show();
}
function play(): void {
  const file = wholeFile();
  if (!file) return;
  openTry(file, () => nowIsTried(file.hash, { won: true }));
}

// ---- the page

const hand = createHand({ now: () => history.now, edit: change, settle: leave, show });
/** What was one step is over. */
function leave(): void {
  history = settle(history);
}

const page = createPage(
  root,
  {
    edit: change,
    settle: leave,
    undo: () => step(undo),
    redo: () => step(redo),
    open: openKey,
    create: () => openKey(''),
    forget,
    openFile: (file) => void openFile(file),
    exportFile,
    write: () => void write(),
    play,
    tryOut: () => void trial.tryOut(),
    search: () => void trial.search(),
    stop: trial.stop,
    choose: hand.choose,
    brush: hand.brush,
    chooseLine: hand.chooseLine,
    begin: hand.begin,
    removePin: hand.removePin,
    clear: hand.clear,
    setHour: (next) => {
      hour = next;
      stage.setHour(next);
      show();
    },
    show: (fault) => {
      if (fault.at) stage.flyTo(fault.at);
      page.lead(fault);
    },
  },
  talk.element,
);

function lists(): Model['lists'] {
  const kept = browser.keptNames;
  // A new one is in the list before it is kept.
  const drafts = [...new Map([...kept, [bench.key, history.now.id]])].filter(([key]) => key.startsWith('new:'));
  return {
    levels: shelf.levels.map(({ id }) => ({ key: levelKey(id), name: id, isChanged: kept.has(levelKey(id)) })),
    drafts: drafts.map(([key, id]) => ({ key, name: id || key, isChanged: false })),
    starts: shelf.starts.map(({ id }) => ({ key: `start:${id}`, name: id, isChanged: false })),
  };
}

function modelNow(): Model {
  const { now, past, future } = history;
  const hash = drawn?.hash;
  const wins = hash === undefined ? undefined : triedFor(tried, hash)?.wins;
  const { tool, brushes, line, pin, pending } = hand;
  return {
    document: now,
    key: bench.key,
    isOnShelf: bench.from !== undefined,
    lists: lists(),
    ...{ tool, brushes, line, pin, pending, hour, took, wins },
    faults: drawn ? drawn.faults.map((fault) => say((drawn as { of: Document }).of, fault)) : [],
    hasLand: good !== undefined,
    finished: finishedAs(hash, tried),
    machines: {
      busy: trial.busy,
      scores: trial.scoresOf(hash),
      misses: wins ? missesOf(wins, wishOf(now)) : [],
    },
    canUndo: past.length > 0,
    canRedo: future.length > 0,
    isReady: isReady(),
  };
}

function show(): void {
  const model = modelNow();
  page.show(model);
  const { sketch } = history.now;
  // Between a stroke and its land the paint is ahead of what lies below.
  const isBehind = hand.tool === 'land' && drawn?.of.sketch.land !== sketch.land;
  stage.show({
    sketch,
    frame: frameOf(sketch),
    isStale: !drawn?.map || isBehind,
    pins: pinsOf(sketch),
    faults: model.faults,
    ...hand.shown,
  });
}

const pieces = await loadPieces(Object.keys(ENEMIES) as EnemyKind[]);
const stage = (() => {
  try {
    return createStage({ pieces, ...hand.heard });
  } catch (error) {
    trouble(WORDS.noGraphics);
    throw error;
  }
})();
page.hold(stage);
addEventListener('pagehide', keepNow);

try {
  shelf = await readShelf();
} catch (error) {
  trouble(WORDS.noShelf, error);
}
openKey(browser.lastKey() ?? '');

/** What the page gives to a test. */
export interface Studio {
  readonly model: Model;
  /** Nothing is being drawn: what is shown is what is so. */
  readonly isStill: boolean;
  where(place: Place): { readonly x: number; readonly y: number };
}
const forTests: Studio = {
  get model() {
    return modelNow();
  },
  get isStill() {
    return !drawing.isBusy;
  },
  where: (place) => stage.where(fromOffset(...place)),
};
Object.assign(window, { studio: forTests });
