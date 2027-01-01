// The game's one save: the whole state of the game under way, so it continues at the very step it was left, the lamps of
// every level, and the player's speed and settings. It names the version of the rules and the level's content the game
// was played with: a game from others is dropped, and so is one that does not read. Nothing is repaired; the player
// starts a new game and is told so.
//
// A phone with an older game takes nothing away from one with a newer. For that, this holds in every version:
// - Speed, settings and lamps are the player's own and always mean the same. They are read from any version, and what
//   this game does not know in them is written back as it was.
// - A newer version may add fields beside those of `Save`, and they too come back as they were: whole numbers, words,
//   yes and no, and lists and records of these. What belongs to the game under way goes into the game, not beside it.
// - A game that was dropped stays in the save, with what says which game it is, until something is done in a new one.
// - A game that an older one would play by other rules than it began with has a version the older one does not know. It is
//   dropped there and stays in the save, and only such a game has the new version.
// - All of it is at most `MOST_SAVED` letters. Of a longer save, only what is known here is kept.
import type { JsonValue } from '@toheplay/game-sdk';
import { AIMS, type Aim, CALM, type FormId, formOf, type LastForm, statsOf } from '../content/forms.ts';
import { ENEMIES, type EnemyKind, isShooterKind, type Shooter, TOWERS, type TowerKind } from '../content/units.ts';
import { timesOf } from '../rules/deeds.ts';
import type { State, Venom } from '../rules/game.ts';
import { isGrade } from '../rules/grade.ts';
import { type Hex, hexKey } from '../rules/hex.ts';
import { type Level, RULES } from '../rules/level.ts';
import { formsFor, OPTION_IDS, type Options, optionsFor } from '../rules/options.ts';
import { isUnderWay, type Lamps, lampsOf, withLamps } from './campaign.ts';
import { type KeptSettings, readSettings } from './settings/store.ts';

export const SPEEDS = [1, 2, 3] as const;
export type Speed = (typeof SPEEDS)[number];

/** A game that cannot go on here, with what says which one it is. */
export interface Stranded extends Raw {
  readonly game: Raw;
}

export interface Save {
  readonly speed: Speed;
  /** A speed that only a newer game has. It is played at the usual one, and stays in the save until one is chosen. */
  readonly otherSpeed?: number | undefined;
  readonly settings: KeptSettings;
  /** The strength that was chosen last (content/grades.ts), as it lay in the save: a newer game may have others. */
  readonly grade?: string | undefined;
  readonly lamps: Lamps;
  readonly game: State | null;
  /** What a newer game added, by its name in the save. */
  readonly beside?: Raw | undefined;
  /** The game that cannot go on here, as it lay in the save. While there is one, it is what is kept. */
  readonly stranded?: Stranded | undefined;
}

export interface Kept extends Save {
  /** There was a game under way, and it cannot go on. */
  readonly dropped: boolean;
}

type Raw = Record<string, unknown>;
const isRecord = (value: unknown): value is Raw => typeof value === 'object' && value !== null && !Array.isArray(value);
const isName = (value: unknown): value is string => typeof value === 'string' && /^[a-z-]{1,20}$/.test(value);
const whole = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const isHex = (value: unknown): boolean =>
  isRecord(value) && Number.isSafeInteger(value.q) && Number.isSafeInteger(value.r);
const every = (value: unknown, check: (item: Raw) => boolean): boolean =>
  Array.isArray(value) && value.every((item) => isRecord(item) && check(item));
const isLevel = (kind: unknown, level: unknown): boolean =>
  typeof kind === 'string' && Object.hasOwn(TOWERS, kind) && whole(level) && level < TOWERS[kind as TowerKind].length;

/** Whether these are options a game of this level can have: what the level locks is as the level says. */
function areOptions(value: unknown, options: Options | undefined): boolean {
  if (!options) return value === undefined;
  const isWhole = isRecord(value) && Object.keys(value).length === OPTION_IDS.length;
  return isWhole && OPTION_IDS.every((id) => value[id] === options[id]);
}

/** Whether an enemy is stopped, and its ice brittle, as one of these forms does it; most are neither. */
function isHeld({ kind, slow, still, brittle }: Raw, forms: readonly LastForm[]): boolean {
  const { hold } = ENEMIES[kind as EnemyKind];
  const most = Math.max(...forms.map(({ stops = 0 }) => Math.floor((stops * hold) / 100)));
  return (
    (still === undefined || (whole(still) && still > 0 && most > 0 && still <= most + CALM)) &&
    (brittle === undefined || ((slow as number) > 0 && forms.some((form) => form.brittle === brittle)))
  );
}

/** Whether this is in an enemy, left there by a tower that this level has. */
const isVenom = (value: unknown, step: number, isOpen: (kind: TowerKind) => boolean): boolean => {
  if (!isRecord(value) || !isLevel(value.kind, value.level) || !isOpen(value.kind as TowerKind)) return false;
  // No last form poisons.
  if (value.form !== undefined) return false;
  const { poison } = statsOf(value as unknown as Venom) as Partial<Shooter>;
  const left = (value.until as number) - step;
  const isWhole = [value.fired, value.until, left].every(whole);
  return value.player === 0 && isHex(value.from) && isWhole && left < (poison?.lasts ?? 0);
};

