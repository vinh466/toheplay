// No work is lost at the Studio's bench: in two pages at once, with drafts of a newer Studio, with a storage that is full,
// with files that cannot be read. One browser has one storage and one set of locks for all its pages; the shelf is the
// real one, on a copy in a temporary folder.
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RULES } from '../rules/level.ts';
import { type Answer, type Bench, type BenchOf, type Note, startBench } from '../studio/bench/bench.ts';
import { draftsIn, type Store } from '../studio/bench/drafts.ts';
import { check } from '../studio/draft/check.ts';
import { type Document, fileOf, withPlay } from '../studio/draft/document.ts';
import { hashOf } from '../studio/work/seal.ts';
import { shelfAt } from '../tools/shelf.ts';
import { sketches } from './sketches.ts';

let folder = '';
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'thu-thanh-bench-'));
  cpSync(fileURLToPath(new URL('../content/', import.meta.url)), folder, { recursive: true });
});
afterEach(() => {
  rmSync(folder, { recursive: true, force: true });
});
const pathOf = (id: string) => join(folder, 'levels', `${id}.json`);
const fileAt = (id: string) => JSON.parse(readFileSync(pathOf(id), 'utf8'));
/** Somebody else writes a file of the game, by hand or by git. */
const rewrite = (id: string, change: (file: Record<string, unknown>) => unknown) =>
  writeFileSync(pathOf(id), JSON.stringify(change(fileAt(id))));

const PREFIX = 'thu-thanh-studio/';
const starts = sketches().map(({ name, draft }) => ({ id: name.replace('.json', ''), draft }));

interface Page {
  readonly bench: Bench;
  readonly notes: readonly Note[];
  /** What the person was asked, in order. */
  readonly asked: string[];
  /** The page goes away, as the browser lets it. */
  close(): void;
}
/** A browser: `kept` are the drafts as they lie there. */
function browserOf(from = folder) {
  const all = new Map<string, string>();
  const held = new Set<string>();
  const state = { room: Number.POSITIVE_INFINITY, last: undefined as string | undefined };
  const store: Store = {
    get length() {
      return all.size;
    },
    key: (index) => [...all.keys()][index] ?? null,
    getItem: (name) => all.get(name) ?? null,
    setItem(name, value) {
      if (value.length > state.room) throw new Error('QuotaExceededError');
      all.set(name, value);
    },
    removeItem: (name) => void all.delete(name),
  };
  const shelf = shelfAt(from);
  /** `says`: the answers of the person; to anything else it is no. */
  async function page(
    says: Partial<Record<keyof BenchOf['asks'], boolean>> = {},
    write = shelf.put,
    isThere = () => true,
  ): Promise<Page> {
    const asked: string[] = [];
    const mine = new Set<string>();
    const ask = (what: keyof BenchOf['asks']) => () => {
      asked.push(what);
      return says[what] ?? false;
    };
    const { bench, notes } = await startBench({
      drafts: draftsIn(store),
      shelf: {
        async read() {
          if (!isThere()) throw new Error('nobody answers');
          return { levels: JSON.parse(JSON.stringify(shelf.levels())), starts };
        },
        write: async (id, file, opened) => write(id, JSON.parse(JSON.stringify(file)), opened),
      },
      async hold(key) {
        if (held.has(key)) return undefined;
        held.add(key);
        mine.add(key);
        return () => {
          held.delete(key);
          mine.delete(key);
        };
      },
      last: {
        get: () => state.last,
        set: (key) => {
          state.last = key;
        },
      },
      asks: { leaves: ask('leaves'), replaces: ask('replaces'), forgets: ask('forgets') },
      newId: 'man-moi',
    });
    return {
      bench,
      notes,
      asked,
      close() {
        bench.keep();
        for (const key of mine) held.delete(key);
      },
    };
  }
  return {
    page,
    state,
    /** The drafts by key, as text. */
    get kept() {
      return Object.fromEntries([...all].map(([name, text]) => [name.slice(PREFIX.length), text]));
    },
    /** Writes a draft as another Studio did. */
    put: (key: string, text: string) => void all.set(PREFIX + key, text),
  };
}
type Browser = ReturnType<typeof browserOf>;

