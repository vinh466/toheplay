// The game's one save: the whole state of the game under way, so it continues at the very step it was left, and the
// player's speed and settings. It names the version of the rules and the level's content it was played with: a game from
// others is dropped, and so is one that does not read. Nothing is repaired; the player starts a new game and is told so.
import type { JsonValue } from '@toheplay/game-sdk';
import { levelById } from '../content/levels.ts';
import { ENEMIES, isShooterKind, TOWERS, type TowerKind } from '../content/units.ts';
import type { State } from '../rules/game.ts';
import { type Hex, hexKey } from '../rules/hex.ts';
import { type Level, RULES } from '../rules/level.ts';
import { type KeptSettings, readSettings } from './settings/store.ts';

export const SPEEDS = [1, 2, 3] as const;
export type Speed = (typeof SPEEDS)[number];

export interface Save {
  readonly speed: Speed;
  readonly settings: KeptSettings;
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
        isShooterKind(shot.kind as TowerKind) &&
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
const isUnderWay = ({ phase, wave, towers }: Raw): boolean =>
  phase !== 'won' && phase !== 'lost' && ((whole(wave) && wave > 0) || (Array.isArray(towers) && towers.length > 0));

export function readSave(raw: unknown): Kept {
  if (!isRecord(raw)) return { speed: 1, settings: readSettings(undefined), game: null, dropped: false };
  // The speed and the settings mean the same in every version so far.
  const speed = SPEEDS.find((times) => times === raw.speed) ?? 1;
  const settings = readSettings(raw.settings);
  const old = isRecord(raw.game) ? raw.game : undefined;
  if (!old) return { speed, settings, game: null, dropped: false };
  const level = levelById(old.level);
  const same = raw.version === 2 && raw.rules === RULES && level !== undefined && raw.hash === level.hash;
  const game = same && isState(old, level) ? structuredClone(old) : null;
  return { speed, settings, game, dropped: game === null && isUnderWay(old) };
}

export function writeSave({ speed, settings, game }: Save): JsonValue {
  const hash = game && levelById(game.level)?.hash;
  const kept = settings as unknown as JsonValue;
  return { version: 2, rules: RULES, speed, settings: kept, hash: hash ?? null, game: game as unknown as JsonValue };
}
