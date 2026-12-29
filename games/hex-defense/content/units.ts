// Every number of the game that is a matter of taste, but for a level's own (levels/): towers and enemies. Whole
// numbers only. Times are in steps (20 a second), distances in 1024ths of a cell. A new tower or enemy is a new line
// here and a look in client/scene/looks.ts. A changed number is a changed game: raise RULES (rules/level.ts), and let
// the lab try it (tools/balance.ts).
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
  /** Its damage to one who walks slowly in frost, in percent. */
  readonly onIce: number;
  /** Everything this close to the hit is hit too; 0 for one target. */
  readonly splash: number;
  /** Steps the target walks at half speed. */
  readonly slow: number;
  /** Steps a shot flies. One that hits a group falls where it was aimed, so who is quick enough has left by then. */
  readonly flight: number;
}

const cells = (n: number) => Math.round(n * UNIT);

export const TOWERS: Readonly<Record<TowerKind, readonly TowerLevel[]>> = {
  arrow: [
    { cost: 50, range: cells(2.2), wait: 8, damage: 8, onIce: 100, splash: 0, slow: 0, flight: 3 },
    { cost: 60, range: cells(2.5), wait: 7, damage: 14, onIce: 100, splash: 0, slow: 0, flight: 3 },
    { cost: 110, range: cells(2.9), wait: 6, damage: 22, onIce: 100, splash: 0, slow: 0, flight: 3 },
  ],
  cannon: [
    { cost: 90, range: cells(1.9), wait: 36, damage: 22, onIce: 160, splash: cells(0.7), slow: 0, flight: 14 },
    { cost: 100, range: cells(2.1), wait: 34, damage: 39, onIce: 160, splash: cells(0.8), slow: 0, flight: 14 },
    { cost: 160, range: cells(2.3), wait: 30, damage: 66, onIce: 160, splash: cells(0.95), slow: 0, flight: 14 },
  ],
  frost: [
    { cost: 70, range: cells(1.8), wait: 24, damage: 4, onIce: 100, splash: cells(0.7), slow: 26, flight: 4 },
    { cost: 70, range: cells(2), wait: 22, damage: 8, onIce: 100, splash: cells(0.9), slow: 34, flight: 4 },
    { cost: 110, range: cells(2.3), wait: 20, damage: 14, onIce: 100, splash: cells(1.1), slow: 44, flight: 4 },
  ],
};

export interface Enemy {
  readonly health: number;
  /** Fixed point per step. */
  readonly speed: number;
  /** Taken off each hit; a hit always does at least 1. */
  readonly armour: number;
  /** How long frost holds it, in percent of what the tower says; 0 is not at all. */
  readonly hold: number;
  readonly gold: number;
  /** Lives lost when it reaches the keep. */
  readonly harm: number;
}

export const ENEMIES: Readonly<Record<EnemyKind, Enemy>> = {
  walker: { health: 40, speed: 40, armour: 0, hold: 100, gold: 6, harm: 1 },
  runner: { health: 26, speed: 88, armour: 0, hold: 0, gold: 5, harm: 1 },
  brute: { health: 260, speed: 26, armour: 6, hold: 100, gold: 22, harm: 3 },
  shell: { health: 90, speed: 36, armour: 14, hold: 100, gold: 12, harm: 1 },
};

/** What selling gives back, in percent of everything spent on the tower. */
export const SELL_PERCENT = 70;