const codes = ({ notes }: Pick<Answer, 'notes'>) => notes.map(({ code }) => code);
const gold = (amount: number) => (document: Document) => withPlay(document, { gold: amount });
const goldIn = (text: string | undefined) => JSON.parse(text ?? 'null')?.file.play.gold;
/** The text of a draft with something in its file changed. */
const changed = (text: string | undefined, change: (file: Record<string, unknown>) => void) => {
  const kept = JSON.parse(text ?? '');
  change(kept.file);
  return JSON.stringify(kept);
};
/** The level on the bench as the page would send it, played and won. */
async function finished({ piece }: Bench) {
  const { cells } = check(piece.document);
  if (!cells) throw new Error('no cells');
  const hash = await hashOf(fileOf(piece.document, cells, undefined));
  piece.drawn(cells);
  piece.nowTried(hash, { wins: { weak: 20, ordinary: 40, good: 50 } });
  piece.nowTried(hash, { won: true });
  return { ...fileOf(piece.document, cells, piece.tried), hash };
}
/** Puts a new level into the game. */
async function written(browser: Browser, id: string): Promise<void> {
  const { bench, close } = await browser.page();
  await bench.open('start:dao-nho');
  bench.piece.edit((document) => ({ ...document, id }));
  expect(await bench.write(await finished(bench))).toEqual({ written: id });
  close();
}

describe('two pages', () => {
  it('have keys of their own, asked for when they are needed', async () => {
    const browser = browserOf();
    const [a, b] = [await browser.page(), await browser.page()];
    expect([a.bench.key, b.bench.key], 'nothing is kept yet').toEqual(['new:1', 'new:2']);
    // The last land to become a level: a draft from a level's own land is called otherwise than the level.
    await a.bench.open('start:ngoi-sao');
    a.bench.piece.edit(gold(111));
    a.bench.keep();
    await b.bench.open('start:dao-nho');
    b.bench.piece.edit(gold(222));
    b.bench.keep();
    const amounts = Object.values(browser.kept).map(goldIn).sort();
    expect(amounts).toEqual([111, 222]);
    // The draft of a page that is gone keeps its key.
    a.close();
    const c = await browser.page();
    await c.bench.create();
    expect(Object.keys(browser.kept)).not.toContain(c.bench.key);
    expect(c.bench.lists.drafts.map(({ name }) => name)).toContain('ngoi-sao');
  });

  it('do not have one level open at once', async () => {
    const browser = browserOf();
    const a = await browser.page();
    await a.bench.open('level:first');
    a.bench.piece.edit(gold(300));
    const b = await browser.page();
    expect(codes(b), 'it was open last, so it is asked for').toEqual(['elsewhere']);
    b.bench.piece.edit(gold(5));
    const before = [b.bench.key, b.bench.piece.document];
    const answer = await b.bench.open('level:first');
    expect([answer.isOpened, codes(answer)]).toEqual([false, ['elsewhere']]);
    expect([b.bench.key, b.bench.piece.document], 'the bench is as it was').toEqual(before);
    expect(codes(await b.bench.openFile(JSON.stringify(fileAt('first'))))).toEqual(['elsewhere']);
    expect(codes(await (await browser.page({ forgets: true })).bench.forget('level:first'))).toEqual(['elsewhere']);
    a.close();
    expect((await b.bench.open('level:first')).isOpened).toBe(true);
    expect(b.bench.piece.document.play.gold, 'with what the other did last').toBe(300);
  });

  it('leave a draft alone that they did not change', async () => {
    const browser = browserOf();
    const a = await browser.page();
    await a.bench.open('level:first');
    a.bench.piece.edit(gold(321));
    a.close();
    const b = await browser.page();
    expect(b.bench.piece.document.play.gold).toBe(321);
    // A Studio from before there were locks writes under it.
    const other = changed(browser.kept['level:first'], (file) => {
      file.play = { ...(file.play as object), gold: 555 };
    });
    browser.put('level:first', other);
    b.bench.keep();
    await b.bench.open('start:dao-nho');
    b.close();
    expect(browser.kept['level:first']).toBe(other);

    // Nor does one that shows the file of the shelf throw it away.
    const c = await browserOf().page();
    await c.bench.open('level:first');
    const late = browserOf();
    const d = await late.page();
    await d.bench.open('level:first');
    late.put('level:first', other);
    d.close();
    expect(late.kept['level:first']).toBe(other);
  });

  it('keep nothing while a level is as it began, whatever was done and undone', async () => {
    const browser = browserOf();
    const { bench } = await browser.page();
    await bench.open('level:first');
    bench.piece.edit(gold(1));
    bench.keep();
    expect(bench.lists.levels[0]).toMatchObject({ isChanged: true });
    bench.piece.undo();
    bench.keep();
    expect(browser.kept).toEqual({});
    // By hand it is the same as by undoing.
    await bench.open('start:dao-nho');
    const { gold: before } = bench.piece.document.play;
    bench.piece.edit(gold(2));
    bench.piece.edit(gold(before));
    bench.keep();
    expect(browser.kept).toEqual({});
  });
});