/** Whether these burn, left by shots of these forms. An empty list is none of the game's. */
const areFires = (value: unknown, step: number, forms: readonly LastForm[]): boolean =>
  every(value, ({ kind, form, player, from, at, fired, until }) => {
    const its = forms.find((one) => one.of === kind && one === formOf(form as FormId));
    const left = (until as number) - step;
    const isWhole = [fired, until, left].every(whole);
    return player === 0 && isHex(from) && isHex(at) && isWhole && left < (its?.fire?.lasts ?? 0);
  }) && (value as unknown[]).length > 0;

/** Whether a value is a game of this level that the rules can go on with. */
export function isState(value: unknown, level: Level): value is State {
  if (!isRecord(value)) return false;
  const options = optionsFor(level.options, isRecord(value.options) ? value.options : {});
  /** A tower or a shot of a form this game allows, or of none. */
  const isFormed = ({ kind, level: at, form }: Raw): boolean =>
    form === undefined ||
    (at === TOWERS[kind as TowerKind].length - 1 && formsFor(kind as TowerKind, options).includes(form as FormId));
  const forms = level.towers.flatMap((kind) => formsFor(kind, options)).map(formOf);
  const taken = (Array.isArray(value.towers) ? value.towers : []).flatMap((tower) => tower?.form ?? []);
  // A wave can still be started, or is under way.
  const waves = value.phase === 'ready' ? level.waves.length - 1 : level.waves.length;
  return (
    value.level === level.id &&
    ['ready', 'wave', 'won', 'lost'].includes(value.phase as string) &&
    [value.step, value.lives, value.wave, value.waveStep, value.nextId].every(whole) &&
    (value.wave as number) <= waves &&
    (value.waveStep as number) <= (value.step as number) &&
    Array.isArray(value.gold) &&
    value.gold.length === 1 &&
    value.gold.every(whole) &&
    areOptions(value.options, options) &&
    (value.grade === undefined || isGrade(value.grade)) &&
    (options?.each !== 'once' || new Set(taken).size === taken.length) &&
    every(
      value.towers,
      (tower) =>
        isHex(tower) &&
        level.map.byKey.get(hexKey(tower as unknown as Hex))?.ground === 'grass' &&
        isLevel(tower.kind, tower.level) &&
        level.towers.includes(tower.kind as TowerKind) &&
        isFormed(tower) &&
        (tower.aim === undefined ||
          (options?.aims === true && isShooterKind(tower.kind as TowerKind) && AIMS.includes(tower.aim as Aim))) &&
        tower.player === 0 &&
        whole(tower.spent) &&
        whole(tower.cooldown),
    ) &&
    every(
      value.foes,
      (foe) =>
        typeof foe.kind === 'string' &&
        Object.hasOwn(ENEMIES, foe.kind) &&
        level.map.roads[foe.road as number] !== undefined &&
        [foe.id, foe.road, foe.maxHealth, foe.health, foe.distance, foe.moved, foe.slow, foe.done ?? 0].every(whole) &&
        ((foe.done as number | undefined) ?? 0) <= timesOf(foe.kind as EnemyKind) &&
        isHeld(foe, forms) &&
        (foe.poison === undefined ||
          // What no frost holds no dart catches.
          (ENEMIES[foe.kind as EnemyKind].hold > 0 &&
            isVenom(foe.poison, value.step as number, (kind) => level.towers.includes(kind)))) &&
        (foe.health as number) > 0,
    ) &&
    every(
      value.shots,
      (shot) =>
        isLevel(shot.kind, shot.level) &&
        isShooterKind(shot.kind as TowerKind) &&
        isFormed(shot) &&
        shot.player === 0 &&
        isHex(shot.from) &&
        isHex(shot.at) &&
        [shot.target, shot.fired, shot.lands].every(whole),
    ) &&
    (value.fires === undefined || areFires(value.fires, value.step as number, forms)) &&
    (value.tally === undefined || isTally(value.tally, level))
  );
}

/** Whether a value is a tally: figures only, and of kinds, players and towers there are. */
function isTally(value: unknown, level: Level): boolean {
  if (!isRecord(value) || !isRecord(value.towers) || !isRecord(value.ice)) return false;
  const { waves, towers, ice } = value as { waves: unknown[]; towers: Raw; ice: Raw };
  const counts = (record: unknown, kinds: object): boolean =>
    isRecord(record) && Object.entries(record).every(([kind, count]) => Object.hasOwn(kinds, kind) && whole(count));
  return (
    every(
      waves,
      ({ through, players }) =>
        counts(through, ENEMIES) &&
        every(
          players,
          ({ dealt, felled, held, added }) => counts(dealt, TOWERS) && [felled, held, added].every(whole),
        ) &&
        (players as unknown[]).length === 1,
    ) &&
    waves.length <= level.waves.length &&
    every(Object.values(towers), ({ wave, all, felled, held = 0, added = 0, since = 0 }) =>
      [wave, all, felled, held, added, since].every(whole),
    ) &&
    Object.values(ice).every(
      (one) =>
        Array.isArray(one) && isLevel(one[0], 0) && one[1] === 0 && (one.length < 3 || Object.hasOwn(towers, one[2])),
    )
  );
}

