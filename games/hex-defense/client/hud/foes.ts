// What an enemy is good at and what stops it, read off the two tables the rules count with (content/units.ts): so no line
// can say otherwise than the game does, and a new enemy needs no line here. And which of those who got through cost most.
import {
  ENEMIES,
  type EnemyKind,
  isShooterKind,
  type Shooter,
  type ShooterKind,
  TOWERS,
  type TowerKind,
} from '../../content/units.ts';
import type { JourneyWords } from '../ui/journey-words.ts';

/** What one notices first about it: each has a line of words. */
export type Trait = keyof JourneyWords['good'];

export interface Nature {
  readonly trait: Trait;
  /** Lives it costs. */
  readonly harm: number;
  /**
   * Towers that stop it well: one of them, or none by name, for any will do. `isPair`: the first two do it together, for
   * the first holds it and the second strikes it on ice; or else one of those that follow. Of a boss and of those it
   * calls it is not told: to find out is the level's question.
   */
  readonly stops: readonly TowerKind[] | undefined;
  readonly isPair: boolean;
  /** Those it calls wear armour: that is seen of them only when they are here. */
  readonly callsArmoured?: boolean;
  /** What is too quick for frost is so for a dart of poison too: told where one can build a tower that poisons. */
  readonly escapesPoison?: boolean;
}

/** What only lights stops nobody by itself. */
const KINDS = (Object.keys(TOWERS) as TowerKind[]).filter(isShooterKind);
/** A tower is judged by what it can become. */
const highest = (kind: ShooterKind): Shooter => TOWERS[kind][TOWERS[kind].length - 1] as Shooter;
/** Of who comes in numbers: a boss is no measure for them. */
const middleSpeed = Object.values(ENEMIES)
  .filter(({ deed }) => !deed)
  .map(({ speed }) => speed)
  .sort((a, b) => a - b)
  .find((_, i, { length }) => i === length >> 1) as number;

/** Its armour takes more than half of a hit: the test of the rules themselves (`isBlunted` in rules/blows.ts). */
const isBlunt = (enemy: EnemyKind, { damage, poison }: Shooter) => !poison && 2 * ENEMIES[enemy].armour > damage;
/** Some tower's hits come to little. */
const isArmoured = (enemy: EnemyKind) => KINDS.some((kind) => isBlunt(enemy, highest(kind)));
/** Who is there only because another calls. */
const CALLED = new Set(Object.values(ENEMIES).map(({ deed }) => deed?.does === 'calls' && deed.kind));
/** Who runs on is out of the hit by the time it falls. */
const isLate = (enemy: EnemyKind, { splash, flight }: Shooter) => splash > 0 && ENEMIES[enemy].speed * flight > splash;
/** It is built to slow or to poison, and this one is too quick for it. */
const isIdle = (enemy: EnemyKind, { slow, poison }: Shooter) => (slow > 0 || poison) && ENEMIES[enemy].hold === 0;

/** `open`: what may be built on this land. Where nothing of that helps, it tells what would. */
export function natureOf(enemy: EnemyKind, open: readonly TowerKind[] = KINDS): Nature {
  const { speed, hold, harm, deed } = ENEMIES[enemy];
  if (deed) {
    const callsArmoured = deed.does === 'calls' && isArmoured(deed.kind);
    return { trait: deed.does, harm, stops: undefined, isPair: false, callsArmoured };
  }
  const fails = (kind: ShooterKind) => {
    const level = highest(kind);
    return isBlunt(enemy, level) || isLate(enemy, level) || isIdle(enemy, level);
  };
  const isLarge = harm > 1;
  const isFast = speed > 1.5 * middleSpeed;
  const isFree = hold === 0;
  const escapesPoison = isFree && open.some((kind) => isShooterKind(kind) && highest(kind).poison);
  const trait: Trait = isLarge
    ? 'large'
    : isArmoured(enemy)
      ? 'armoured'
      : isFast
        ? isFree
          ? 'fastAndFree'
          : 'fast'
        : isFree
          ? 'free'
          : 'plain';
  if (CALLED.has(enemy)) return { trait, harm, stops: undefined, isPair: false };
  const good = KINDS.filter((kind) => !fails(kind));
  const here = (list: readonly TowerKind[]) => {
    const some = list.filter((kind) => open.includes(kind));
    return some.length > 0 ? some : list;
  };
  if (good.length < KINDS.length) return { trait, harm, stops: here(good), isPair: false, escapesPoison };
  if (!isLarge) return { trait, harm, stops: [], isPair: false };
  // Nothing fails, and yet one of a kind is not enough: what holds it, and what strikes harder what is held; or what
  // works in it all the long time it walks.
  const holder = good.find((kind) => highest(kind).slow > 0);
  const striker = good.find((kind) => highest(kind).onIce > 100);
  const stops = here(
    [holder, striker, ...good.filter((kind) => highest(kind).poison)].filter((kind) => kind !== undefined),
  );
  return { trait, harm, stops, isPair: [holder, striker].every((kind) => kind && stops.includes(kind)) };
}

/** Of those who got through the ones that cost most lives, the worst first. */
export function worstOf(
  through: Partial<Record<EnemyKind, number>>,
  most: number,
): { kind: EnemyKind; count: number }[] {
  const cost = ({ kind, count }: { kind: EnemyKind; count: number }) => ENEMIES[kind].harm * count;
  return (Object.entries(through) as [EnemyKind, number][])
    .map(([kind, count]) => ({ kind, count }))
    .filter(({ count }) => count > 0)
    .sort((a, b) => cost(b) - cost(a))
    .slice(0, most);
}