describe('a draft that this build cannot read', () => {
  const spoil = {
    'newer-rules': (file: Record<string, unknown>) => {
      file.rules = RULES + 1;
    },
    broken: (file: Record<string, unknown>) => {
      file.draft = { ...(file.draft as object), zones: [] };
    },
  };
  /** A browser with one draft, made by another build. */
  async function withDraft(key: 'level:first' | 'new:1', change: (file: Record<string, unknown>) => void) {
    const browser = browserOf();
    const { bench, close } = await browser.page();
    await bench.open(key === 'new:1' ? 'start:mong-ngua' : key);
    bench.piece.edit((document) => ({ ...gold(777)(document), ...(key === 'new:1' ? { id: 'ho-cua-toi' } : {}) }));
    close();
    const [[at, text] = ['', '']] = Object.entries(browser.kept);
    browser.put(at, changed(text, change));
    browser.state.last = at;
    return { browser, at, text: browser.kept[at] };
  }

  it.each(Object.entries(spoil))('is listed with its reason, %s, and stays as it is', async (why, change) => {
    const { browser, at, text } = await withDraft('new:1', change);
    const { bench, notes, close } = await browser.page();
    expect(notes).toEqual([{ code: 'bad-draft', name: 'ho-cua-toi', trouble: why }]);
    expect(bench.key).not.toBe(at);
    expect(bench.lists.drafts).toContainEqual({ key: at, name: 'ho-cua-toi', trouble: why });
    // Whatever one does then.
    for (const next of ['', 'start:dao-nho', at, 'level:first', '']) {
      await (next === '' ? bench.create() : bench.open(next));
      expect(bench.key).not.toBe(at);
      bench.piece.edit(gold(1));
    }
    close();
    expect(browser.kept[at]).toBe(text);

    // It can be taken along as it is: the build that made it reads it.
    const draft = draftsIn({ ...storeOf(browser) }).read(at);
    if (!draft?.trouble) throw new Error('it reads');
    expect(JSON.parse(draft.text)).toEqual(JSON.parse(text ?? '').file);
  });

  it('is thrown away when a person says so, and only then', async () => {
    const { browser, at } = await withDraft('new:1', spoil.broken);
    const says = { forgets: false };
    const { bench, asked } = await browser.page(says);
    await bench.forget(at);
    expect(browser.kept).toHaveProperty(at);
    says.forgets = true;
    await bench.forget(at);
    expect(asked).toEqual(['forgets', 'forgets']);
    expect(browser.kept).toEqual({});
  });

  it('holds its level of the game back, for the next edit would be written over it', async () => {
    const { browser, text } = await withDraft('level:first', spoil['newer-rules']);
    const { bench, notes } = await browser.page({ forgets: true });
    expect(notes).toEqual([{ code: 'bad-draft', name: 'first', trouble: 'newer-rules' }]);
    expect(codes(await bench.open('level:first'))).toEqual(['bad-draft']);
    expect(bench.lists.levels[0]).toMatchObject({ isChanged: true, trouble: 'newer-rules' });
    // A file from outside comes in its place only if a person says so.
    expect((await bench.openFile(JSON.stringify(fileAt('first')))).isOpened).toBe(false);
    expect(browser.kept['level:first']).toBe(text);
    await bench.forget('level:first');
    expect((await bench.open('level:first')).isOpened).toBe(true);
  });

  it('may be no JSON at all', async () => {
    const browser = browserOf();
    browser.put('new:4', '{"from":');
    browser.put('new:5', '7');
    const { bench } = await browser.page();
    expect(bench.lists.drafts.slice(0, 2).map(({ key, trouble }) => [key, trouble])).toEqual([
      ['new:4', 'no-json'],
      ['new:5', 'not-a-level'],
    ]);
  });
});
const storeOf = (browser: Browser): Store => {
  const all = Object.entries(browser.kept);
  return {
    length: all.length,
    key: (index) => PREFIX + (all[index]?.[0] ?? ''),
    getItem: (name) => browser.kept[name.slice(PREFIX.length)] ?? null,
    setItem: () => {},
    removeItem: () => {},
  };
};

