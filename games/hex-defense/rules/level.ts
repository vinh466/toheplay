// A level: a map with its waves, gold, lives and towers. It is one file (content/levels/*.json), data and never code;
// this reads it, and says what is wrong and where instead of throwing. The words for a fault are not here: they belong
// to whoever shows them. The form is explained in docs/architecture/packs-and-studio.md §2.
import { ENEMIES, type EnemyKind, TOWERS, type TowerKind } from '../content/units.ts';
import { calledBy } from './deeds.ts';
import { type Grades, readGrades } from './grade.ts';
import { type LandFault, readMap } from './land.ts';
import type { GameMap, Gate } from './map.ts';
import { type MapOptions, readOptions } from './options.ts';
import { isRecord, type Reader, reader } from './read.ts';

/** Raised whenever a rule or a number changes a game: test/known.json holds the games it stands for. */
export const RULES = 6;
export const FORMAT = 'thu-thanh/level';
/** The version of the file's form. */
export const FORM = 1;

/** The most enemies in one wave, with those they call: as many of one kind as the picture draws, and a save with all of them fits. */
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
  /** Health of everyone in it, in percent; the level's `strength` comes on top. */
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
  /** Health of every enemy of the level, in percent. A machine finds it (bots/strength.ts); nobody guesses it. */
  readonly strength: number;
  readonly gold: number;
  readonly lives: number;
  /** What may be built here. */
  readonly towers: readonly TowerKind[];
  readonly look: Look;
  /** Last forms and aims, and who chooses; without it there are none. */
  readonly options?: MapOptions;
  /** How strong "Dễ" and "Khó" are here, where not as everywhere (content/grades.ts). The lab finds these too. */
  readonly grades?: Grades;
  /** What people call it. A level that is only tried has none yet. */
  readonly text?: LevelText;
}

/** One saying in both languages of the game. */
export interface Said {
  readonly vi: string;
  readonly en: string;
}
export interface LevelText {
  readonly name: Said;
  /** The question the land asks, in a few words. */
  readonly hint: Said;
}

export const HOURS = ['day', 'dusk', 'night'] as const;
export type Hour = (typeof HOURS)[number];
/** In the order of the year. Autumn has four, so that a chapter of it is not one brown (client/scene/paints.ts). */
export const SEASONS = ['green', 'early-autumn', 'harvest', 'autumn', 'late-autumn', 'snow'] as const;
export type Season = (typeof SEASONS)[number];

/** How the land is dressed, which is for the picture only, and how it is lit, which counts by night (light.ts). */
export interface Look {
  readonly season: Season;
  /** From which wave on it is which hour; the first from 0. */
  readonly hours: readonly { readonly from: number; readonly hour: Hour }[];
}

/** What is wrong with a file. */
export type Fault = LandFault | { readonly code: 'not-a-level' | 'newer-form' | 'newer-rules' };

export type Read =
  | { readonly level: Level; readonly faults?: undefined }
  | { readonly level?: undefined; readonly faults: readonly Fault[] };

/** Nothing larger is even looked at, so a broken file cannot keep a phone busy. */
const MOST = { waves: 100, groups: 60, hours: 6 } as const;
/** A name stands on a small plate, a hint on one line under it. Neither begins or ends with a space. */
const NAME = /^\S(.{0,22}\S)?$/u;
const HINT = /^\S(.{0,58}\S)?$/u;

