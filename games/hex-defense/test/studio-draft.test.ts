// The Studio's level as a value: read and written, painted, its points moved, undone; what is wrong with it, in words;
// and when it is finished.
import { describe, expect, it } from 'vitest';
import { crewOf, Dropped } from '../bots/crew.ts';
import { FILES } from '../content/files.ts';
import { fromOffset, hexDistance, hexKey } from '../rules/hex.ts';
import { canonical, RULES, readLevel } from '../rules/level.ts';
import type { Place } from '../sketch/draw.ts';
import { line, paint, under } from '../studio/draft/brush.ts';
import { type AnyFault, check, mapOf } from '../studio/draft/check.ts';
import {
  type Document,
  fileOf,
  gatesOf,
  newDocument,
  type Opened,
  open,
  openText,
  type SketchData,
  startFrom,
  strangersIn,
  UNFINISHED,
  unfinishedOf,
  withPlay,
  withSketch,
} from '../studio/draft/document.ts';
import { say } from '../studio/draft/faults.ts';
import {
  finishedAs,
  GAMES,
  isFinished,
  missesOf,
  nowTried,
  readTried,
  type Tried,
  triedFor,
} from '../studio/draft/finished.ts';
import { edit, everywhere, historyOf, redo, settle, undo } from '../studio/draft/history.ts';
import { LONGEST_ID, RANGES, type Ranged } from '../studio/draft/limits.ts';
import { addLine, addPoint, movePin, type Pin, pinsOf, removeLine, removePin } from '../studio/draft/points.ts';
import { hashOf } from '../studio/work/seal.ts';
import { sketches } from './sketches.ts';

const opened = (raw: unknown): Opened => {
  const file = open(raw);
  if ('trouble' in file) throw new Error(file.trouble);
  return file;
};
const FIRST = opened(FILES[0]).document;
const start = (name: string): Document =>
  startFrom(name, sketches().find((one) => one.name === `${name}.json`)?.draft as unknown as SketchData);

/** A land of 11 by 12 cells with a road down its middle, as good as the first level's. */
const plain = (change: Partial<SketchData> = {}): Document =>
  withSketch(newDocument('plain'), {
    land: Array.from({ length: 12 }, () => '0'.repeat(11)),
    keep: [5, 11],
    ways: [[[5, 0]]],
    woods: 0,
    bends: 0,
    ...change,
  });
const pin = (document: Document, at: Place, kind: Pin['kind'] = 'ways'): Pin => {
  const found = pinsOf(document.sketch).find((one) => one.kind === kind && one.at.join() === at.join());
  if (!found) throw new Error(`no pin at ${at.join()}`);
  return found;
};