describe('a file of the shelf that cannot be opened', () => {
  it('leaves its draft, and without one there is a new level, never one without a key', async () => {
    const browser = browserOf();
    const a = await browser.page();
    await a.bench.open('level:first');
    a.bench.piece.edit(gold(321));
    a.close();
    rewrite('first', (file) => ({ ...file, rules: RULES + 1 }));
    const b = await browser.page({ forgets: true });
    expect(b.notes).toEqual([{ code: 'bad-file', trouble: 'newer-rules' }]);
    expect([b.bench.key, b.bench.piece.document.play.gold]).toEqual(['level:first', 321]);
    b.bench.piece.edit(gold(322));
    b.bench.keep();
    expect(goldIn(browser.kept['level:first'])).toBe(322);

    // The draft goes, and nothing can be opened in its place.
    await b.bench.forget('level:first');
    expect(b.bench.key).toMatch(/^new:\d+$/);
    expect(codes(await b.bench.open('level:first'))).toEqual(['bad-file']);
    expect(b.bench.key).toMatch(/^new:\d+$/);
    b.close();
    browser.state.last = 'level:first';
    const c = await browser.page();
    expect([codes(c), c.bench.key]).toEqual([['bad-file'], 'new:1']);
  });

  it('may be no JSON, and the server may be away', async () => {
    writeFileSync(pathOf('first'), '{"format":');
    const browser = browserOf();
    const { bench } = await browser.page();
    expect(await bench.open('level:first')).toEqual({
      isOpened: false,
      notes: [{ code: 'bad-file', trouble: 'not-a-level' }],
    });
    let isThere = true;
    const page = await browser.page({}, undefined, () => isThere);
    isThere = false;
    expect(codes(await page.bench.open('level:first'))).toEqual(['no-shelf', 'bad-file']);
    expect(codes(await page.bench.create())).toEqual(['no-shelf']);
  });
});

describe('a storage that is full', () => {
  it('asks before a level is left that it did not take, and what was kept before is still there', async () => {
    const browser = browserOf();
    const says = { leaves: false };
    const { bench, asked } = await browser.page(says);
    await bench.open('start:mong-ngua');
    bench.piece.edit(gold(100));
    expect(bench.keep()).toBe(true);
    const { key } = bench;
    browser.state.room = 10;
    bench.piece.edit(gold(999));
    expect(bench.keep()).toBe(false);
    for (const leave of [
      () => bench.open('level:first'),
      () => bench.create(),
      () => bench.openFile(JSON.stringify(fileAt('first'))),
    ]) {
      expect((await leave()).isOpened).toBe(false);
      expect([bench.key, bench.piece.document.play.gold]).toEqual([key, 999]);
    }
    expect(asked).toEqual(['leaves', 'leaves', 'leaves']);
    expect(goldIn(browser.kept[key])).toBe(100);
    says.leaves = true;
    expect((await bench.open('level:first')).isOpened).toBe(true);
    // Whoever changed nothing is asked nothing.
    await bench.create();
    expect(asked).toHaveLength(4);
  });
});

