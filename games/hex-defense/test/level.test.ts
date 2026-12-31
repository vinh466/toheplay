import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FILES } from '../content/files.ts';
import { FIRST_LEVEL } from '../content/first.ts';
import { LEVELS, levelById } from '../content/levels.ts';
import { DIRECTIONS, fromOffset, type Hex, hexKey, toOffset } from '../rules/hex.ts';
import { MAX_CELLS, roadSides } from '../rules/land.ts';
import { canonical, type Fault, MAX_WAVE, RULES, readLevel } from '../rules/level.ts';
import { levelOn } from './lands.ts';
import { sketches } from './sketches.ts';

type Raw = Record<string, unknown>;
const folder = new URL('../content/levels/', import.meta.url);
const filesIn = (folder: URL) =>
  readdirSync(folder).map((name) => [name, readFileSync(new URL(name, folder), 'utf8')] as const);
const files = filesIn(folder);
const crossroads = readFileSync(new URL('./levels/crossroads.json', import.meta.url), 'utf8');

/** The test level with one value changed, by its path. `undefined` takes it out. */
function spoiled(path: string, value: unknown): Raw {
  const file = JSON.parse(crossroads) as Raw;
  const names = path.split('.');
  const last = names.pop() as string;
  const holder = names.reduce((at, name) => at[name] as Raw, file);
  if (value === undefined) delete holder[last];
  else holder[last] = value;
  return file;
}
const nameOf = (file: object) =>
  createHash('sha256')
    .update(canonical(file as Raw))
    .digest('hex');
const faults = (path: string, value: unknown): readonly Fault[] => readLevel(spoiled(path, value)).faults ?? [];
const land = (JSON.parse(crossroads) as { play: { land: string[] } }).play.land;
/** The land with one cell changed. */
const marked = (column: number, row: number, mark: string) =>
  land.map((line, i) => (i === row ? line.slice(0, column) + mark + line.slice(column + 1) : line));

describe("the game's levels", () => {
  it('are all in the list, each once', () => {
    expect(LEVELS.map((level) => `${level.id}.json`).sort()).toEqual(files.map(([name]) => name).sort());
    for (const level of LEVELS) expect(levelById(level.id)).toBe(level);
    expect(levelById('nowhere')).toBeUndefined();
  });

  it('begin with the one that is in the first script, and it is there once', () => {
    expect(FILES[0]?.id, 'content/first.ts holds the first level of order.json').toBe(FIRST_LEVEL.id);
    expect(LEVELS[0]).toBe(FIRST_LEVEL);
  });

  it('read, and carry the name of what is in them', () => {
    for (const [name, text] of [...files, ...filesIn(new URL('./levels/', import.meta.url))]) {
      const file = JSON.parse(text) as Raw;
      expect(readLevel(file).faults, name).toBeUndefined();
      expect(file.hash, `${name}: run node tools/seal.ts`).toBe(nameOf(file));
    }
  });

  it('each have a name and a hint in both languages, and no two the same name', () => {
    for (const { id, text } of LEVELS) expect(text, `${id} has no text`).toBeDefined();
    for (const locale of ['vi', 'en'] as const) {
      const names = LEVELS.map(({ text }) => text?.name[locale]);
      expect(new Set(names).size).toBe(LEVELS.length);
    }
  });

  it('are what saved games know, whatever they are called: the first but for its night, since the dark counts', () => {
    const released = JSON.parse(readFileSync(new URL('./saves/version-2.json', import.meta.url), 'utf8')) as Raw;
    const first = JSON.parse(files.find(([name]) => name === 'first.json')?.[1] ?? '') as { play: { look: Raw } };
    first.play.look.hours = [
      { from: 0, hour: 'day' },
      { from: 5, hour: 'dusk' },
      { from: 8, hour: 'night' },
    ];
    expect(nameOf(first)).toBe(released.hash);
  });
});

describe("a level's name by content", () => {
  it('does not mind the order of the names, a draft or the words, and minds everything else', () => {
    const file = JSON.parse(crossroads) as Raw;
    const turned = Object.fromEntries(
      Object.entries({ ...file, draft: { any: 1 }, text: { any: 1 }, hash: 'x' }).reverse(),
    );
    expect(canonical(turned)).toBe(canonical(file));
    expect(canonical(spoiled('id', 'other'))).not.toBe(canonical(file));
    expect(canonical(spoiled('play.gold', 261))).not.toBe(canonical(file));
    expect(canonical(spoiled('play.towers', ['arrow', 'cannon', 'frost'])), 'a list has an order').not.toBe(
      canonical(file),
    );
  });
});