describe('a document', () => {
  it('is written back as the file it was read from', () => {
    for (const file of FILES) {
      const { document, cells, tried } = opened(file);
      if (!cells) throw new Error('no cells');
      // The order of the names too: the file is written from this.
      expect(JSON.stringify({ ...fileOf(document, cells, tried), hash: file.hash })).toBe(JSON.stringify(file));
      expect(check(document).cells).toEqual(cells);
    }
  });

  it('carries what it does not know at the top of a file along, in its place, and the reader of the game stays strict', () => {
    const [file] = FILES;
    if (!file) throw new Error('no level');
    const { play, ...head } = file as unknown as Record<string, unknown>;
    const { draft, ...names } = head;
    const words = { vi: 'Hồ nhỏ' };
    // Between names it knows, as another build would write it, and at the end.
    const sent = { ...names, words, play, draft, later: [1] };
    const { document, cells, tried } = opened(sent);
    if (!cells) throw new Error('no cells');
    expect(strangersIn(document)).toEqual(['words', 'later']);
    expect(JSON.stringify({ ...fileOf(document, cells, tried), hash: file.hash })).toBe(JSON.stringify(sent));
    // It stays through an edit and in the browser, and other words are another level.
    const again = opened(unfinishedOf(withPlay(document, { gold: 1 }), cells, undefined));
    expect(fileOf(again.document, cells, undefined)).toHaveProperty('words', words);
    expect(canonical(fileOf(document, cells, tried))).toContain('Hồ nhỏ');
    expect(strangersIn(opened(file).document)).toEqual([]);

    const { level, faults } = check(document);
    expect(level).toBeUndefined();
    expect(faults).toEqual([
      { code: 'field', path: 'words' },
      { code: 'field', path: 'later' },
    ]);
    expect(faults.map((fault) => say(document, fault).text)).toEqual([
      expect.stringContaining('“words” mà bản game này không nhận'),
      expect.stringContaining('“later” mà bản game này không nhận'),
    ]);
  });

  it('keeps what a level is called, and how strong "Dễ" and "Khó" are on it, as it was read, and says nothing of it', () => {
    const text = { name: { vi: 'Hồ nhỏ', en: 'Little lake' }, hint: { vi: 'Đi vòng', en: 'Go around' } };
    const [first] = FILES;
    if (!first) throw new Error('no level');
    const file = { ...first, text, grades: { easy: 40, hard: 160 } };
    const { document, cells, tried } = opened(file);
    if (!cells) throw new Error('no cells');
    expect(strangersIn(document)).toEqual([]);
    expect(check(document).faults).toEqual([]);
    expect(check(document).level).toMatchObject({ text, grades: file.grades });
    expect(JSON.stringify({ ...fileOf(document, cells, tried), hash: file.hash })).toBe(JSON.stringify(file));
    const edited = opened(unfinishedOf(withPlay(document, { gold: 1 }), cells, undefined));
    expect(fileOf(edited.document, cells, undefined)).toMatchObject({ text, grades: file.grades });
    // One that is not whole is said like any wrong value.
    const half = opened({ ...file, text: { ...text, name: { vi: 'Hồ nhỏ' } } }).document;
    expect(check(half).faults.map((fault) => say(half, fault).text)[0]).toContain('“text.name');
  });

  it('keeps what a map allows beyond building as it was read, and says what is wrong in it', () => {
    const [file] = FILES;
    if (!file) throw new Error('no level');
    const allows = (options: unknown) => ({ ...file, play: { ...file.play, options } });
    const sent = allows({ forms: 2, open: ['forms'] });
    const { document, cells, tried } = opened(sent);
    if (!cells) throw new Error('no cells');
    expect(JSON.stringify({ ...fileOf(document, cells, tried), hash: file.hash })).toBe(JSON.stringify(sent));
    expect(check(document).level?.options).toMatchObject({ forms: 2, each: 'once', open: ['forms'] });
    const wrong = opened(allows({ forms: 7 })).document;
    expect(check(wrong).faults.map((fault) => say(wrong, fault).text)[0]).toContain('“play.options.forms”');
  });

  it('is not made from what is no level, or has none of its build', () => {
    const [file] = FILES;
    if (!file) throw new Error('no level');
    const trouble = (raw: unknown) => {
      const result = open(raw);
      return 'trouble' in result ? result.trouble : 'none';
    };
    for (const raw of [null, 7, [], {}, { format: 'x' }]) expect(trouble(raw)).toBe('not-a-level');
    expect(openText('{')).toEqual({ trouble: 'no-json' });
    expect(trouble({ ...file, version: 2 })).toBe('newer-form');
    expect(trouble({ ...file, rules: RULES + 1 })).toBe('newer-rules');
    expect(trouble({ ...file, draft: undefined })).toBe('no-sketch');
    const junk = [null, 'x', [], {}, [[]], [null], { at: [] }];
    const draft: Record<string, unknown> = file.draft;
    const play: Record<string, unknown> = file.play;
    for (const value of junk) {
      for (const name of ['land', 'keep', 'ways', 'seed', 'bridges', 'other']) {
        // No ways at all is a level that has just begun.
        if (name === 'ways' && JSON.stringify(value) === '[]') continue;
        const changed = trouble({ ...file, draft: { ...draft, [name]: value } });
        if (!(name === 'ways' && JSON.stringify(value) === '[[]]')) expect(changed, `draft.${name}`).toBe('broken');
      }
      for (const name of ['strength', 'look', 'other']) {
        expect(trouble({ ...file, play: { ...play, [name]: value } }), `play.${name}`).toBe('broken');
      }
    }
    // Values that are only too large are let in, and are faults.
    expect(trouble({ ...file, play: { ...play, gold: 9_999_999 } })).toBe('none');
  });

  it('keeps an unfinished level whole, faults and all, and no game takes it for a level', () => {
    const good = check(plain());
    if (!good.cells) throw new Error('no cells');
    // The gate is dragged out to sea: the sketch has a fault, and the last good cells are those from before.
    const bad = movePin(plain({ land: plain().sketch.land.with(0, '     '.padEnd(11)) }), pin(plain(), [5, 0]), [4, 0]);
    expect(check(bad).faults).not.toEqual([]);
    const tried: Tried = { hash: 'a'.repeat(64), rules: RULES, games: GAMES, won: true };
    for (const cells of [good.cells, undefined]) {
      const file = unfinishedOf(bad, cells, tried);
      expect(file.format).toBe(UNFINISHED);
      const again = openText(JSON.stringify(file));
      expect(again).toEqual({ document: bad, isWhole: false, cells, tried });
      expect(readLevel(JSON.parse(JSON.stringify(file))).faults).toEqual([{ code: 'not-a-level' }]);
    }
    expect(mapOf(good.cells)?.cells.length).toBe(132);
    // Cells from elsewhere that are no land show none, and stop nothing.
    expect(mapOf({ land: 'x' } as never)).toBeUndefined();
  });

  it('begins with settings that are whole, for as many gates as its land has', () => {
    expect(check(newDocument('new')).faults.map((fault) => 'path' in fault && fault.path)).toEqual([
      'draft.land',
      'draft.ways',
    ]);
    for (const { name } of sketches()) {
      const id = name.replace('.json', '');
      if (FILES.some((file) => file.id === id)) continue;
      const document = start(id);
      const { level, faults } = check(document);
      expect(faults, name).toEqual([]);
      const gates = new Set(level?.waves.flatMap(({ groups }) => groups.map(({ gate }) => gate)));
      expect(gates.size, name).toBe(gatesOf(document.sketch).length);
    }
  });
});

