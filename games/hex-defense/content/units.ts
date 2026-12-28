// Every number of the game that is a matter of taste: towers, enemies and waves. Whole numbers only. Times are in
// steps (20 a second), distances in 1024ths of a cell. A new tower or enemy is a new line here and a shape in models.ts.
import { UNIT } from '../rules/hex.ts';

export const STEPS_PER_SECOND = 20;

export type TowerKind = 'arrow' | 'cannon' | 'frost';
export type EnemyKind = 'walker' | 'runner' | 'brute' | 'shell';

export interface TowerLevel {
  readonly cost: number;
  readonly range: number;
  /** Steps a tower rests after a shot: the next one comes at the step after them. */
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
  { groups: [group('walker', 10, 28)], health: 100, reward: 25 },
  { groups: [group('walker', 14, 22), group('runner', 6, 18, 220)], health: 115, reward: 30 },
  { groups: [group('runner', 20, 14)], health: 145, reward: 30 },
  { groups: [group('walker', 18, 18), group('shell', 6, 34, 140)], health: 175, reward: 35 },
  { groups: [group('brute', 4, 90), group('walker', 16, 20, 60)], health: 210, reward: 40 },
  { groups: [group('shell', 14, 26), group('runner', 16, 12, 200)], health: 260, reward: 45 },
  { groups: [group('walker', 34, 10), group('runner', 14, 14, 240)], health: 330, reward: 50 },
  { groups: [group('brute', 7, 64), group('shell', 14, 24, 80)], health: 400, reward: 55 },
  { groups: [group('runner', 40, 8), group('shell', 16, 20, 140)], health: 490, reward: 60 },
  {
    groups: [group('walker', 32, 11), group('brute', 11, 46, 60), group('runner', 22, 10, 420)],
    health: 590,
    reward: 0,
  },
];

export const START_GOLD = 150;
export const START_LIVES = 20;
/** What selling gives back, in percent of everything spent on the tower. */
export const SELL_PERCENT = 70;
