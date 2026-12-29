import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LEVELS, levelById } from '../content/levels.ts';
import { canonical, type Fault, MAX_CELLS, MAX_WAVE, RULES, readLevel } from '../rules/level.ts';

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

  it('read, and carry the name of what is in them', () => {
    for (const [name, text] of [...files, ...filesIn(new URL('./levels/', import.meta.url))]) {
      const file = JSON.parse(text) as Raw;
      expect(readLevel(file).faults, name).toBeUndefined();
      const hash = createHash('sha256').update(canonical(file)).digest('hex');
      expect(file.hash, `${name}: run node tools/seal.ts`).toBe(hash);
    }
  });
});

describe("a level's name by content", () => {
  it('does not mind the order of the names or a draft, and minds everything else', () => {
    const file = JSON.parse(crossroads) as Raw;
    const turned = Object.fromEntries(Object.entries({ ...file, draft: { any: 1 }, hash: 'x' }).reverse());
    expect(canonical(turned)).toBe(canonical(file));
    expect(canonical(spoiled('id', 'other'))).not.toBe(canonical(file));
    expect(canonical(spoiled('play.gold', 261))).not.toBe(canonical(file));
    expect(canonical(spoiled('play.towers', ['arrow', 'cannon', 'frost'])), 'a list has an order').not.toBe(
      canonical(file),
    );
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