describe('a brush', () => {
  const { sketch } = plain();
  const at = fromOffset;
  it('goes in lines without a gap, and is a hexagon', () => {
    const cells = line(at(1, 1), at(9, 8));
    expect(cells[0]).toEqual(at(1, 1));
    expect(cells.at(-1)).toEqual(at(9, 8));
    expect(cells).toHaveLength(hexDistance(at(1, 1), at(9, 8)) + 1);
    cells.slice(1).forEach((cell, i) => {
      expect(hexDistance(cell, cells[i] as typeof cell)).toBe(1);
    });
    expect(line(at(3, 3), at(3, 3))).toHaveLength(1);
    expect([0, 1, 2, 3].map((size) => new Set(under(at(5, 5), size).map(hexKey)).size)).toEqual([1, 7, 19, 37]);
  });

  it('gives land a height, and takes land away with what was said of its cover', () => {
    const high = paint(sketch, [at(2, 3)], { on: 'land', mark: '2' });
    expect(high.land[3]).toBe('00200000000');
    expect(high.land[2]).toBe(sketch.land[2]);
    const wood = paint(high, [at(2, 3), at(3, 3)], { on: 'cover', mark: 't' });
    expect(wood.cover?.[3]).toBe('  tt       ');
    const sea = paint(wood, [at(2, 3)], { on: 'land', mark: ' ' });
    expect([sea.land[3], sea.cover?.[3]]).toEqual(['00 00000000', '   t       ']);
    expect(paint(sea, [at(2, 3)], { on: 'cover', mark: 'o' }), 'no wood at sea').toBe(sea);
  });

  it('changes nothing where all is so already, or where the drawing has no place', () => {
    expect(paint(sketch, [at(2, 3)], { on: 'land', mark: '0' })).toBe(sketch);
    expect(paint(sketch, [at(-1, 3), at(2, -1), at(120, 0)], { on: 'land', mark: '1' })).toBe(sketch);
    expect(paint(sketch, [at(20, 20)], { on: 'land', mark: ' ' }), 'more sea is not more land').toBe(sketch);
  });

  it('makes the drawing larger to the right and down, for its cover too', () => {
    const covered = paint(sketch, [at(0, 0)], { on: 'cover', mark: 'o' });
    const wide = paint(covered, [at(13, 14)], { on: 'land', mark: '1' });
    for (const rows of [wide.land, wide.cover ?? []]) {
      expect(rows).toHaveLength(15);
      expect(new Set(rows.map((row) => row.length))).toEqual(new Set([14]));
    }
    expect(wide.land[14]).toBe('1'.padStart(14));
    expect(wide.land[0]).toBe('0'.repeat(11).padEnd(14));
    expect(wide.cover?.[0]?.[0]).toBe('o');
  });
});

