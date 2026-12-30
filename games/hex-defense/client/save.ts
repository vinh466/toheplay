// The game's one save: the whole state of the game under way, so it continues at the very step it was left, the lamps of
// every level, and the player's speed and settings. It names the version of the rules and the level's content the game
// was played with: a game from others is dropped, and so is one that does not read. Nothing is repaired; the player
// starts a new game and is told so.
//
// Speed, settings and lamps are the player's own and mean the same in every version, a newer one too: they are read
// from any, and what this game does not know in them is written back as it was. So a phone with an older game takes
// nothing away from one with a newer.
import type { JsonValue } from '@toheplay/game-sdk';
import { LEVELS } from '../content/levels.ts';
import { ENEMIES, TOWERS, type TowerKind } from '../content/units.ts';
import type { State } from '../rules/game.ts';
import { type Hex, hexKey } from '../rules/hex.ts';
import { type Level, RULES } from '../rules/level.ts';
import { isUnderWay, type Lamps, lampsOf, withLamps } from './campaign.ts';
import { type KeptSettings, readSettings } from './settings/store.ts';

export const SPEEDS = [1, 2, 3] as const;
export type Speed = (typeof SPEEDS)[number];

export interface Save {
  readonly speed: Speed;
  /** A speed that only a newer game has. It is played at the usual one, and stays in the save until one is chosen. */
  readonly otherSpeed?: number | undefined;
  readonly settings: KeptSettings;
  readonly lamps: Lamps;
  readonly game: State | null;
}

export interface Kept extends Save {
  /** There was a game under way, and it cannot go on. */
  readonly dropped: boolean;
}

type Raw = Record<string, unknown>;
const isRecord = (value: unknown): value is Raw => typeof value === 'object' && value !== null && !Array.isArray(value);
const whole = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const isHex = (value: unknown): boolean =>
  isRecord(value) && Number.isSafeInteger(value.q) && Number.isSafeInteger(value.r);
const every = (value: unknown, check: (item: Raw) => boolean): boolean =>
  Array.isArray(value) && value.every((item) => isRecord(item) && check(item));
const isLevel = (kind: unknown, level: unknown): boolean =>
  typeof kind === 'string' && Object.hasOwn(TOWERS, kind) && whole(level) && level < TOWERS[kind as TowerKind].length;

/** Whether a value is a game of this level that the rules can go on with. */
export function isState(value: unknown, level: Level): value is State {
  if (!isRecord(value)) return false;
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
    every(
      value.towers,
      (tower) =>
        isHex(tower) &&
        level.map.byKey.get(hexKey(tower as unknown as Hex))?.ground === 'grass' &&
        isLevel(tower.kind, tower.level) &&
        level.towers.includes(tower.kind as TowerKind) &&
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
        [foe.id, foe.road, foe.maxHealth, foe.health, foe.distance, foe.moved, foe.slow].every(whole) &&
        (foe.health as number) > 0,
    ) &&
    every(
      value.shots,
      (shot) =>
        isLevel(shot.kind, shot.level) &&
        shot.player === 0 &&
        isHex(shot.from) &&
        isHex(shot.at) &&
        [shot.target, shot.fired, shot.lands].every(whole),
    ) &&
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

/** Never throws: what does not read is left out, and all of it if there is far too much. */
function readLamps(raw: unknown): Lamps {
  if (!isRecord(raw) || JSON.stringify(raw).length > MOST_LETTERS) return {};
  const lists = Object.entries(raw).map(([id, list]) => {
    const names = Array.isArray(list) ? list.filter((lamp): lamp is string => typeof lamp === 'string') : [];
    return [id, [...new Set(names)]] as const;
  });
  return Object.fromEntries(lists.filter(([, names]) => names.length > 0));
}

export function readSave(raw: unknown, levels: readonly Level[] = LEVELS): Kept {
  if (!isRecord(raw)) return { speed: 1, settings: readSettings(undefined), lamps: {}, game: null, dropped: false };
  const speed = SPEEDS.find((times) => times === raw.speed);
  const settings = readSettings(raw.settings);
  const own = {
    ...{ speed: speed ?? 1, settings },
    ...(speed === undefined && Number.isFinite(raw.speed) && { otherSpeed: raw.speed as number }),
  };
  const lamps = readLamps(raw.lamps);
  const old = isRecord(raw.game) ? raw.game : undefined;
  if (!old) return { ...own, lamps, game: null, dropped: false };
  const level = levels.find(({ id }) => id === old.level);
  // The state of a game is the same in both; version 2 only had no lamps yet.
  const isKnown = raw.version === 2 || raw.version === 3;
  const same = isKnown && raw.rules === RULES && level !== undefined && raw.hash === level.hash;
  const game = same && isState(old, level) ? structuredClone(old) : null;
  // A keep that was held stays held, by whatever rules.
  const won =
    level && old.phase === 'won' && whole(old.lives) ? lampsOf({ phase: 'won', lives: old.lives }, level) : [];
  return {
    ...own,
    lamps: level ? withLamps(lamps, level.id, won) : lamps,
    game,
    dropped: game === null && isMissed(old),
  };
}

export function writeSave(save: Save, levels: readonly Level[] = LEVELS): JsonValue {
  const { speed, otherSpeed, settings, lamps, game } = save;
  const hash = game && levels.find(({ id }) => id === game.level)?.hash;
  return {
    ...{ version: 3, rules: RULES, speed: otherSpeed ?? speed },
    settings: settings as unknown as JsonValue,
    lamps: lamps as unknown as JsonValue,
    hash: hash ?? null,
    game: game as unknown as JsonValue,
  };
}
