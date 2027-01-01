// Every number of the game that is a matter of taste, but for a level's own (levels/): towers and enemies. Whole
// numbers only. Times are in steps (20 a second), distances in 1024ths of a cell. A new tower or enemy is a new line
// here and a look in client/scene/looks.ts. A changed number is a changed game: raise RULES (rules/level.ts), and let
// the lab try it (tools/balance.ts).
import { UNIT } from '../rules/hex.ts';

export const STEPS_PER_SECOND = 20;

/** What strikes an enemy. */
export type ShooterKind = 'arrow' | 'cannon' | 'frost' | 'poison';
/** What never shoots: it lights the ground, so that others strike there with full force by night. */
export type LighterKind = 'lamp';
export type TowerKind = ShooterKind | LighterKind;
export type EnemyKind = 'walker' | 'runner' | 'brute' | 'shell' | 'slime' | 'mother' | 'boulder';

/** One level of a tower that shoots. */
export interface Shooter {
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
  /** Its shot hurts nobody by itself: it leaves this in the one it hits. */
  readonly poison?: Poison;
}

/** So much health is lost each `every` steps, for `lasts` steps, and armour does not help. */
export interface Poison {
  readonly damage: number;
  readonly every: number;
  readonly lasts: number;
}

/** One level of a tower that lights: whole cells whose middle is this close. */
export interface Lighter {
  readonly cost: number;
  readonly light: number;
}

export type TowerLevel = Shooter | Lighter;
/** Asked of a tower's numbers and never of its name, so another one that lights is only another line below. */
export const isShooter = (level: TowerLevel): level is Shooter => 'damage' in level;
export const isShooterKind = (kind: TowerKind): kind is ShooterKind => isShooter(TOWERS[kind][0] as TowerLevel);
/** How far one shoots, and how far one lights; 0 for one that does not. */
export const rangeOf = (level: TowerLevel | undefined): number => (level && isShooter(level) ? level.range : 0);
export const lightOf = (level: TowerLevel | undefined): number => (level && !isShooter(level) ? level.light : 0);

const cells = (n: number) => Math.round(n * UNIT);
/** A dart hits one, and does no more than to leave its poison there. */
const DART = { damage: 0, onIce: 100, splash: 0, slow: 0, flight: 6 } as const;
/** At every level it works each second and for as long: a stronger one can take over from a weaker at the same moments. */
const venom = (damage: number): Poison => ({ damage, every: STEPS_PER_SECOND, lasts: 8 * STEPS_PER_SECOND });

export const TOWERS: Readonly<Record<ShooterKind, readonly Shooter[]> & Record<LighterKind, readonly Lighter[]>> = {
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
  poison: [
    { ...DART, cost: 80, range: cells(2.2), wait: 36, poison: venom(10) },
    { ...DART, cost: 80, range: cells(2.4), wait: 32, poison: venom(17) },
    { ...DART, cost: 130, range: cells(2.7), wait: 28, poison: venom(27) },
  ],
  lamp: [
    { cost: 30, light: cells(2) },
    { cost: 30, light: cells(2.7) },
    { cost: 50, light: cells(3) },
  ],
};

/** The rule of light (rules/light.ts), which holds by night. */
export const LIGHT = {
  /** What an enemy in the dark takes of a hit, in percent. */
  dark: 70,
  /** How far the keep lights, as a lamp's `light`. */
  keep: cells(2),
} as const satisfies Readonly<Record<string, number>>;

/** What an enemy does besides walking. A new deed is a line here; what it has to answer is asked by rules/deeds.ts. */
export type Deed =
  /**
   * Each time one of `parts` equal parts of its health is lost, the last when it falls, `count` of another kind come out
   * where it stands, `apart` from each other along the road. They are as strong as others of their wave.
   */
  | {
      readonly does: 'calls';
      readonly kind: EnemyKind;
      readonly count: number;
      readonly parts: number;
      readonly apart: number;
    }
  /** With `below` percent of its health or less left, it walks at `pace` percent of its speed. */
  | { readonly does: 'runs'; readonly below: number; readonly pace: number };

export interface Enemy {
  readonly health: number;
  /** Fixed point per step. */
  readonly speed: number;
  /** Taken off each hit; a hit always does at least 1. */
  readonly armour: number;
  /** How long frost holds it, in percent of what the tower says; 0 is not at all, and no dart of poison catches it. */
  readonly hold: number;
  readonly gold: number;
  /** Lives lost when it reaches the keep. */
  readonly harm: number;
  readonly deed?: Deed;
}

export const ENEMIES: Readonly<Record<EnemyKind, Enemy>> = {
  walker: { health: 40, speed: 40, armour: 0, hold: 100, gold: 6, harm: 1 },
  runner: { health: 26, speed: 88, armour: 0, hold: 0, gold: 5, harm: 1 },
  brute: { health: 260, speed: 26, armour: 6, hold: 100, gold: 22, harm: 3 },
  shell: { health: 90, speed: 36, armour: 14, hold: 100, gold: 12, harm: 1 },
  // It comes of the mother alone, and is worth nothing: or one would let her call. Its skin turns an arrow, so that five
  // at once are too many for bows. Two cannonballs of the third level take them all, three of the second, eight of the
  // first.
  slime: { health: 20, speed: 40, armour: 12, hold: 100, gold: 0, harm: 1 },
  mother: {
    ...{ health: 1500, speed: 20, armour: 0, hold: 50, gold: 60, harm: 10 },
    deed: { does: 'calls', kind: 'slime', count: 5, parts: 4, apart: cells(0.2) },
  },
  boulder: {
    ...{ health: 900, speed: 20, armour: 14, hold: 100, gold: 60, harm: 10 },
    deed: { does: 'runs', below: 50, pace: 200 },
  },
};
/** Who is named a wave ahead, leads it in, and has its health told for all to see. */
const BOSSES: readonly EnemyKind[] = ['mother', 'boulder'];
export const isBoss = (kind: EnemyKind): boolean => BOSSES.includes(kind);

/** What selling gives back, in percent of everything spent on the tower. */
export const SELL_PERCENT = 70;