describe('points', () => {
  const two = start('nga-ba');
  it('are one where roads share them, and move in all of them', () => {
    const shared = pin(two, [8, 13]);
    expect(shared).toMatchObject({ kind: 'ways', lines: [0, 1] });
    const moved = movePin(two, shared, [7, 13]);
    expect(moved.sketch.ways.every((way) => way.some((at) => at.join() === '7,13'))).toBe(true);
    expect(pinsOf(two.sketch).filter((one) => 'gate' in one)).toHaveLength(2);
  });

  it('are set where the road grows least, and in every road that goes the same way there', () => {
    const one = addPoint(
      plain({
        ways: [
          [
            [5, 0],
            [5, 6],
          ],
        ],
      }),
      'ways',
      0,
      [6, 8],
    );
    expect(one.sketch.ways).toEqual([
      [
        [5, 0],
        [5, 6],
        [6, 8],
      ],
    ]);
    expect(addPoint(one, 'ways', 0, [4, 3]).sketch.ways).toEqual([
      [
        [5, 0],
        [4, 3],
        [5, 6],
        [6, 8],
      ],
    ]);
    expect(addPoint(one, 'ways', 0, [5, 6]), 'where one is').toBe(one);
    const both = addPoint(two, 'ways', 1, [6, 14]);
    expect(both.sketch.ways.map((way) => way.filter((at) => at.join() === '6,14').length)).toEqual([1, 1]);
    const river = addPoint(
      plain({
        rivers: [
          [
            [0, 3],
            [4, 3],
          ],
        ],
      }),
      'rivers',
      0,
      [8, 3],
    );
    expect(river.sketch.rivers, 'a river has two open ends').toEqual([
      [
        [0, 3],
        [4, 3],
        [8, 3],
      ],
    ]);
  });

  it('go, and a road or a river without enough of them goes too', () => {
    const all = pinsOf(plain().sketch);
    expect(all.map(({ kind }) => kind)).toEqual(['ways', 'keep']);
    expect(removePin(plain(), pin(plain(), [5, 0])).sketch.ways).toEqual([]);
    const river = plain({
      rivers: [
        [
          [0, 3],
          [4, 3],
        ],
      ],
    });
    expect('rivers' in removePin(river, pin(river, [0, 3], 'rivers')).sketch).toBe(false);
    expect(removePin(plain(), pin(plain(), [5, 11], 'keep'))).toEqual(plain());
  });

  it('take the groups of the waves along when gates come and go', () => {
    const gate = (document: Document) => document.play.waves.map(({ groups }) => groups[0]?.gate);
    const three = addLine(two, 'ways', [[14, 11]]);
    expect(gate(three)).toEqual(gate(two));
    const mine = withPlay(three, {
      waves: [0, 1, 2].map((of) => ({
        groups: [{ enemy: 'walker', count: 1, gap: 1, after: 0, gate: of }],
        health: 100,
        reward: 0,
      })),
    });
    const without = removeLine(mine, 'ways', 1);
    expect(gate(without), 'the one whose gate is gone takes the first').toEqual([0, 0, 1]);
    expect(gate(movePin(mine, pin(mine, [11, 5]), [12, 5])), 'a gate that moves keeps its number').toEqual([0, 1, 2]);
    expect(gate(movePin(mine, pin(mine, [11, 5]), [3, 5])), 'two that become one').toEqual([0, 0, 1]);
  });
});