describe('the words of a level', () => {
  const text = { name: { vi: 'Đảo nhỏ', en: 'Little island' }, hint: { vi: 'Bắt đầu từ đâu?', en: 'Where to start?' } };

  it('come with it, and may be missing', () => {
    expect(readLevel(spoiled('text', text)).level?.text).toEqual(text);
    expect(readLevel(spoiled('text', undefined)).level).toBeDefined();
  });

  it('are whole, short and in both languages', () => {
    for (const [path, value, fault] of [
      ['name', { vi: 'Đảo' }, 'text.name.en'],
      ['name', { vi: '', en: 'x' }, 'text.name.vi'],
      ['name', { vi: ' Đảo', en: 'x' }, 'text.name.vi'],
      ['name', { vi: 'x'.repeat(25), en: 'x' }, 'text.name.vi'],
      ['hint', { vi: 'x', en: 'x'.repeat(61) }, 'text.hint.en'],
      ['hint', { vi: 'một\ndòng', en: 'x' }, 'text.hint.vi'],
      ['hint', { vi: 'x', en: 'x', fr: 'x' }, 'text.hint.fr'],
      ['story', 'x', 'text.story'],
    ] as const) {
      expect(faults('text', { ...text, [path]: value }), JSON.stringify(value)).toEqual([
        { code: 'field', path: fault },
      ]);
    }
    expect(faults('text', 7)).toContainEqual({ code: 'field', path: 'text' });
  });
});

