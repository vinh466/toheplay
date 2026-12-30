// The Studio's flow: it has the level on the bench drawn after every change, and shows everybody what came of it. The
// parts know nothing of each other: which level is open and where it is kept (bench/), the land and the pointer (view/,
// hand.ts), the panels (panels/), what a level is and how it changes (draft/), the workers (work/), the shelf behind the
// server (shelf.ts), the browser (browser.ts).
import './studio.css';
import { loadPieces } from '../client/scene/pieces.ts';
import { ENEMIES, type EnemyKind } from '../content/units.ts';
import { fromOffset } from '../rules/hex.ts';
import type { Hour } from '../rules/level.ts';
import type { GameMap } from '../rules/map.ts';
import type { Cells, Place } from '../sketch/draw.ts';
import { type Answer, type Note, startBench } from './bench/bench.ts';
import { inBrowser } from './browser.ts';
import { mapOf } from './draft/check.ts';
import { type Document, fileOf, frameOf, nameOfCells, unfinishedOf, wishOf, withPlay } from './draft/document.ts';
import { say } from './draft/faults.ts';
import { finishedAs, missesOf, triedFor } from './draft/finished.ts';
import { pinsOf } from './draft/points.ts';
import { giveFile, giveText } from './give.ts';
import { createHand } from './hand.ts';
import type { Actions, Model } from './panels/model.ts';
import { createPage } from './panels/page.ts';
import { createTalk } from './panels/talk.ts';
import { openTry } from './panels/trying.ts';
import { sayNote, WORDS } from './panels/words.ts';
import { readShelf, writeLevel } from './shelf.ts';
import { createTrial } from './trial.ts';
import { createStage } from './view/stage.ts';
import { createDrawing, type Drawn } from './work/drawing.ts';

/** A level on its way through the drawing worker. */
interface Wish {
  readonly document: Document;
  /** Counts the levels that were opened: what was drawn of an older one is of no use. */
  readonly visit: number;
  readonly at: number;
}

const root = document.querySelector<HTMLElement>('#studio');
if (!root) throw new Error('#studio is missing from index.html');

let visit = 0;
/** The newest drawing, and what it was drawn from. */
let drawn: (Drawn & { readonly of: Document }) | undefined;
/** The last land that could be drawn. */
let good: { readonly cells: Cells; readonly map: GameMap } | undefined;
/** Names the land that the stage shows. */
let onStage = '';
let took: Model['took'];
let hour: Hour = 'day';

const talk = createTalk();
const drawing = createDrawing<Wish>(take, (error) => {
  console.error(error);
  talk.add(WORDS.noDrawing, true);
});

function trouble(words: string, error?: unknown): void {
  if (error !== undefined) console.error(error);
  talk.say(words, true);
}

const { bench, notes } = await startBench({
  ...inBrowser,
  shelf: { read: readShelf, write: writeLevel },
  asks: {
    leaves() {
      if (!confirm(WORDS.leaves)) return false;
      exportFile();
      return true;
    },
    replaces: () => confirm(WORDS.replaces),
    forgets: () => confirm(WORDS.forgets),
  },
  newId: WORDS.newId,
});
const { piece } = bench;

// ---- the level changes, and is drawn

const change: Actions['edit'] = (make, run) => {
  if (piece.edit(make, run)) changed();
};
function changed(): void {
  trial.drop();
  drawing.ask({ document: piece.document, visit, at: performance.now() });
  keepSoon();
  show();
}