describe('undoing', () => {
  it('takes a stroke, a drag or a word back at once, and gives it again', () => {
    let history = historyOf('a');
    history = edit(history, 'b');
    for (const now of ['c', 'd', 'e']) history = edit(history, now, 'stroke');
    history = settle(history);
    history = edit(history, 'f', 'stroke');
    expect(history.now).toBe('f');
    const seen = [];
    for (let i = 0; i < 4; i++) {
      history = undo(history);
      seen.push(history.now);
    }
    expect(seen).toEqual(['e', 'b', 'a', 'a']);
    expect(redo(redo(history)).now).toBe('e');
    const other = edit(redo(history), 'x');
    expect(redo(other).now, 'what was undone is gone after another edit').toBe('x');
  });

  it('goes on beyond a change that is made in every step, and what was only that is no step any more', () => {
    let history = historyOf('a1');
    for (const now of ['b1', 'b2', 'c2', 'c3', 'd3']) history = edit(history, now);
    history = undo(undo(history));
    const all = everywhere(
      history,
      (text) => `${text[0]}9`,
      (one, other) => one === other,
    );
    expect(all).toEqual({ now: 'c9', past: ['a9', 'b9'], future: ['d9'], run: undefined });
  });

  it('brings back the very level, with the rules it was made for', () => {
    const history = edit(historyOf(FIRST), withPlay(FIRST, { gold: 1 }));
    expect(history.now.rules).toBe(RULES);
    expect(undo(history).now).toBe(FIRST);
  });
});