describe('a file with one fault', () => {
  const field = (path: string): Fault => ({ code: 'field', path });

  it('is no level at all, or is one from later', () => {
    for (const raw of [null, undefined, 7, 'x', [], {}, spoiled('format', 'x'), spoiled('version', undefined)]) {
      expect(readLevel(raw).faults).toEqual([{ code: 'not-a-level' }]);
    }
    expect(faults('version', 2)).toEqual([{ code: 'newer-form' }]);
    expect(faults('rules', RULES + 1)).toEqual([{ code: 'newer-rules' }]);
    expect(faults('rules', RULES - 1), 'older rules are fine').toEqual([]);
  });

  it('has a value that is missing, of another kind, out of its range or unknown', () => {
    for (const [path, value] of [
      ['version', 0],
      ['id', 'Has Spaces'],
      ['hash', 'abc'],
      ['extra', 1],
      ['play.extra', 1],
      ['play.gold', -1],
      ['play.gold', 1.5],
      ['play.strength', undefined],
      ['play.strength', 0],
      ['play.strength', 10_001],
      ['play.strength', 99.5],
      ['play.lives', 0],
      ['play.lives', '20'],
      ['play.towers', []],
      ['play.towers', ['arrow', 'arrow']],
      ['play.waves', []],
      ['play.waves.1.health', undefined],
      ['play.waves.1.reward', Number.NaN],
      ['play.waves.1.groups', {}],
      ['play.waves.1.groups.0.count', 0],
      ['play.waves.1.groups.0.gap', 0],
      ['play.waves.1.groups.0.after', -1],
      ['play.waves.1.groups.0.gate', 2],
      ['play.waves.1.groups.0.enemy', 'constructor'],
      ['play.waves.1.groups.0.boss', true],
    ] as const) {
      expect(faults(path, value), `${path} = ${JSON.stringify(value)}`).toEqual([field(path)]);
    }
    const group = { enemy: 'walker', count: MAX_WAVE / 2, gap: 1, after: 0, gate: 0 };
    expect(faults('play.waves.1.groups', [group, group])).toEqual([]);
    expect(faults('play.waves.1.groups', [group, group, group]), 'too many in all').toEqual([
      field('play.waves.1.groups'),
    ]);
    expect(faults('play.towers', ['arrow', 'laser'])).toEqual([field('play.towers.1')]);
    expect(faults('play.gates.0.ways.0', '1127')).toContainEqual(field('play.gates.0.ways.0'));
  });

  it('has a land or a road that is not whole', () => {
    expect(faults('play.land', marked(6, 3, 'x'))).toEqual([{ code: 'mark', at: { q: 5, r: 3 } }]);
    expect(faults('play.land', marked(6, 3, '#')), 'a road nobody walks').toEqual([
      { code: 'road-unused', at: { q: 5, r: 3 } },
    ]);
    expect(faults('play.land', marked(9, 8, '.'))).toEqual([{ code: 'way-off-road', at: { q: 5, r: 8 } }]);
    expect(faults('play.land', marked(9, 8, ' ')), 'a road into the sea').toEqual([
      { code: 'way-off-road', at: { q: 5, r: 8 } },
    ]);
    expect(faults('play.gates.0.ways', ['112110012111'])).toEqual([{ code: 'ways-end-apart' }]);
    expect(faults('play.gates.0.ways', ['1121100121112', '1121100121112'])).toEqual([
      { code: 'way-twice', at: { q: 1, r: 0 } },
    ]);
    expect(faults('play.gates.0.ways', ['141121100121112'])).toContainEqual({
      code: 'way-crosses-itself',
      at: { q: 1, r: 0 },
    });
    const gates = (JSON.parse(crossroads) as { play: { gates: Raw[] } }).play.gates;
    expect(faults('play.gates', [gates[0], gates[1], gates[0]])).toEqual([{ code: 'gate-twice', at: { q: 1, r: 0 } }]);
  });

  it('has heights that do not fit its land or its roads', () => {
    const level = land.map((line) => line.replaceAll(/[^ ]/g, '0'));
    const raised = (column: number, row: number, mark: string) =>
      level.map((line, i) => (i === row ? line.slice(0, column) + mark + line.slice(column + 1) : line));
    const change = (more: Raw) => {
      const file = JSON.parse(crossroads) as { play: Raw };
      Object.assign(file.play, more);
      return readLevel(file).faults ?? [];
    };
    expect(change({ heights: level })).toEqual([]);
    expect(change({ heights: raised(6, 3, '4') }), 'grass may lie as it likes').toEqual([]);
    for (const [mark, why] of [
      ['x', 'no height'],
      [' ', 'land without one'],
    ] as const) {
      expect(change({ heights: raised(6, 3, mark) }), why).toEqual([{ code: 'height', at: { q: 5, r: 3 } }]);
    }
    expect(change({ heights: raised(4, 0, '0') }), 'a height at sea').toEqual([{ code: 'height', at: { q: 4, r: 0 } }]);
    // The road from the first gate: its first cell, and the straight one after its second.
    expect(change({ heights: raised(1, 0, '1') })).toEqual([{ code: 'step-in-road', at: { q: 1, r: 1 } }]);
    const gate = { heights: raised(1, 0, '1') };
    expect(change({ ...gate, slopes: [{ at: [1, 1], to: 4, rise: 1 }] }), 'a slope joins them').toEqual([]);
    expect(change({ ...gate, slopes: [{ at: [1, 1], to: 1, rise: 1 }] }), 'one that climbs the wrong way').toEqual([
      { code: 'step-in-road', at: fromOffset(1, 1) },
    ]);
    expect(change({ slopes: [{ at: [1, 1], to: 0, rise: 1 }] }), 'one across the road').toEqual([
      { code: 'slope', at: fromOffset(1, 1) },
    ]);
    for (const [slope, why] of [
      [{ at: [6, 3], to: 0, rise: 1 }, 'beside the road'],
      [{ at: [4, 0], to: 0, rise: 1 }, 'at sea'],
    ] as const) {
      const [column, row] = slope.at;
      expect(change({ slopes: [slope] }), why).toEqual([{ code: 'slope', at: fromOffset(column, row) }]);
    }
    expect(change({ slopes: [{ at: [1, 1], to: 0, rise: 3 }] })).toContainEqual(field('play.slopes.0.rise'));
  });

  it('has a river that is not whole, or a bridge that bends', () => {
    const river = (mark: string, rivers?: unknown) => {
      const file = JSON.parse(crossroads) as { play: Raw };
      Object.assign(file.play, { land: marked(6, 3, mark), ...(rivers ? { rivers } : {}) });
      return readLevel(file).faults ?? [];
    };
    const at = { q: 5, r: 3 };
    expect(river('~'), 'water that comes from nowhere').toEqual([{ code: 'river', at }]);
    expect(river('.', [{ at: [6, 3], way: '0' }]), 'a river over grass').toContainEqual({ code: 'river', at });
    expect(faults('play.land', marked(2, 2, '=')), 'a bridge in a bend').toEqual([
      { code: 'bridge', at: fromOffset(2, 2) },
    ]);
  });

  it('has a river that a bridge cannot cross, or that runs through the sea', () => {
    const song = sketches().find(({ name }) => name === 'song-cau.json')?.map;
    if (!song?.rivers) throw new Error('no river');
    const { map } = levelOn(song);
    const crossing = map.cells.find((it) => it.river && it.ground === 'road');
    if (!crossing) throw new Error('no crossing');
    const place = toOffset(crossing);
    const at = { q: crossing.q, r: crossing.r };
    const road = roadSides(map.roads).get(hexKey(crossing)) ?? 0;
    const along = DIRECTIONS.findIndex((_, direction) => (road >> direction) & 1);
    const across = DIRECTIONS.findIndex((_, direction) => (crossing.river >> direction) & 1);
    const opposite = (direction: number) => (direction + 3) % 6;
    /** The same land with one more river, or with another mark on the crossing. */
    const faultsOf = (rivers: unknown, mark?: string) => {
      const rows = song.land.map((line, i) =>
        mark && i === place[1] ? `${line.slice(0, place[0])}${mark}${line.slice(place[0] + 1)}` : line,
      );
      const file = JSON.parse(crossroads) as { play: Raw };
      Object.assign(file.play, { ...song, land: rows, rivers });
      return readLevel(file).faults ?? [];
    };
    expect(faultsOf(song.rivers)).toEqual([]);
    /** Through the crossing only: in by one side, out by another. */
    const through = (into: number, out: number) => {
      const step = DIRECTIONS[opposite(into)] as Hex;
      return [{ at: toOffset({ q: at.q + step.q, r: at.r + step.r }), way: `${into}${out}` }];
    };
    const bridge = { code: 'bridge', at };
    expect(faultsOf(through(across, across)), 'square on').not.toContainEqual(bridge);
    expect(faultsOf(through(along, along)), 'a river along the road').toContainEqual(bridge);
    expect(faultsOf(through(across, (across + 1) % 6)), 'a river that bends under it').toContainEqual(bridge);
    expect(faultsOf(song.rivers, '='), 'a bridge over the sea on a river').toContainEqual(bridge);
    expect(faultsOf(song.rivers, ' '), 'sea in the middle of its way').toContainEqual({ code: 'river', at });
  });

  it('has water, or a bridge, above the sea', () => {
    const song = sketches().find(({ name }) => name === 'song-cau.json')?.map;
    if (!song?.heights) throw new Error('no river');
    const { map } = levelOn(song);
    for (const cell of [
      map.cells.find(({ ground }) => ground === 'river'),
      map.cells.find((it) => it.river && it.ground === 'road'),
    ]) {
      if (!cell) throw new Error('no such cell');
      const { q, r } = cell;
      const [column, row] = toOffset(cell);
      const heights = song.heights.map((line, i) =>
        i === row ? `${line.slice(0, column)}1${line.slice(column + 1)}` : line,
      );
      const file = JSON.parse(crossroads) as { play: Raw };
      Object.assign(file.play, { ...song, slopes: undefined, heights });
      expect(readLevel(file).faults).toContainEqual({ code: 'height', at: { q, r } });
    }
  });

  it('has a look the game does not know', () => {
    expect(faults('play.look', undefined)).toContainEqual(field('play.look'));
    expect(faults('play.look.season', 'spring')).toEqual([field('play.look.season')]);
    expect(faults('play.look.hours.0.from', 1), 'the first holds from the start').toEqual([
      field('play.look.hours.0.from'),
    ]);
    const twice = [0, 5, 5].map((from) => ({ from, hour: 'dusk' }));
    expect(faults('play.look.hours', twice), 'not after the one before').toEqual([field('play.look.hours.2.from')]);
  });

  it('has too little room for towers, or too much land', () => {
    const bare = land.map((line) => line.replaceAll('.', 'o'));
    expect(faults('play.land', bare).map((fault) => fault.code)).toEqual(['few-free', 'few-free', 'few-free']);
    const wide = [...land, ...Array.from({ length: 8 }, () => '.'.repeat(100))];
    expect(wide.join('').replaceAll(' ', '').length).toBeGreaterThan(MAX_CELLS);
    expect(faults('play.land', wide)).toEqual([{ code: 'too-large' }]);
  });
});

it('no file makes the reader throw, however broken', () => {
  // Every value of the file, in turn, becomes each of these.
  const junk = [null, 0, -1, 1e99, '', 'x', [], {}, [[]], [null], true, { at: [] }, '9'.repeat(1000)];
  const paths: string[] = [];
  const walk = (value: unknown, path: string) => {
    if (path) paths.push(path);
    if (typeof value !== 'object' || value === null) return;
    for (const [name, inner] of Object.entries(value)) walk(inner, path ? `${path}.${name}` : name);
  };
  walk(JSON.parse(crossroads), '');
  expect(paths.length).toBeGreaterThan(100);
  let refused = 0;
  for (const path of paths) {
    for (const value of junk) if (readLevel(spoiled(path, value)).faults) refused += 1;
  }
  expect(refused).toBeGreaterThan(paths.length * (junk.length - 3));
});
