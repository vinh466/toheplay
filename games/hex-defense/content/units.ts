// Every number of the game that is a matter of taste: towers, enemies and waves. Whole numbers only. Times are in
// steps (20 a second), distances in 1024ths of a cell. A new tower or enemy is a new line here and a shape in the view.
import { UNIT } from '../rules/hex.ts';

export const STEPS_PER_SECOND = 20;

export type TowerKind = 'arrow' | 'cannon' | 'frost';
export type EnemyKind = 'walker' | 'runner' | 'brute' | 'shell';

export interface TowerLevel {
  readonly cost: number;
  readonly range: number;
  /** Steps between two shots. */
  readonly wait: number;
  readonly damage: number;
  /** Everything this close to the hit is hit too; 0 for one target. */
  readonly splash: number;
  /** Steps the target walks at half speed. */
  readonly slow: number;
  /** Steps a shot flies. */
  readonly flight: number;
}

const cells = (n: number) => Math.round(n * UNIT);

export const TOWERS: Readonly<Record<TowerKind, readonly TowerLevel[]>> = {
  arrow: [
    { cost: 50, range: cells(2.2), wait: 13, damage: 10, splash: 0, slow: 0, flight: 3 },
    { cost: 60, range: cells(2.5), wait: 11, damage: 17, splash: 0, slow: 0, flight: 3 },
    { cost: 110, range: cells(2.9), wait: 9, damage: 28, splash: 0, slow: 0, flight: 3 },
  ],
  cannon: [
    { cost: 90, range: cells(1.9), wait: 36, damage: 24, splash: cells(0.8), slow: 0, flight: 8 },
    { cost: 100, range: cells(2.1), wait: 34, damage: 42, splash: cells(0.9), slow: 0, flight: 8 },
    { cost: 160, range: cells(2.3), wait: 30, damage: 74, splash: cells(1.1), slow: 0, flight: 8 },
  ],
  frost: [
    { cost: 70, range: cells(1.8), wait: 24, damage: 4, splash: cells(0.7), slow: 26, flight: 4 },
    { cost: 70, range: cells(2), wait: 22, damage: 8, splash: cells(0.9), slow: 34, flight: 4 },
    { cost: 110, range: cells(2.3), wait: 20, damage: 14, splash: cells(1.1), slow: 44, flight: 4 },
  ],
};

export interface Enemy {
  readonly health: number;
  /** Fixed point per step. */
  readonly speed: number;
  /** Taken off each hit; a hit always does at least 1. */
  readonly armour: number;
  readonly gold: number;
  /** Lives lost when it reaches the keep. */
  readonly harm: number;
}

export const ENEMIES: Readonly<Record<EnemyKind, Enemy>> = {
  walker: { health: 40, speed: 40, armour: 0, gold: 6, harm: 1 },
  runner: { health: 26, speed: 72, armour: 0, gold: 5, harm: 1 },
  brute: { health: 220, speed: 26, armour: 2, gold: 22, harm: 3 },
  shell: { health: 80, speed: 36, armour: 8, gold: 12, harm: 1 },
};

/** A group of a wave: `count` enemies, one each `gap` steps, the first after `after` steps. */
export interface Group {
  readonly enemy: EnemyKind;
  readonly count: number;
  readonly gap: number;
  readonly after: number;
}

export interface Wave {
  readonly groups: readonly Group[];
  /** Health of everyone in it, in percent. */
  readonly health: number;
  /** Gold for clearing it. */
  readonly reward: number;
}

const group = (enemy: EnemyKind, count: number, gap: number, after = 0): Group => ({ enemy, count, gap, after });

export const WAVES: readonly Wave[] = [
  { groups: [group('walker', 8, 24)], health: 100, reward: 25 },
  { groups: [group('walker', 10, 20), group('runner', 4, 16, 160)], health: 115, reward: 30 },
  { groups: [group('runner', 14, 12)], health: 140, reward: 30 },
  { groups: [group('walker', 14, 16), group('shell', 4, 30, 120)], health: 170, reward: 35 },
  { groups: [group('brute', 3, 90), group('walker', 12, 18, 60)], health: 195, reward: 45 },
  { groups: [group('shell', 10, 24), group('runner', 12, 10, 160)], health: 235, reward: 45 },
  { groups: [group('walker', 26, 9), group('runner', 10, 12, 200)], health: 290, reward: 50 },
  { groups: [group('brute', 5, 60), group('shell', 10, 22, 80)], health: 340, reward: 55 },
  { groups: [group('runner', 30, 7), group('shell', 12, 18, 120)], health: 400, reward: 60 },
  { groups: [group('walker', 24, 10), group('brute', 8, 44, 60), group('runner', 16, 9, 340)], health: 470, reward: 0 },
];

export const START_GOLD = 150;
export const START_LIVES = 20;
/** What selling gives back, in percent of everything spent on the tower. */
export const SELL_PERCENT = 70;