describe('a file from elsewhere', () => {
  it('is another state of a level of the game, or a level of its own, and is kept at once', async () => {
    const browser = browserOf();
    const says = { replaces: false };
    const { bench, asked } = await browser.page(says);
    const sent = (id: string, amount: number) =>
      JSON.stringify({ ...fileAt('first'), id, play: { ...fileAt('first').play, gold: amount } });
    await bench.openFile(sent('ho-la', 5));
    expect(goldIn(browser.kept[bench.key])).toBe(5);
    expect([bench.key.startsWith('new:'), bench.isNamed]).toEqual([true, false]);
    await bench.openFile(sent('first', 6));
    expect([bench.key, bench.isNamed, goldIn(browser.kept['level:first'])]).toEqual(['level:first', true, 6]);
    // There is a draft of it now, and nobody says that it may go.
    expect((await bench.openFile(sent('first', 7))).isOpened).toBe(false);
    expect([asked, bench.piece.document.play.gold]).toEqual([['replaces'], 6]);
    says.replaces = true;
    expect((await bench.openFile(sent('first', 7))).isOpened).toBe(true);
    expect(goldIn(browser.kept['level:first'])).toBe(7);
    expect(codes(await bench.openFile('{'))).toEqual(['bad-choice']);
    expect(bench.key).toBe('level:first');
  });

  it('says when the tool draws other cells than it has, and an unfinished one claims nothing', async () => {
    const { bench } = await browserOf().page();
    const file = fileAt('first');
    const land = file.play.land.with(0, file.play.land[0].replace('t', '.'));
    const other = { ...file, id: 'o-khac', play: { ...file.play, land } };
    const redrawn = async (sent: unknown) => {
      expect((await bench.openFile(JSON.stringify(sent))).isOpened).toBe(true);
      const { cells } = check(bench.piece.document);
      const said = bench.piece.drawn(cells);
      expect(bench.piece.drawn(cells), 'only once').toBe(false);
      return said;
    };
    expect(await redrawn(other)).toBe(true);
    expect(await redrawn({ ...file, id: 'nhu-cu' })).toBe(false);
    expect(await redrawn({ ...other, format: 'thu-thanh/unfinished' })).toBe(false);
  });

  it('may have names that nobody here knows: it is said once, and they are in the draft', async () => {
    const browser = browserOf();
    const { bench } = await browser.page();
    const sent = (id: string) => JSON.stringify({ ...fileAt('first'), id, words: { vi: 'Hồ' } });
    expect((await bench.openFile(sent('mot'))).notes).toEqual([{ code: 'strangers', names: ['words'] }]);
    expect((await bench.openFile(sent('hai'))).notes).toEqual([]);
    expect(JSON.parse(browser.kept[bench.key] ?? '').file.words).toEqual({ vi: 'Hồ' });
  });
});

describe('a level of another branch', () => {
  it('is listed as a draft, opens as what it is, and can be written here', async () => {
    const browser = browserOf();
    const order = readFileSync(join(folder, 'order.json'), 'utf8');
    await written(browser, 'nhanh-khac');
    const a = await browser.page();
    await a.bench.open('level:nhanh-khac');
    a.bench.piece.edit(gold(171));
    a.close();
    // The same browser, in a branch without that level.
    rmSync(pathOf('nhanh-khac'));
    writeFileSync(join(folder, 'order.json'), order);
    const { bench, notes } = await browser.page();
    expect(codes({ notes })).toEqual(['not-here']);
    expect([bench.key, bench.isNamed, bench.piece.document.play.gold]).toEqual(['level:nhanh-khac', true, 171]);
    await bench.create();
    expect(bench.lists.drafts.map(({ key }) => key)).toEqual(['level:nhanh-khac', bench.key]);
    expect(bench.lists.levels.map(({ key }) => key)).not.toContain('level:nhanh-khac');

    // Another level of that name does not come over it.
    bench.piece.edit((document) => ({ ...document, id: 'nhanh-khac' }));
    expect(await bench.write({ id: 'nhanh-khac' })).toEqual({ refused: 'other-draft' });
    await bench.open('level:nhanh-khac');
    expect(await bench.write(await finished(bench))).toEqual({ written: 'nhanh-khac' });
    expect(browser.kept).not.toHaveProperty('level:nhanh-khac');
  });
});