describe('what is wrong', () => {
  const codes = (document: Document) => check(document).faults.map(({ code }) => code);
  const cell = ([column, row]: Place) => fromOffset(column, row);

  it('is said where it is, for a sketch that cannot be drawn', () => {
    const cut = plain().sketch.land.with(6, ' '.repeat(11));
    const cases: readonly (readonly [AnyFault['code'], Document, Place])[] = [
      ['point-at-sea', plain({ land: plain().sketch.land.with(0, ' '.repeat(11)) }), [5, 0]],
      ['road-blocked', plain({ land: cut }), [5, 11]],
      [
        'point-in-river',
        plain({
          rivers: [
            [
              [0, 5],
              [10, 5],
            ],
          ],
          ways: [[[5, 5]]],
        }),
        [5, 5],
      ],
      [
        'river-blocked',
        plain({
          rivers: [
            [
              [0, 1],
              [5, 1],
              [5, 10],
              [6, 10],
            ],
          ],
          land: cut,
        }),
        [5, 10],
      ],
      ['way-twice', plain({ ways: [[[5, 0]], [[5, 0]]] }), [5, 0]],
    ];
    for (const [code, document, place] of cases) {
      const fault = check(document).faults.find((one) => one.code === code);
      if (!fault) throw new Error(`${code}: ${codes(document).join()}`);
      const { at, text } = say(document, fault);
      expect({ code, at }).toEqual({ code, at: cell(place) });
      expect(text.length, code).toBeGreaterThan(20);
    }
  });

  it('is said at its cell for a value of the sketch, and by its wave for one of the waves', () => {
    const twice = plain({
      ways: [
        [
          [5, 0],
          [4, 5],
          [4, 5],
        ],
      ],
    });
    const [fault] = check(twice).faults;
    expect(fault && say(twice, fault)).toMatchObject({ path: 'draft.ways.0.2', at: cell([4, 5]) });
    const [wave] = FIRST.play.waves;
    if (!wave) throw new Error('no wave');
    const many = withPlay(plain(), {
      waves: [wave, { ...wave, groups: wave.groups.map((one) => ({ ...one, count: 201 })) }],
    });
    const said = check(many).faults.map((one) => say(many, one));
    expect(said.map(({ path }) => path)).toContain('play.waves.1.groups.0.count');
    expect(said[0]?.text).toContain('Đợt 2, nhóm 1');
    expect(said[0]?.text).toContain('200');
  });

  it('says of a wave that is too large how many places one takes who calls others', () => {
    const [wave] = FIRST.play.waves;
    const [group] = wave?.groups ?? [];
    if (!wave || !group) throw new Error('no wave');
    const groups = [group, { ...group, enemy: 'mother' as const, count: 10 }];
    const many = withPlay(plain(), { waves: [{ ...wave, groups }] });
    const said = check(many).faults.map((one) => say(many, one));
    expect(said).toMatchObject([{ path: 'play.waves.0.groups' }]);
    expect(said[0]?.text).toMatch(/^Đợt 1: .*không quá 200 con\. Nhóm 2: mỗi con đẻ thêm 20 con, nên chiếm 21 chỗ\.$/);
  });

  it('is seen in the waves too while the sketch has faults, and without noise about the land', () => {
    const both = withPlay(newDocument('x'), { gold: -1 });
    expect(check(both).faults.map((fault) => 'path' in fault && fault.path)).toEqual([
      'draft.land',
      'draft.ways',
      'play.gold',
    ]);
  });

  it('is said of a whole land that breaks a rule of levels', () => {
    const wide = withSketch(plain(), { land: Array.from({ length: 30 }, () => '0'.repeat(30)) });
    expect(codes(wide)).toEqual(['too-large']);
    const bare = plain({ cover: plain().sketch.land.map(() => 'ttttt tttttt'.slice(0, 11)) });
    const [few] = check(bare).faults;
    if (few?.code !== 'few-free') throw new Error(codes(bare).join());
    expect(say(bare, few).text).toContain(`${few.free} ô trống`);
    expect(say(bare, few).at).toEqual(few.at);
  });

  it('is told apart when there are no roads and when there are too many', () => {
    const none = plain({ ways: [] });
    expect(say(none, { code: 'field', path: 'draft.ways' }).text).toContain('Chưa có đường');
    const many = plain({ ways: Array.from({ length: 13 }, (_, i): Place[] => [[i % 11, i > 10 ? 1 : 0]]) });
    expect(check(many).faults).toContainEqual({ code: 'field', path: 'draft.ways' });
    expect(say(many, { code: 'field', path: 'draft.ways' }).text).toContain('Nhiều đường quá: tối đa 12');
  });

  it('is a name that is too long for a file, though the game would take it', () => {
    const named = (length: number) => check({ ...FIRST, id: 'a'.repeat(length) });
    expect(named(LONGEST_ID).faults).toEqual([]);
    expect(named(LONGEST_ID).level?.id).toHaveLength(LONGEST_ID);
    const { level, faults } = named(LONGEST_ID + 1);
    expect([level, faults]).toEqual([undefined, [{ code: 'field', path: 'id' }]]);
    expect(say(FIRST, { code: 'field', path: 'id' }).text).toContain(`${LONGEST_ID} ký tự`);
    // Once, whatever else is wrong with it.
    expect(check({ ...FIRST, id: 'A'.repeat(99) }).faults).toEqual([{ code: 'field', path: 'id' }]);
  });

  it('has a word for every code', () => {
    // The type asks for a word; this asks that it says something, for the codes that no sketch can bring about too.
    const at = { q: 1, r: 1 };
    const all: readonly AnyFault[] = [
      ...(['not-a-level', 'newer-form', 'newer-rules', 'too-large', 'ways-end-apart'] as const).map((code) => ({
        code,
      })),
      ...(
        [
          'mark',
          'gate-twice',
          'way-twice',
          'way-off-road',
          'way-crosses-itself',
          'road-unused',
          'height',
          'slope',
        ] as const
      ).map((code) => ({ code, at })),
      ...(['step-in-road', 'river', 'bridge', 'point-at-sea', 'point-in-river', 'point-missed'] as const).map(
        (code) => ({
          code,
          at,
        }),
      ),
      ...(['road-loops', 'road-too-steep', 'roads-touch'] as const).map((code) => ({ code, at })),
      ...(['river-blocked', 'road-blocked'] as const).map((code) => ({ code, at, from: at })),
      { code: 'few-free', at, free: 3 },
    ];
    const words = all.map((fault) => say(FIRST, fault).text);
    expect(new Set(words).size).toBe(all.length);
    expect(Math.min(...words.map((text) => text.length))).toBeGreaterThan(15);
  });
});

describe('the ranges of the fields', () => {
  /** A level with one number changed. */
  const withValue = (path: string, value: number): Document => {
    const file = structuredClone(unfinishedOf(FIRST, undefined, undefined)) as unknown as Record<string, unknown>;
    const names = path.replaceAll('#', '0').split('.');
    const name = names.pop() as string;
    (names.reduce<unknown>((at, one) => (at as Record<string, unknown>)[one], file) as Record<string, number>)[name] =
      value;
    return opened(file).document;
  };
  it.each(Object.keys(RANGES) as Ranged[])('%s are those of the readers', (path) => {
    const { least, most } = RANGES[path];
    const isWrong = (value: number) => {
      const at = path.replaceAll('#', '0');
      return check(withValue(path, value)).faults.some((fault) => 'path' in fault && fault.path === at);
    };
    expect([least - 1, least, most, most + 1].map(isWrong)).toEqual([true, false, false, true]);
    expect(say(FIRST, { code: 'field', path }).text).not.toContain('“');
  });
});

