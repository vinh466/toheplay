// The game's one save: the whole state of the game under way, so it continues at the very step it was left, and the
// player's speed. A save that does not read is dropped, never repaired: the player starts a new game.
import type { JsonValue } from '@toheplay/game-sdk';
import { MAPS } from '../content/maps.ts';
import { ENEMIES, TOWERS, WAVES } from '../content/units.ts';
import type { State } from '../rules/game.ts';

export const SPEEDS = [1, 2, 3] as const;
export type Speed = (typeof SPEEDS)[number];

export interface Save {
  readonly speed: Speed;
  readonly game: State | null;
}

type Raw = Record<string, unknown>;
const isRecord = (value: unknown): value is Raw => typeof value === 'object' && value !== null && !Array.isArray(value);
const whole = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const isHex = (value: unknown): boolean =>
  isRecord(value) && Number.isSafeInteger(value.q) && Number.isSafeInteger(value.r);
const every = (value: unknown, check: (item: Raw) => boolean): boolean =>
  Array.isArray(value) && value.every((item) => isRecord(item) && check(item));
const isLevel = (kind: unknown, level: unknown): boolean =>
  typeof kind === 'string' && Object.hasOwn(TOWERS, kind) && whole(level) && level < 3;

function isState(value: unknown): value is State {
  if (!isRecord(value)) return false;
  return (
    typeof value.map === 'string' &&
    Object.hasOwn(MAPS, value.map) &&
    ['ready', 'wave', 'won', 'lost'].includes(value.phase as string) &&
    [value.step, value.lives, value.wave, value.waveStep, value.nextId].every(whole) &&
    (value.wave as number) <= WAVES.length &&
    Array.isArray(value.gold) &&
    value.gold.length === 1 &&
    value.gold.every(whole) &&
    every(
      value.towers,
      (tower) =>
        isHex(tower) &&
        isLevel(tower.kind, tower.level) &&
        tower.player === 0 &&
        whole(tower.spent) &&
        whole(tower.cooldown),
    ) &&
    every(
      value.foes,
      (foe) =>
        typeof foe.kind === 'string' &&
        Object.hasOwn(ENEMIES, foe.kind) &&
        [foe.id, foe.maxHealth, foe.health, foe.distance, foe.moved, foe.slow].every(whole) &&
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
    )
  );
}

export function readSave(raw: unknown): Save {
  if (!isRecord(raw) || raw.version !== 1) return { speed: 1, game: null };
  const speed = SPEEDS.find((times) => times === raw.speed) ?? 1;
  return { speed, game: isState(raw.game) ? structuredClone(raw.game) : null };
}

export const writeSave = ({ speed, game }: Save): JsonValue => ({
  version: 1,
  speed,
  game: game as unknown as JsonValue,
});
