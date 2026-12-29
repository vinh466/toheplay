// A level: a map with its waves, gold, lives and towers. It is one file (content/levels/*.json), data and never code;
// this reads it, and says what is wrong and where instead of throwing. The words for a fault are not here: they belong
// to whoever shows them. The form is explained in docs/architecture/packs-and-studio.md §2.
import { ENEMIES, type EnemyKind, TOWERS, type TowerKind } from '../content/units.ts';
import { DIRECTIONS, fromOffset, type Hex, hexKey, UNIT } from './hex.ts';
import type { Cell, GameMap, Gate, Ground, Road } from './map.ts';

/** Raised whenever a rule or a number changes a game: test/known.json holds the games it stands for. */
export const RULES = 2;
export const FORMAT = 'thu-thanh/level';
/** The version of the file's form. */
export const FORM = 1;

/** The most cells a level for one player may have, and the fewest free ones beside each road. */
export const MAX_CELLS = 700;
export const MIN_FREE = 12;
/** The most enemies in one wave: as many of one kind as the picture draws, and a save with all of them fits. */
export const MAX_WAVE = 200;

/** A group of a wave: `count` enemies, one each `gap` steps, the first after `after` steps. */
export interface Group {
  readonly enemy: EnemyKind;
  readonly count: number;
  readonly gap: number;
  readonly after: number;
  /** The gate it comes from, as a place in the map's `gates`. */
  readonly gate: number;
}

export interface Wave {
  readonly groups: readonly Group[];
  /** Health of everyone in it, in percent. */
  readonly health: number;
  /** Gold for clearing it. */
  readonly reward: number;
}

export interface Level {
  readonly id: string;
  /** Its name by content: another file has another one. */
  readonly hash: string;
  readonly map: GameMap;
  readonly waves: readonly Wave[];
  readonly gold: number;
  readonly lives: number;
  /** What may be built here. */
  readonly towers: readonly TowerKind[];
}

/**
 * What is wrong with a file. `field`: a value that is missing, of the wrong kind or out of its range, or a name the form
 * does not know; `path` says which. The rest is about the land: `at` is the cell.
 */
export type Fault =
  | { readonly code: 'not-a-level' | 'newer-form' | 'newer-rules' | 'too-large' | 'ways-end-apart' }
  | { readonly code: 'field'; readonly path: string }
  | {
      readonly code: 'mark' | 'gate-twice' | 'way-twice' | 'way-off-road' | 'way-crosses-itself' | 'road-unused';
      readonly at: Hex;
    }
  | { readonly code: 'few-free'; readonly at: Hex; readonly free: number };

export type Read =
  | { readonly level: Level; readonly faults?: undefined }
  | { readonly level?: undefined; readonly faults: readonly Fault[] };

const GROUND: ReadonlyMap<string, Ground> = new Map([
  ['.', 'grass'],
  ['#', 'road'],
  ['t', 'tree'],
  ['o', 'rock'],
]);
/** Nothing larger is even looked at, so a broken file cannot keep a phone busy. */
const MOST = { rows: 200, columns: 200, gates: 12, ways: 4, waves: 100, groups: 60 } as const;

type Raw = Record<string, unknown>;
const isRecord = (value: unknown): value is Raw => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Takes values out of the file one by one and writes down what is wrong with them. */
function reader(faults: Fault[]) {
  const wrong = (path: string) => void faults.push({ code: 'field', path });
  return {
    wrong,
    /** The record at a path, with these names and no others. */
    record(value: unknown, path: string, names: readonly string[], also: readonly string[] = []): Raw {
      if (!isRecord(value)) {
        wrong(path);
        return {};
      }
      const dot = path ? `${path}.` : '';
      for (const name of Object.keys(value)) {
        if (!names.includes(name) && !also.includes(name)) wrong(`${dot}${name}`);
      }
      return value;
    },
    whole(value: unknown, path: string, least: number, most: number): number {
      if (Number.isSafeInteger(value) && (value as number) >= least && (value as number) <= most)
        return value as number;
      wrong(path);
      return least;
    },
    list(value: unknown, path: string, most: number): readonly unknown[] {
      if (Array.isArray(value) && value.length > 0 && value.length <= most) return value;
      wrong(path);
      return [];
    },
    text(value: unknown, path: string, form: RegExp): string {
      if (typeof value === 'string' && form.test(value)) return value;
      wrong(path);
      return '';
    },
    oneOf<T extends string>(value: unknown, path: string, names: readonly T[]): T {
      const found = names.find((name) => name === value);
      if (found === undefined) wrong(path);
      return found ?? (names[0] as T);
    },
  };
}
type Reader = ReturnType<typeof reader>;