/** Whether someone would miss this game, of any version: something was done in it, and it was not over. */
const isMissed = ({ phase, wave, towers }: Raw): boolean =>
  isUnderWay({
    phase: phase as State['phase'],
    wave: whole(wave) ? wave : 0,
    towers: Array.isArray(towers) ? towers : [],
  });

/** More than all levels to come need. A save with more was not written by the game. */
const MOST_LETTERS = 8000;
/**
 * The hub takes 64 KiB, and what the player changes meanwhile has room in the rest. The longest game there can be, with a
 * tower on every free cell of the largest level, has 40,000 letters (test/starting.test.ts).
 */
const MOST_SAVED = 48 * 1024;

/** The state of a game is the same in all: 2 had no lamps yet, and 4 is that of a game with a strength (`state.grade`). */
const VERSIONS: readonly unknown[] = [2, 3, 4];

const OWN: readonly string[] = ['version', 'rules', 'speed', 'settings', 'grade', 'lamps', 'hash', 'game'];
/** As this save may hold: no number but whole ones, however deep it lies. */
const isPlain = (value: unknown): boolean =>
  typeof value === 'number'
    ? Number.isSafeInteger(value)
    : typeof value !== 'object' || value === null || Object.values(value).every(isPlain);
function readBeside(raw: Raw): Raw | undefined {
  const more = Object.entries(raw).filter(([name, value]) => !OWN.includes(name) && isPlain(value));
  return more.length > 0 ? Object.fromEntries(more) : undefined;
}

/** Never throws: what does not read is left out, and all of it if there is far too much. */
function readLamps(raw: unknown): Lamps {
  if (!isRecord(raw) || JSON.stringify(raw).length > MOST_LETTERS) return {};
  const lists = Object.entries(raw).map(([id, list]) => {
    const names = Array.isArray(list) ? list.filter((lamp): lamp is string => typeof lamp === 'string') : [];
    return [id, [...new Set(names)]] as const;
  });
  return Object.fromEntries(lists.filter(([, names]) => names.length > 0));
}

/** `levels`: those that are here. A game on another one is dropped, and stays in the save (`stranded`). */
export function readSave(raw: unknown, levels: readonly Level[]): Kept {
  if (!isRecord(raw)) return { speed: 1, settings: readSettings(undefined), lamps: {}, game: null, dropped: false };
  const speed = SPEEDS.find((times) => times === raw.speed);
  const settings = readSettings(raw.settings);
  const isShort = JSON.stringify(raw).length <= MOST_SAVED;
  const beside = isShort ? readBeside(raw) : undefined;
  const own = {
    ...{ speed: speed ?? 1, settings, beside },
    ...(speed === undefined && Number.isFinite(raw.speed) && { otherSpeed: raw.speed as number }),
    ...(isName(raw.grade) && { grade: raw.grade }),
  };
  const lamps = readLamps(raw.lamps);
  const old = isRecord(raw.game) ? raw.game : undefined;
  if (!old) return { ...own, lamps, game: null, dropped: false };
  const level = levels.find(({ id }) => id === old.level);
  const same = VERSIONS.includes(raw.version) && raw.rules === RULES && level !== undefined && raw.hash === level.hash;
  const game = same && isState(old, level) ? structuredClone(old) : null;
  // A keep that was held stays held, by whatever rules.
  const won =
    level && old.phase === 'won' && whole(old.lives)
      ? lampsOf(
          {
            options: isRecord(old.options) ? (old.options as unknown as Options) : undefined,
            phase: 'won',
            lives: old.lives,
            grade: old.grade,
          },
          level,
        )
      : [];
  const dropped = game === null && isMissed(old);
  const { version = null, rules = null, hash = null } = raw;
  return {
    ...own,
    lamps: level ? withLamps(lamps, level.id, won) : lamps,
    game,
    dropped,
    stranded: dropped && isShort ? { version, rules, hash, game: old } : undefined,
  };
}

export function writeSave(save: Save, levels: readonly Level[]): JsonValue {
  const { speed, otherSpeed, settings, grade, lamps, game, beside, stranded } = save;
  const hash = game && levels.find(({ id }) => id === game.level)?.hash;
  // A game of version 3 knows no strength: it would play this one on at "Vừa", and the lamp of "Khó" would come of that.
  const version = game?.grade ? 4 : 3;
  return {
    ...beside,
    ...{ version, rules: RULES, speed: otherSpeed ?? speed, settings, lamps, hash: hash ?? null, game },
    ...(grade !== undefined && { grade }),
    ...stranded,
  } as unknown as JsonValue;
}