describe('a finished level', () => {
  const hash = 'a'.repeat(64);
  const wins = { weak: 20, ordinary: 40, good: 50 };

  it('is whole, played by machines and won by its maker, and any change voids that', () => {
    const played = nowTried(undefined, hash, { wins });
    expect(finishedAs(hash, played)).toEqual({ isSound: true, isPlayed: true, isWon: false });
    const won = nowTried(played, hash, { won: true });
    expect(isFinished(finishedAs(hash, won))).toBe(true);
    expect(finishedAs('b'.repeat(64), won)).toEqual({ isSound: true, isPlayed: false, isWon: false });
    expect(isFinished(finishedAs(hash, { ...won, rules: RULES - 1 })), 'and so do other rules').toBe(false);
    expect(finishedAs(undefined, won).isSound).toBe(false);
    expect(nowTried(won, 'b'.repeat(64), { won: true }).wins, 'nothing of another level stays').toBeUndefined();
    expect(triedFor(won, hash)).toBe(won);
  });

  it('is read from its file with care, and says nothing of who or when', () => {
    const whole = { hash, rules: RULES, games: GAMES, wins, won: true };
    expect(readTried(JSON.parse(JSON.stringify(whole)))).toEqual(whole);
    expect(readTried({ hash, rules: RULES, games: GAMES, won: false })).toBeDefined();
    for (const change of [
      { by: 'someone' },
      { hash: 'x' },
      { games: 5 },
      { won: 'yes' },
      { wins: { weak: 1 } },
      { wins: { ...wins, good: 51 } },
    ]) {
      expect(readTried({ ...whole, ...change }), JSON.stringify(change)).toBeUndefined();
    }
  });

  it('knows the balance that so few games can tell', () => {
    expect(missesOf(wins, 80)).toEqual([]);
    expect(missesOf({ weak: 45, ordinary: 34, good: 48 }, 80)).toEqual([
      'ordinary-too-rarely',
      'good-loses',
      'out-of-order',
    ]);
    expect(missesOf({ weak: 10, ordinary: 50, good: 50 }, 80)).toEqual(['ordinary-too-often']);
  });

  it('has the same name by content as the command line gives it', async () => {
    for (const file of FILES) expect(await hashOf(file)).toBe(file.hash);
  });
});

describe('the crew', () => {
  it('gives every game to someone once, drops what is not begun, and leaves nobody waiting', async () => {
    const seeds: number[] = [];
    const outcome = { won: true, wave: 1, livesLost: 0, steps: 1, spent: {}, isBossThrough: false };
    const hand = ({ from, count }: { from: number; count: number }) => {
      seeds.push(...Array.from({ length: count }, (_, i) => from + i));
      return new Promise<(typeof outcome)[]>((done) =>
        setTimeout(
          done,
          1,
          Array.from({ length: count }, () => outcome),
        ),
      );
    };
    const crew = crewOf([hand, hand]);
    expect(await crew.play('x', 1, 'good', 23)).toHaveLength(23);
    expect(seeds.sort((a, b) => a - b)).toEqual(Array.from({ length: 23 }, (_, i) => i));
    const dropped = crew.play('x', 1, 'good', 100);
    crew.drop();
    await expect(dropped).rejects.toBeInstanceOf(Dropped);
    expect(await crew.play('x', 1, 'good', 7), 'and goes on').toHaveLength(7);
    const broken = crewOf([() => Promise.reject(new Error('gone'))]);
    expect(broken.isLost()).toBe(false);
    await expect(broken.play('x', 1, 'good', 20)).rejects.toThrow('gone');
    expect(broken.isLost()).toBe(true);
    await expect(broken.play('x', 1, 'good', 5), 'nor does one wait who asks later').rejects.toThrow('gone');
  });
});