/** Reads a level's file. It never throws, whatever it is given. */
export function readLevel(raw: unknown): Read {
  if (!isRecord(raw) || raw.format !== FORMAT || !Number.isSafeInteger(raw.version)) {
    return { faults: [{ code: 'not-a-level' }] };
  }
  // What a later form means is not guessed at.
  if ((raw.version as number) > FORM) return { faults: [{ code: 'newer-form' }] };
  const faults: Fault[] = [];
  const read = reader(faults);
  const top = read.record(raw, '', ['format', 'version', 'rules', 'id', 'hash', 'play'], ['draft']);
  read.whole(top.version, 'version', 1, FORM);
  // Nor are rules this game does not have yet.
  if (read.whole(top.rules, 'rules', 1, 1_000_000) > RULES) {
    return { faults: [{ code: 'newer-rules' }] };
  }
  const id = read.text(top.id, 'id', /^[a-z0-9]+(-[a-z0-9]+)*$/);
  const hash = read.text(top.hash, 'hash', /^[0-9a-f]{64}$/);
  const play = read.record(top.play, 'play', ['land', 'gates', 'waves', 'gold', 'lives', 'towers']);
  const cells = readLand(read, faults, play.land);
  const map = readRoads(read, faults, play.gates, cells);
  const waves = read.list(play.waves, 'play.waves', MOST.waves).map((wave, i) => readWave(read, wave, i, map.gates));
  const gold = read.whole(play.gold, 'play.gold', 0, 100_000);
  const lives = read.whole(play.lives, 'play.lives', 1, 1000);
  const kinds = Object.keys(TOWERS) as TowerKind[];
  const towers = read
    .list(play.towers, 'play.towers', kinds.length)
    .map((kind, i) => read.oneOf(kind, `play.towers.${i}`, kinds));
  if (new Set(towers).size !== towers.length && faults.length === 0) read.wrong('play.towers');
  return faults.length > 0 ? { faults } : { level: { id, hash, map, waves, gold, lives, towers } };
}

function readLand(read: Reader, faults: Fault[], value: unknown): Cell[] {
  const cells: Cell[] = [];
  read.list(value, 'play.land', MOST.rows).forEach((line, row) => {
    if (typeof line !== 'string' || line.length > MOST.columns) {
      read.wrong(`play.land.${row}`);
      return;
    }
    [...line].forEach((mark, column) => {
      // A space is sea.
      if (mark === ' ') return;
      const hex = fromOffset(column, row);
      const ground = GROUND.get(mark);
      if (ground) cells.push({ ...hex, ground });
      else faults.push({ code: 'mark', at: hex });
    });
  });
  if (cells.length > MAX_CELLS) faults.push({ code: 'too-large' });
  return cells;
}