/** What the drawing worker made of a level. */
function take(result: Drawn, { document: of, visit: when, at }: Wish): void {
  // Meanwhile another level was opened.
  if (when !== visit) return;
  const hadLand = good !== undefined;
  const isFirst = drawn === undefined;
  drawn = { ...result, of };
  if (result.cells && result.map) good = { cells: result.cells, map: result.map };
  if (piece.drawn(result.map && result.cells)) talk.add(WORDS.redrawn, true);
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

/** The level is whole, and what is drawn is the level as it is now. */
const isReady = () => drawn?.level !== undefined && drawn.of === piece.document;

/** Gives the stage another land, if it is another; then it says how long that took. */
function setLand() {
  const { sketch, play } = piece.document;
  const { season } = play.look;
  const frame = frameOf(sketch);
  // Without a land there is only the keep, where it is set.
  const next = JSON.stringify([good ? nameOfCells(good.cells) : sketch.keep, frame, season]);
  if (next === onStage) return undefined;
  onStage = next;
  return stage.setLand({ map: good?.map, frame, keep: sketch.keep, season });
}

// ---- opening, keeping and writing

let timer = 0;
function keepSoon(): void {
  clearTimeout(timer);
  timer = window.setTimeout(() => {
    if (!bench.keep()) talk.add(WORDS.notKept, true);
    // It is in the list as one that is changed.
    show();
  }, 300);
}

/** Shows the level that is on the bench now. */
function begin(): void {
  visit += 1;
  drawn = took = undefined;
  const { cells } = piece;
  const map = cells && mapOf(cells);
  good = cells && map ? { cells, map } : undefined;
  hand.start();
  show();
  setLand();
  stage.start();
  changed();
}
function tell(all: readonly Note[]): void {
  for (const note of all) {
    if ('error' in note) console.error(note.error);
    const { text, isTrouble } = sayNote(note);
    talk.add(text, isTrouble);
  }
}
/** How many levels are asked for and not here yet. */
let coming = 0;
/** A person asked for another level: shows it, if it could be opened, and says what there is to say. */
async function go(asked: Promise<Answer>): Promise<void> {
  coming += 1;
  const answer = await asked.finally(() => {
    coming -= 1;
  });
  talk.clear();
  if (answer.isOpened) begin();
  else show();
  tell(answer.notes);
}

/** The level's file with its name by content, if it is whole. */
const wholeFile = () =>
  drawn?.cells && drawn.hash && isReady()
    ? { ...fileOf(piece.document, drawn.cells, triedFor(piece.tried, drawn.hash)), hash: drawn.hash }
    : undefined;

function exportFile(): void {
  const whole = wholeFile();
  const { id } = piece.document;
  if (whole) giveFile(`${id}.json`, whole);
  else giveFile(`${id || WORDS.newId}.unfinished.json`, unfinishedOf(piece.document, piece.cells, piece.tried));
  talk.say(whole ? WORDS.exported : WORDS.exportedUnfinished);
}
function exportDraft(key: string): void {
  const draft = inBrowser.drafts.read(key);
  if (!draft?.trouble) return;
  giveText(`${draft.name.replaceAll(/[^\w-]+/g, '-')}.draft.json`, draft.text);
  talk.say(WORDS.exported);
}

async function write(): Promise<void> {
  const file = wholeFile();
  if (!file) return;
  const { document } = piece;
  try {
    const answer = await bench.write(file);
    if ('refused' in answer) trouble(WORDS.refused[answer.refused] ?? WORDS.notWritten);
    else {
      talk.say(WORDS.written(answer.written));
      if (!trial.isFound(document)) talk.add(WORDS.notSearched(document.play.strength));
    }
  } catch (error) {
    trouble(WORDS.noShelf, error);
  }
  show();
}

// ---- machines play, and the maker

const trial = createTrial({
  now: () => piece.document,
  level: () => (isReady() ? drawn?.level : undefined),
  setStrength: (strength) => change((document) => withPlay(document, { strength })),
  played: (hash, wins) => nowIsTried(hash, { wins }),
  failed: (error) => trouble(WORDS.noPlaying, error),
  show,
});
function nowIsTried(...[hash, what]: Parameters<typeof piece.nowTried>): void {
  piece.nowTried(hash, what);
  keepSoon();
  show();
}
function play(): void {
  const file = wholeFile();
  if (!file) return;
  openTry(file, () => nowIsTried(file.hash, { won: true }));
}

// ---- the page

const hand = createHand({ now: () => piece.document, edit: change, settle: piece.settle, show });

const page = createPage(
  root,
  {
    edit: change,
    settle: piece.settle,
    undo: () => {
      if (piece.undo()) changed();
    },
    redo: () => {
      if (piece.redo()) changed();
    },
    open: (key) => void go(bench.open(key)),
    create: () => void go(bench.create()),
    forget: (key) => void go(bench.forget(key)),
    openFile: async (file) => go(bench.openFile(await file.text())),
    exportFile,
    exportDraft,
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

function modelNow(): Model {
  const { key, isNamed, lists } = bench;
  const { document: now, tried, canUndo, canRedo } = piece;
  const hash = drawn?.hash;
  const wins = hash === undefined ? undefined : triedFor(tried, hash)?.wins;
  const { tool, brushes, line, pin, pending } = hand;
  return {
    document: now,
    ...{ key, isNamed, lists, canUndo, canRedo },
    ...{ tool, brushes, line, pin, pending, hour, took, wins },
    faults: drawn ? drawn.faults.map((fault) => say((drawn as { of: Document }).of, fault)) : [],
    hasLand: good !== undefined,
    finished: finishedAs(hash, tried),
    machines: {
      busy: trial.busy,
      scores: trial.scoresOf(hash),
      misses: wins ? missesOf(wins, wishOf(now)) : [],
    },
    isReady: isReady(),
  };
}

function show(): void {
  const model = modelNow();
  page.show(model);
  const { sketch } = piece.document;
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
addEventListener('pagehide', bench.keep);
// What could not be kept is not lost by a slip.
addEventListener('beforeunload', (event) => {
  if (!bench.keep()) event.preventDefault();
});
begin();
tell(notes);

/** What the page gives to a test. */
export interface Studio {
  readonly model: Model;
  /** Nothing is being opened or drawn: what is shown is what is so. */
  readonly isStill: boolean;
  where(place: Place): { readonly x: number; readonly y: number };
}
const forTests: Studio = {
  get model() {
    return modelNow();
  },
  get isStill() {
    return coming === 0 && !drawing.isBusy && stage.isDrawn;
  },
  where: (place) => stage.where(fromOffset(...place)),
};
Object.assign(window, { studio: forTests });