describe('writing into the game', () => {
  it('makes a level of it, whose name stays through all that is undone', async () => {
    const browser = browserOf();
    const { bench } = await browser.page();
    await bench.open('start:dao-nho');
    for (const id of ['h', 'ho', 'ho-moi']) bench.piece.edit((document) => ({ ...document, id }), 'id');
    bench.piece.settle();
    bench.piece.edit(gold(171));
    bench.piece.edit(gold(172));
    bench.piece.undo();
    bench.keep();
    expect(Object.keys(browser.kept)).toEqual([bench.key]);
    const file = await finished(bench);
    expect(await bench.write(file)).toEqual({ written: 'ho-moi' });
    expect([bench.key, bench.isNamed, browser.kept]).toEqual(['level:ho-moi', true, {}]);
    // The first level is from before the Studio: nobody has won it here.
    const unwon = Object.fromEntries(bench.lists.levels.map(({ name, isUnwon }) => [name, isUnwon]));
    expect(unwon).toMatchObject({ first: true, 'ho-moi': false });

    const steps: [string, number][] = [];
    const { piece } = bench;
    while (piece.undo()) steps.push([piece.document.id, piece.document.play.gold]);
    expect(steps, 'naming it was a step and is none any more').toEqual([['ho-moi', 150]]);
    while (piece.redo()) steps.push([piece.document.id, piece.document.play.gold]);
    expect(steps.slice(1)).toEqual([
      ['ho-moi', 171],
      ['ho-moi', 172],
    ]);
    // And it is written again as the same level.
    expect(await bench.write(await finished(bench))).toEqual({ written: 'ho-moi' });
    expect(fileAt('ho-moi').play.gold).toBe(172);
    expect(await bench.write({ id: 'first' }), 'but not over another').toEqual({ refused: 'taken' });
  });

  it('keeps what is changed while it is under way', async () => {
    const browser = browserOf();
    const { put } = shelfAt(folder);
    const { bench } = await browser.page({}, (...sent) => {
      bench.piece.edit(gold(1));
      return put(...sent);
    });
    await bench.open('start:dao-nho');
    bench.piece.edit((document) => ({ ...document, id: 'ho-moi' }));
    await bench.write(await finished(bench));
    expect(goldIn(browser.kept['level:ho-moi'])).toBe(1);
    expect(Object.keys(browser.kept)).toEqual(['level:ho-moi']);
  });

  it('is known again when the page went away before it heard of it', async () => {
    const browser = browserOf();
    const hears = { isGone: true };
    const { put } = shelfAt(folder);
    const deaf = (...sent: Parameters<typeof put>) => {
      const answer = put(...sent);
      if (hears.isGone) throw new Error('the page is gone');
      return answer;
    };
    const a = await browser.page({}, deaf);
    await a.bench.open('start:dao-nho');
    a.bench.piece.edit((document) => ({ ...document, id: 'ho-moi' }));
    await expect(a.bench.write(await finished(a.bench))).rejects.toThrow('gone');
    a.close();
    expect(Object.keys(browser.kept)).toEqual(['new:2']);
    const b = await browser.page({}, deaf);
    expect([b.bench.key, codes(b), browser.kept]).toEqual(['level:ho-moi', [], {}]);

    // The same for a level that was there: nobody else changed its file.
    b.bench.piece.edit(gold(171));
    await expect(b.bench.write(await finished(b.bench))).rejects.toThrow('gone');
    b.close();
    const c = await browser.page();
    expect([c.bench.key, codes(c), browser.kept]).toEqual(['level:ho-moi', [], {}]);
    expect(await c.bench.write(await finished(c.bench))).toEqual({ written: 'ho-moi' });
  });

  it('refuses when somebody changed the file, says so when the draft is opened, and there is a way out', async () => {
    const browser = browserOf();
    await written(browser, 'ho-moi');
    const a = await browser.page();
    a.bench.piece.edit(gold(171));
    rewrite('ho-moi', (file) => file);
    const file = await finished(a.bench);
    expect(await a.bench.write(file)).toEqual({ refused: 'changed' });
    a.close();
    const b = await browser.page({ replaces: true });
    expect([b.bench.piece.document.play.gold, codes(b)]).toEqual([171, ['changed']]);
    expect((await b.bench.openFile(JSON.stringify(file))).notes).toEqual([]);
    expect(await b.bench.write(await finished(b.bench))).toEqual({ written: 'ho-moi' });
  });

  it('reads the shelf again for each level, so nobody begins from a file that is old', async () => {
    const browser = browserOf();
    const [a, b] = [await browser.page(), await browser.page()];
    await a.bench.open('level:first');
    rewrite('first', (file) => ({ ...file, play: { ...(file.play as object), gold: 1 } }));
    a.close();
    await b.bench.open('level:first');
    expect(b.bench.piece.document.play.gold).toBe(1);
  });
});