function readRoads(read: Reader, faults: Fault[], value: unknown, cells: readonly Cell[]): GameMap {
  const byKey = new Map(cells.map((cell) => [hexKey(cell), cell]));
  const gates: Gate[] = [];
  const roads: Road[] = [];
  read.list(value, 'play.gates', MOST.gates).forEach((entry, i) => {
    const path = `play.gates.${i}`;
    const gate = read.record(entry, path, ['at', 'ways']);
    const at = Array.isArray(gate.at) && gate.at.length === 2 ? gate.at : [undefined, undefined];
    const start = fromOffset(
      read.whole(at[0], `${path}.at`, 0, MOST.columns),
      read.whole(at[1], `${path}.at`, 0, MOST.rows),
    );
    if (gates.some((other) => hexKey(other) === hexKey(start))) faults.push({ code: 'gate-twice', at: start });
    const seen = new Set<string>();
    const mine: number[] = [];
    read.list(gate.ways, `${path}.ways`, MOST.ways).forEach((way, k) => {
      const steps = read.text(way, `${path}.ways.${k}`, /^[0-5]{1,500}$/);
      if (steps === '') return;
      if (seen.has(steps)) faults.push({ code: 'way-twice', at: start });
      seen.add(steps);
      mine.push(roads.length);
      roads.push(readWay(faults, byKey, start, steps));
    });
    gates.push({ ...start, roads: mine });
  });
  const keep = roads[0]?.cells.at(-1) ?? { q: 0, r: 0 };
  if (roads.some((road) => hexKey(road.cells.at(-1) as Hex) !== hexKey(keep))) faults.push({ code: 'ways-end-apart' });
  const walked = new Set(roads.flatMap((road) => road.cells.map(hexKey)));
  for (const cell of cells) {
    const { q, r } = cell;
    if (cell.ground === 'road' && !walked.has(hexKey(cell))) faults.push({ code: 'road-unused', at: { q, r } });
  }
  // Only a land that is otherwise whole is worth counting on.
  if (faults.length === 0) {
    for (const road of roads) {
      const free = freeBeside(byKey, road);
      if (free < MIN_FREE) faults.push({ code: 'few-free', at: road.cells[road.cells.length >> 1] as Hex, free });
    }
  }
  return { cells, byKey, gates, roads, keep };
}

/** Follows a way's digits from its gate; each is a direction, so the road has no gap. */
function readWay(faults: Fault[], byKey: ReadonlyMap<string, Cell>, start: Hex, steps: string): Road {
  const cells: Hex[] = [start];
  for (const digit of steps) {
    const { q, r } = DIRECTIONS[Number(digit)] as Hex;
    const here = cells.at(-1) as Hex;
    cells.push({ q: here.q + q, r: here.r + r });
  }
  const off = cells.find((cell) => byKey.get(hexKey(cell))?.ground !== 'road');
  if (off) faults.push({ code: 'way-off-road', at: off });
  const seen = new Set<string>();
  const again = cells.find((cell) => seen.size === seen.add(hexKey(cell)).size);
  if (again) faults.push({ code: 'way-crosses-itself', at: again });
  return { cells, length: (cells.length - 1) * UNIT };
}

/** How many free cells touch a road. */
function freeBeside(byKey: ReadonlyMap<string, Cell>, road: Road): number {
  const free = new Set<string>();
  for (const cell of road.cells) {
    for (const { q, r } of DIRECTIONS) {
      const key = hexKey({ q: cell.q + q, r: cell.r + r });
      if (byKey.get(key)?.ground === 'grass') free.add(key);
    }
  }
  return free.size;
}

function readWave(read: Reader, value: unknown, index: number, gates: readonly Gate[]): Wave {
  const path = `play.waves.${index}`;
  const wave = read.record(value, path, ['groups', 'health', 'reward']);
  const kinds = Object.keys(ENEMIES) as EnemyKind[];
  const groups = read.list(wave.groups, `${path}.groups`, MOST.groups).map((entry, i): Group => {
    const at = `${path}.groups.${i}`;
    const group = read.record(entry, at, ['enemy', 'count', 'gap', 'after', 'gate']);
    return {
      enemy: read.oneOf(group.enemy, `${at}.enemy`, kinds),
      count: read.whole(group.count, `${at}.count`, 1, MAX_WAVE),
      gap: read.whole(group.gap, `${at}.gap`, 1, 2000),
      after: read.whole(group.after, `${at}.after`, 0, 20_000),
      gate: read.whole(group.gate, `${at}.gate`, 0, Math.max(0, gates.length - 1)),
    };
  });
  if (groups.reduce((sum, { count }) => sum + count, 0) > MAX_WAVE) read.wrong(`${path}.groups`);
  return {
    groups,
    health: read.whole(wave.health, `${path}.health`, 1, 1_000_000),
    reward: read.whole(wave.reward, `${path}.reward`, 0, 10_000),
  };
}

/** What a level's hash is taken of: the whole file but the hash itself and the draft, names in order, no spaces. */
export function canonical(file: Readonly<Record<string, unknown>>): string {
  const { hash: _hash, draft: _draft, ...rest } = file;
  return JSON.stringify(rest, (_name, value: unknown) =>
    isRecord(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1))) : value,
  );
}
