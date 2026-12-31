// The last forms: what a tower of the highest level can become, once and to the end of the game. A form is a line here
// and a look in client/scene: numbers like those of a level (units.ts), and a few of nine small deeds. The rules ask for
// the deeds and never for a form by its name, so another one that mixes them anew is only another line. The three of a
// tower cost the same: one weighs the place and the enemy, not the price. The lab tries the numbers (tools/forms.ts).
import { UNIT } from '../rules/hex.ts';
import { type Shooter, type ShooterKind, TOWERS, type TowerKind, type TowerLevel } from './units.ts';

/** Whom a tower takes of those in its reach: nearest to the keep, the strongest, nearest to the tower, last of the line. */
export const AIMS = ['keep', 'strongest', 'tower', 'last'] as const;
export type Aim = (typeof AIMS)[number];

export interface LastForm extends Shooter {
  /** The tower that can become it. */
  readonly of: ShooterKind;
  /** Whom it takes while the player says nothing else. */
  readonly aim?: Aim;
  /** It takes so many at once, with a shot for each. */
  readonly targets?: number;
  /** Its shot runs on through where it was aimed, so far from the tower, and strikes all within `splash` of that line. */
  readonly line?: number;
  /** Armour does not help. */
  readonly pierces?: true;
  /** Its shot comes down in so many places along the road of the one it was aimed at, so far apart. */
  readonly parts?: { readonly count: number; readonly apart: number };
  /** It strikes all about itself at once. `splash` is its reach then. */
  readonly isAround?: true;
  /** What it leaves on the road, as wide as `splash`: so much damage each `every` steps, for `lasts` steps, through armour. */
  readonly fire?: { readonly damage: number; readonly every: number; readonly lasts: number };
  /** Whom its frost holds stands still for so many steps first. */
  readonly stops?: number;
  /**
   * Its ice is brittle: who wears it is hurt so much more by every tower, in percent. Any frost that holds them longer
   * keeps that ice, and it stays this tower's (rules/blows.ts).
   */
  readonly brittle?: number;
}

/** Whoever stood still cannot be stopped again for so many steps, or two such towers would hold a road for ever. */
export const CALM = 60;

const cells = (n: number) => Math.round(n * UNIT);
const PLAIN = { onIce: 100, splash: 0, slow: 0 } as const;

export const FORMS = {
  /** Mưa Tên. */
  rain: { ...PLAIN, of: 'arrow', cost: 200, range: cells(2.9), wait: 9, damage: 25, flight: 3, targets: 3 },
  /** Nỏ Thần. */
  bolt: {
    ...{ ...PLAIN, of: 'arrow', cost: 200, range: cells(3.1), wait: 27, damage: 95, flight: 3 },
    ...{ line: cells(4.6), splash: cells(0.4) },
  },
  /** Mắt Cú. */
  owl: {
    ...{ ...PLAIN, of: 'arrow', cost: 200, range: cells(4.6), wait: 19, damage: 115, flight: 4 },
    ...{ aim: 'strongest', pierces: true },
  },
  /** Dầu Lửa. */
  oil: {
    ...{ ...PLAIN, of: 'cannon', cost: 200, range: cells(2.3), wait: 31, damage: 75, onIce: 160, flight: 14 },
    ...{ splash: cells(0.95), fire: { damage: 25, every: 10, lasts: 60 } },
  },
  /** Thần Công. */
  great: {
    ...{ ...PLAIN, of: 'cannon', cost: 200, range: cells(2.7), wait: 51, damage: 215, onIce: 160, flight: 14 },
    splash: cells(1.4),
  },
  /** Pháo Chùm. */
  cluster: {
    ...{ ...PLAIN, of: 'cannon', cost: 200, range: cells(2.3), wait: 31, damage: 90, onIce: 160, flight: 14 },
    ...{ splash: cells(1), parts: { count: 3, apart: cells(1.5) } },
  },
  /** Bão Tuyết. */
  storm: {
    ...{ ...PLAIN, of: 'frost', cost: 160, range: cells(2.6), wait: 9, damage: 15, slow: 12, flight: 1 },
    ...{ splash: cells(2.6), isAround: true, pierces: true },
  },
  /** Đóng Băng. */
  freeze: {
    ...{ ...PLAIN, of: 'frost', cost: 160, range: cells(2.5), wait: 27, damage: 50, slow: 44, flight: 4 },
    ...{ splash: cells(1.2), stops: 40 },
  },
  /** Băng Giòn. */
  brittle: {
    ...{ ...PLAIN, of: 'frost', cost: 160, range: cells(2.5), wait: 19, damage: 30, slow: 44, flight: 4 },
    ...{ splash: cells(1.2), brittle: 60 },
  },
} as const satisfies Readonly<Record<string, LastForm>>;
export type FormId = keyof typeof FORMS;
export const FORM_IDS = Object.keys(FORMS) as FormId[];

/** A form's numbers, whichever it is. */
export const formOf = (id: FormId): LastForm => FORMS[id];

/** The numbers a tower goes by: those of its form, if it has one. */
export const statsOf = ({
  kind,
  level,
  form,
}: {
  readonly kind: TowerKind;
  readonly level: number;
  readonly form?: FormId;
}): TowerLevel => (form ? FORMS[form] : (TOWERS[kind][level] as TowerLevel));