/** Reads a level's file. It never throws, whatever it is given. */
export function readLevel(raw: unknown): Read {
  if (!isRecord(raw) || raw.format !== FORMAT || !Number.isSafeInteger(raw.version)) {
    return { faults: [{ code: 'not-a-level' }] };
  }
  // What a later form means is not guessed at.
  if ((raw.version as number) > FORM) return { faults: [{ code: 'newer-form' }] };
  const faults: LandFault[] = [];
  const read = reader((path) => faults.push({ code: 'field', path }));
  const top = read.record(raw, '', ['format', 'version', 'rules', 'id', 'hash', 'play'], ['draft', 'text', 'grades']);
  read.whole(top.version, 'version', 1, FORM);
  // Nor are rules this game does not have yet.
  if (read.whole(top.rules, 'rules', 1, 1_000_000) > RULES) {
    return { faults: [{ code: 'newer-rules' }] };
  }
  const id = read.text(top.id, 'id', /^[a-z0-9]+(-[a-z0-9]+)*$/);
  const hash = read.text(top.hash, 'hash', /^[0-9a-f]{64}$/);
  const names = ['land', 'gates', 'waves', 'strength', 'gold', 'lives', 'towers', 'look'];
  const play = read.record(top.play, 'play', names, ['heights', 'slopes', 'rivers', 'options']);
  const map = readMap(read, faults, play);
  const waves = read.list(play.waves, 'play.waves', MOST.waves).map((wave, i) => readWave(read, wave, i, map.gates));
  const strength = read.whole(play.strength, 'play.strength', 1, 10_000);
  const gold = read.whole(play.gold, 'play.gold', 0, 100_000);
  const lives = read.whole(play.lives, 'play.lives', 1, 1000);
  const kinds = Object.keys(TOWERS) as TowerKind[];
  const towers = read
    .list(play.towers, 'play.towers', kinds.length)
    .map((kind, i) => read.oneOf(kind, `play.towers.${i}`, kinds));
  if (new Set(towers).size !== towers.length && faults.length === 0) read.wrong('play.towers');
  const look = readLook(read, play.look);
  const options = play.options === undefined ? {} : { options: readOptions(read, play.options) };
  const text = top.text === undefined ? {} : { text: readText(read, top.text) };
  const grades = top.grades === undefined ? {} : { grades: readGrades(read, top.grades) };
  if (faults.length > 0) return { faults };
  return { level: { id, hash, map, waves, strength, gold, lives, towers, look, ...options, ...grades, ...text } };
}

function readText(read: Reader, value: unknown): LevelText {
  const text = read.record(value, 'text', ['name', 'hint']);
  const said = (what: 'name' | 'hint', form: RegExp): Said => {
    const path = `text.${what}`;
    const { vi, en } = read.record(text[what], path, ['vi', 'en']);
    return { vi: read.text(vi, `${path}.vi`, form), en: read.text(en, `${path}.en`, form) };
  };
  return { name: said('name', NAME), hint: said('hint', HINT) };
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
  const all = groups.reduce((sum, { enemy, count }) => sum + count * (1 + (calledBy(enemy)?.count ?? 0)), 0);
  if (all > MAX_WAVE) read.wrong(`${path}.groups`);
  return {
    groups,
    health: read.whole(wave.health, `${path}.health`, 1, 1_000_000),
    reward: read.whole(wave.reward, `${path}.reward`, 0, 10_000),
  };
}

function readLook(read: Reader, value: unknown): Look {
  const look = read.record(value, 'play.look', ['season', 'hours']);
  let last = -1;
  const hours = read.list(look.hours, 'play.look.hours', MOST.hours).map((entry, i) => {
    const path = `play.look.hours.${i}`;
    const { from, hour } = read.record(entry, path, ['from', 'hour']);
    // The first holds from the start, each later one from a later wave.
    last = read.whole(from, `${path}.from`, last + 1, i === 0 ? 0 : MOST.waves);
    return { from: last, hour: read.oneOf(hour, `${path}.hour`, HOURS) };
  });
  return { season: read.oneOf(look.season, 'play.look.season', SEASONS), hours };
}

/**
 * What a level's hash is taken of: the whole file but the hash itself, the draft, the words and the numbers of "Dễ" and
 * "Khó", names in order, no spaces. Another name for a land changes no game on it, and a game has its number with it.
 */
export function canonical(file: Readonly<Record<string, unknown>>): string {
  const { hash: _hash, draft: _draft, text: _text, grades: _grades, ...rest } = file;
  return JSON.stringify(rest, (_name, value: unknown) =>
    isRecord(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1))) : value,
  );
}
