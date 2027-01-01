// What a choice is worth, by the tables of content/ alone: how much of the coming waves a defence would stop, and how
// much more it would with one tower more, or one raised. A rough sum on purpose, as a person makes it in the head: it
// knows how much road a tower sees, how close the enemies walk, armour, ice, and by night who stands in the light. It
// does not play the game ahead.
import { FORM_IDS, type FormId, formOf, type LastForm } from '../content/forms.ts';
import {
  ENEMIES,
  type EnemyKind,
  isShooter,
  LIGHT,
  lightOf,
  type Poison,
  type Shooter,
  TOWERS,
  type TowerKind,
  type TowerLevel,
} from '../content/units.ts';
import { calledBy } from '../rules/deeds.ts';
import { type Hex, hexKey, lengthSquared, UNIT } from '../rules/hex.ts';
import type { Level } from '../rules/level.ts';
import { inTheDark, isNight } from '../rules/light.ts';
import { LINES, type Line, type Worth } from '../rules/worth.ts';
import { withStrength } from './strength.ts';

export interface Post {
  /** The cell, as a place in the field's `free`. */
  readonly at: number;
  readonly kind: TowerKind;
  readonly level: number;
  /**
   * Its last form. The sums below take it for a tower with the form's numbers and know little of its deeds; `times`: how
   * many times as much as that it does to each line of the card, if that is known (forms.ts).
   */
  readonly form?: { readonly id: FormId; readonly times?: Worth };
}

/**
 * A level as a player sees it: the cells a tower may stand on, which cells of which road one sees from there, and who
 * will come. It is looked at once; how strong the enemies are changes none of it (fieldAt).
 */
export interface Field {
  readonly level: Level;
  readonly free: readonly { readonly q: number; readonly r: number }[];
  readonly placeOf: ReadonlyMap<string, number>;
  /** For a reach: for each free cell, for each road, the places on that road within it. A light falls as far. */
  readonly seen: (range: number) => readonly (readonly (readonly number[])[])[];
  /** For each road, the places on it that the keep lights. */
  readonly litByKeep: readonly (readonly number[])[];
  /** Which part of what a cell sees of one road, at a reach, is also a part of another: they have joined there. */
  readonly joined: (range: number, at: number, road: number, other: number) => number;
  /** Who comes, by wave. */
  readonly columns: readonly (readonly Column[])[];
  /** What a tower and a column have to do with each other, whatever else is built. */
  readonly attentions: Map<number, Attention>;
}

/** The same field with its enemies made stronger or weaker; those of the first `spared` waves stay as they are. */
export const fieldAt = (field: Field, strength: number, spared = 0): Field => ({
  ...field,
  level: withStrength(field.level, strength, spared),
  columns: field.columns.map((wave, i) =>
    i < spared
      ? wave.map((column) => ({ ...column, health: (column.health * field.level.strength) / strength }))
      : wave,
  ),
});

export function fieldOf(level: Level): Field {
  const { cells, roads, keep } = level.map;
  const free = cells.filter((cell) => cell.ground === 'grass').map(({ q, r }) => ({ q, r }));
  const kept = new Map<number, readonly (readonly (readonly number[])[])[]>();
  const around = ({ q, r }: Hex, range: number) =>
    roads.map((road) =>
      road.cells.flatMap((cell, i) =>
        lengthSquared((cell.q - q) * UNIT, (cell.r - r) * UNIT) <= range * range ? [i] : [],
      ),
    );
  const seen = (range: number) => {
    const known = kept.get(range);
    if (known) return known;
    const fresh = free.map((cell) => around(cell, range));
    kept.set(range, fresh);
    return fresh;
  };
  const onRoad = roads.map((road) => new Set(road.cells.map(hexKey)));
  const shares = new Map<number, number>();
  const joined = (range: number, at: number, road: number, other: number) => {
    const name = ((range * free.length + at) * roads.length + road) * roads.length + other;
    const known = shares.get(name);
    if (known !== undefined) return known;
    const places = seen(range)[at]?.[road] ?? [];
    const both = places.filter((i) => onRoad[other]?.has(hexKey(roads[road]?.cells[i] as { q: number; r: number })));
    const share = places.length === 0 ? 0 : both.length / places.length;
    shares.set(name, share);
    return share;
  };
  const placeOf = new Map(free.map((cell, i) => [hexKey(cell), i]));
  const litByKeep = around(keep, LIGHT.keep);
  return { level, free, placeOf, seen, litByKeep, joined, columns: columnsOf(level), attentions: new Map() };
}

/** Enemies of one kind that walk one road together. */
interface Column {
  /** Its place among all of the level. */
  readonly index: number;
  readonly wave: number;
  readonly road: number;
  /** When the first of them leaves the gate, in steps of the wave. */
  readonly after: number;
  readonly count: number;
  readonly gap: number;
  readonly speed: number;
  readonly armour: number;
  readonly hold: number;
  /** The row of the card they are most like. */
  readonly line: Line;
  /** Health of one of them in a level of strength 100. */
  readonly health: number;
  /** Lives lost if all of them get through. */
  readonly harm: number;
  /** Cells between two of them. */
  readonly apart: number;
  /** They come by night. */
  readonly inNight: boolean;
}

function columnsOf({ waves, map, look }: Level): Column[][] {
  let index = 0;
  return waves.map(({ groups, health }, wave) => {
    const columnOf = (kind: EnemyKind, at: Pick<Column, 'road' | 'after' | 'count' | 'gap'>): Column => {
      const { armour, hold, harm, health: own } = ENEMIES[kind];
      const speed = speedOf(kind);
      return {
        ...{ index: index++, wave, ...at, speed, armour, hold, line: lineOf(kind) },
        health: (own * health) / 100,
        harm: at.count * harm,
        apart: (at.gap * speed) / UNIT,
        inNight: isNight(look, wave + 1),
      };
    };
    return groups.flatMap(({ enemy, count, gap, after, gate }) => {
      const roads = map.gates[gate]?.roads ?? [];
      const share = count / roads.length;
      const called = calledBy(enemy);
      return roads.flatMap((road) => {
        const one = columnOf(enemy, { road, after, count: share, gap: gap * roads.length });
        if (!called) return [one];
        // Nobody knows where it will be struck: half way, all of them in one row.
        const half = ((map.roads[road]?.length ?? 0) / 2 / speedOf(enemy)) | 0;
        const [each, apart] = [share * called.count, called.apart / speedOf(called.kind)];
        return [one, columnOf(called.kind, { road, after: after + half, count: each, gap: apart })];
      });
    });
  });
}

/** Whom of the card's three lines a kind is most like: the large by its health, then those in plate, then all others. */
const lineOf = (kind: EnemyKind): Line => {
  const { health, armour } = ENEMIES[kind];
  return health >= ENEMIES.brute.health ? 'large' : armour > ENEMIES.brute.armour ? 'armour' : 'crowd';
};

/** How fast one of a kind walks its road, over all: who runs at the end of it walks about half of it before. */
function speedOf(kind: EnemyKind): number {
  const { speed, deed } = ENEMIES[kind];
  return deed?.does === 'runs' ? (2 * speed * deed.pace) / (100 + deed.pace) : speed;
}

/**
 * How much of the circle of a hit is full of enemies, in its half widths: 2 in the middle of a column, 1 at its head,
 * and towers take the head first. Held against the game (test/bots.test.ts).
 */
const FULL = 1.3;
/** How much closer they walk in frost: twice, if it held all of them all the time. */
const CLOSER = 1.5;
/** How many come after the first. Where a road splits, less than one may come down each: then nobody follows. */
const followers = (count: number): number => Math.max(0, count - 1);
/** How many of a column stand near one who is hit. */
const beside = ({ count, apart }: Column, splash: number, slowed = false): number =>
  Math.min(followers(count), (FULL * splash) / UNIT / Math.max(0.2, slowed ? apart / CLOSER : apart));

/** The time a column takes to pass a tower, from its first who comes into reach to its last who leaves it. */
interface Pass {
  readonly from: number;
  readonly to: number;
  /** The part of that time in which somebody is in reach. */
  readonly filled: number;
}

function passOf({ count, gap, speed, after }: Column, seen: readonly number[]): Pass {
  const stay = (seen.length * UNIT) / speed;
  const from = after + ((seen[0] ?? 0) * UNIT) / speed;
  const long = followers(count) * gap + stay;
  return { from, to: from + long, filled: Math.min(1, (count * stay) / long) };
}

/** Which part of one's time another one passes too. */
const together = (pass: Pass, other: Pass): number =>
  Math.max(0, Math.min(pass.to, other.to) - Math.max(pass.from, other.from)) / (pass.to - pass.from);

/** How much of a tower a column gets, of all it could give if the column came alone. */
interface Attention {
  /** The shots meant for this column. */
  readonly aimed: number;
  /** Those meant for it or for others who walk among it: a hit on them is a hit on it. */
  readonly crowded: number;
}

/** How many of a column a tower has in its reach at once, on average, while there is anybody. */
function inReach({ count, gap, speed }: Column, seen: readonly number[]): number {
  const stay = (seen.length * UNIT) / speed;
  return Math.max(1, (count * stay) / (followers(count) * gap + stay));
}

/**
 * How many of a column one shot of a tower strikes, on average. What falls on a place misses who has left it. Of what a
 * last form does only that is known here which is more in a dense column than in the short line of the card: several
 * targets, several places, all in reach.
 */
function struck(
  column: Column,
  { splash, flight, targets = 1, parts, isAround }: Shooter & Partial<LastForm>,
  { aimed, crowded }: Attention,
  seen: readonly number[],
  slowed = false,
): number {
  if (isAround) return inReach(column, seen);
  const ran = (slowed ? column.speed / 2 : column.speed) * flight;
  const meant = targets > 1 ? Math.min(inReach(column, seen), aimed * targets) : aimed;
  return (splash === 0 || ran <= splash ? meant : 0) + crowded * beside(column, splash * (parts?.count ?? 1), slowed);
}

/** Which part of the time one of the column walks slowly while this tower sees it. */
function chill(column: Column, stats: Shooter, seen: readonly number[], attention: Attention): number {
  if (stats.slow === 0 || seen.length === 0) return 0;
  const held = (stats.slow * column.hold) / 100;
  const near = Math.max(1, Math.min(column.count, seen.length / Math.max(0.2, column.apart)));
  return Math.min(1, (held * struck(column, stats, attention, seen)) / ((stats.wait + 1) * near));
}

/** The places on a road that are lit; none given: all of them. */
type LitPlaces = ReadonlySet<number> | undefined;

/** In the dark a blow is weaker, and armour takes its part of what is left; `inDark`: how often it falls there. */
function blowOf(damage: number, armour: number, inDark: number): number {
  const full = Math.max(1, damage - armour);
  return inDark > 0 ? full - (full - Math.max(1, inTheDark(damage) - armour)) * inDark : full;
}

/** What one who gives a tower's poison to a column does there. */
interface Dosing {
  /** For how many steps its darts make it work, all in all, as if none fell on one who has some already. */
  readonly steps: number;
  /** What it takes in a step. */
  readonly each: number;
  /** How long it works in one who is hit when they leave: less near the keep, and never longer than one lives. */
  readonly lasts: number;
}

/** `health`: of one of the column. `end`: how many places the road has. */
function dosing(
  column: Column,
  { poison, wait, flight }: Shooter & { readonly poison: Poison },
  all: readonly number[],
  ice: readonly number[],
  lit: LitPlaces,
  { aimed }: Attention,
  health: number,
  end: number,
): Dosing {
  const { speed, count, gap } = column;
  // Who would be at the keep before it has worked once is let pass (rules/shooting.ts).
  const leftAt = (place: number) => ((end - 1 - place) * UNIT) / speed - flight;
  const seen = all.filter((place) => leftAt(place) >= poison.every);
  if (seen.length === 0) return { steps: 0, each: 0, lasts: 0 };
  const cells = seen.reduce((sum, i) => sum + 1 + (ice[i] ?? 0), 0);
  const stay = (cells * UNIT) / speed;
  const darts = (aimed * Math.min(followers(count) * gap + stay, count * stay)) / (wait + 1);
  const inDark = lit ? seen.filter((i) => !lit.has(i)).length / seen.length : 0;
  const damage = blowOf(poison.damage, 0, inDark);
  const most = Math.min(poison.lasts / poison.every, Math.ceil(health / damage));
  // Who is hit close to the keep is there before it has worked often.
  const from = (place: number) => poison.every * Math.min(most, Math.floor(leftAt(place) / poison.every));
  const mean = seen.reduce((sum, i) => sum + from(i), 0) / seen.length;
  return { steps: darts * mean, each: damage / poison.every, lasts: from(seen.at(-1) as number) };
}

/** How much health a tower takes from a column. `ice` is by place on the road. */
function taken(
  column: Column,
  stats: Shooter,
  seen: readonly number[],
  ice: readonly number[],
  lit: LitPlaces,
  attention: Attention,
): number {
  let cells = 0;
  let cold = 0;
  // Of the time without ice and of that on ice, what they spend in the dark.
  let dark = 0;
  let coldDark = 0;
  for (const i of seen) {
    const slowed = ice[i] ?? 0;
    // At half the speed they stay twice as long.
    cells += 1 + slowed;
    cold += 2 * slowed;
    if (!lit || lit.has(i)) continue;
    dark += 1 - slowed;
    coldDark += 2 * slowed;
  }
  const stay = (cells * UNIT) / column.speed;
  const shots = Math.min(followers(column.count) * column.gap + stay, column.count * stay) / (stats.wait + 1);
  const onIce = cold / cells;
  const plain = blowOf(stats.damage, column.armour, dark / Math.max(1, cells - cold));
  const iced = blowOf((stats.damage * stats.onIce) / 100, column.armour, cold > 0 ? coldDark / cold : 0);
  const each =
    struck(column, stats, attention, seen) * plain * (1 - onIce) +
    struck(column, stats, attention, seen, true) * iced * onIce;
  return shots * each;
}

/** The numbers of a post: those of its form, if it has one. */
const numbersOf = ({ kind, level, form }: Post): TowerLevel =>
  form ? formOf(form.id) : (TOWERS[kind][level] as TowerLevel);

/** A defence, and what one more tower or a raised one would add to it. */
export interface Judge {
  /**
   * The health a defence takes from all that come, or from those of a line, by this sum; for the tests, which hold it
   * against the game.
   */
  readonly harm: (all: readonly Post[], line?: Line) => number;
  readonly gain: (next: Post, instead?: Post) => number;
  /** The health that the card's line of these enemies loses more, by this sum, if one stands there and not another. */
  readonly onLine: (line: Line, next: Post, instead?: Post) => number;
}

/** It gives poison, and nothing else. */
const poisons = (stats: TowerLevel): stats is Shooter & { readonly poison: Poison } =>
  isShooter(stats) && stats.poison !== undefined;

const KINDS = Object.keys(TOWERS);
const NOWHERE: readonly number[] = [];
const MOST_LEVELS = Math.max(...Object.values(TOWERS).map(({ length }) => length));
/** Each level of each kind and each form has a number of its own. */
const numberOf = ({ kind, level, form }: Post): number =>
  form ? KINDS.length * MOST_LEVELS + FORM_IDS.indexOf(form.id) : KINDS.indexOf(kind) * MOST_LEVELS + level;
const NUMBERS = KINDS.length * MOST_LEVELS + FORM_IDS.length;
/** Who of a column gets most of the poison has so much more of it than the middle one, and who gets least so much less. */
const UNEVEN = 0.7;
/** What a tower gives a column that comes alone. */
const ALONE: Attention = { aimed: 1, crowded: 1 };

export function judge(field: Field, posts: readonly Post[], wave: number, ahead: number): Judge {
  const { attentions, level } = field;
  const columns = field.columns.slice(wave, wave + ahead).flat();
  const healthOf = ({ health, count }: Column): number => Math.max(1, (health * level.strength) / 100) * count;
  /** The places on a road where a tower strikes; none for one that only lights. */
  const seenBy = (post: Post, road: number): readonly number[] => {
    const stats = numbersOf(post);
    return isShooter(stats) ? (field.seen(stats.range)[post.at]?.[road] ?? []) : NOWHERE;
  };
  /** What these light of a road, and the keep. */
  const litOn = (road: number, all: readonly Post[]): ReadonlySet<number> => {
    const lit = new Set(field.litByKeep[road]);
    for (const post of all) {
      const light = lightOf(numbersOf(post));
      for (const i of light > 0 ? (field.seen(light)[post.at]?.[road] ?? []) : NOWHERE) lit.add(i);
    }
    return lit;
  };
  /** The same for each road once, and only when somebody walks there by night. */
  const lightFrom = (all: readonly Post[]) => {
    const kept: ReadonlySet<number>[] = [];
    return ({ inNight, road }: Column): LitPlaces => {
      if (!inNight) return undefined;
      kept[road] ??= litOn(road, all);
      return kept[road];
    };
  };
  const nameOf = (column: Column, post: Post): number =>
    (column.index * field.free.length + post.at) * NUMBERS + numberOf(post);

  /** A tower shoots while anybody is before it, and at each column as often as it is there. */
  const attentionOf = (column: Column, post: Post, { range, poison }: Shooter): Attention => {
    if (column.index < 0) return ALONE;
    const name = nameOf(column, post);
    const known = attentions.get(name);
    if (known) return known;
    const pass = passOf(column, seenBy(post, column.road));
    let all = pass.filled;
    let crowd = pass.filled;
    let nobody = 1 - pass.filled;
    for (const other of field.columns[column.wave] ?? []) {
      if (other === column || (poison && other.hold === 0)) continue;
      const seen = seenBy(post, other.road);
      if (seen.length === 0) continue;
      const theirs = passOf(other, seen);
      const asks = together(pass, theirs) * theirs.filled;
      all += asks;
      crowd += asks * (other.road === column.road ? 1 : field.joined(range, post.at, column.road, other.road));
      nobody *= 1 - asks;
    }
    const busy = 1 - nobody;
    const attention = { aimed: busy / all, crowded: (busy * crowd) / (all * pass.filled) };
    attentions.set(name, attention);
    return attention;
  };

  const cools = (post: Post): boolean => {
    const stats = numbersOf(post);
    return isShooter(stats) && stats.slow > 0;
  };
  const iceOn = (column: Column, all: readonly Post[]): number[] => {
    const ice: number[] = [];
    for (const post of all) {
      const stats = numbersOf(post);
      if (!isShooter(stats) || stats.slow === 0) continue;
      const seen = seenBy(post, column.road);
      if (seen.length === 0) continue;
      const cold = chill(column, stats, seen, attentionOf(column, post, stats));
      for (const i of seen) ice[i] = 1 - (1 - (ice[i] ?? 0)) * (1 - cold);
    }
    return ice;
  };
  /** Which part of a column's health a tower takes, by its numbers. */
  const partOf = (column: Column, post: Post, ice: readonly number[], lit: LitPlaces): number => {
    const stats = numbersOf(post);
    const seen = seenBy(post, column.road);
    if (!isShooter(stats) || stats.poison || seen.length === 0) return 0;
    const times = stats.slow > 0 ? 1 : (post.form?.times?.[column.line] ?? 1);
    return (times * taken(column, stats, seen, ice, lit, attentionOf(column, post, stats))) / healthOf(column);
  };
  /**
   * And which part all take together that poison: it is never twice in one enemy, so they count for no longer than one
   * walks before them, and for as long as it works after that.
   */
  const byPoison = (column: Column, all: readonly Post[], ice: readonly number[], lit: LitPlaces): number => {
    const places = new Set<number>();
    const total = { steps: 0, health: 0, lasts: 0 };
    for (const post of all) {
      const stats = numbersOf(post);
      const seen = seenBy(post, column.road);
      if (!poisons(stats) || seen.length === 0 || column.hold === 0) continue;
      const own = healthOf(column) / column.count;
      const end = field.level.map.roads[column.road]?.cells.length ?? 0;
      const given = dosing(column, stats, seen, ice, lit, attentionOf(column, post, stats), own, end);
      total.steps += given.steps;
      total.health += given.steps * given.each;
      total.lasts = Math.max(total.lasts, given.lasts);
      for (const i of seen) places.add(i);
    }
    if (total.steps === 0) return 0;
    const walks = [...places].reduce((sum, i) => sum + ((1 + (ice[i] ?? 0)) * UNIT) / column.speed, 0);
    const part = Math.min(1, (column.count * (walks + total.lasts)) / total.steps);
    return (part * total.health) / healthOf(column);
  };
  const byNumbers = (column: Column, all: readonly Post[], ice: readonly number[], lit: LitPlaces) =>
    all.reduce((sum, post) => sum + partOf(column, post, ice, lit), byPoison(column, all, ice, lit));
  const sumOf = (column: Column, all: readonly Post[], ice: readonly number[], lit: LitPlaces) => {
    const plain = byNumbers(column, all, ice, lit);
    if (!all.some(({ form }) => form)) return plain;
    // What a form of frost does more it does through the others as well: they strike those who stand, or are brittle.
    return all.reduce((sum, post) => {
      const times = post.form?.times?.[column.line] ?? 1;
      if (times === 1 || !cools(post)) return sum;
      const rest = all.filter((other) => other !== post);
      return sum + (times - 1) * (plain - byNumbers(column, rest, iceOn(column, rest), lit));
    }, plain);
  };
  /**
   * How much of a column does not get through. Who strikes fells them one after the other, and poison makes them all
   * weaker, some by more than others (`UNEVEN`). So half of their health taken by poison stops nobody, and yet spares
   * the others half of their work.
   */
  const stopped = (column: Column, all: readonly Post[], ice: readonly number[], lit: LitPlaces): number => {
    const sum = sumOf(column, all, ice, lit);
    const poisoned = byPoison(column, all, ice, lit);
    if (poisoned === 0) return sum;
    const struck = sum - poisoned;
    const [least, most] = [poisoned * (1 - UNEVEN), poisoned * (1 + UNEVEN)];
    const felled = Math.max(0, Math.min(1, (most - 1) / (most - least)));
    // What is left of each that poison does not fell, and of all of them.
    const each = most <= 1 ? 1 - poisoned : Math.max(0, 1 - least) / 2;
    const rest = (1 - felled) * each;
    return struck < rest ? felled + struck / each : 1 + struck - rest + Math.max(0, least - 1);
  };
  // The more of a column is stopped already, the less one more tower adds.
  const worth = (column: Column, sum: number) => (column.harm * sum) / (1 + sum);

  const litNow = lightFrom(posts);
  const now = columns.map((column) => {
    const ice = iceOn(column, posts);
    const lit = litNow(column);
    return { column, ice, lit, sum: stopped(column, posts, ice, lit) };
  });
  return {
    harm(all, line) {
      const litThen = lightFrom(all);
      return columns
        .filter((column) => !line || column.line === line)
        .reduce((harm, column) => harm + sumOf(column, all, iceOn(column, all), litThen(column)) * healthOf(column), 0);
    },
    gain(next, instead) {
      const all = [...posts.filter((post) => post !== instead), next];
      const isCold = cools(next);
      // So it is where somebody poisons.
      const isShared = [next, ...posts].some((post) => poisons(numbersOf(post)));
      // Who lights changes what all the others do there.
      const lights = !isShooter(numbersOf(next)) || (instead !== undefined && !isShooter(numbersOf(instead)));
      const litThen = lights ? lightFrom(all) : litNow;
      return now.reduce((gain, { column, ice, lit, sum }) => {
        const relit = lights && column.inNight;
        if (!relit && seenBy(next, column.road).length === 0) return gain;
        const after =
          isCold || relit || isShared
            ? stopped(column, all, isCold ? iceOn(column, all) : ice, litThen(column))
            : sum + partOf(column, next, ice, lit) - (instead ? partOf(column, instead, ice, lit) : 0);
        return gain + worth(column, after) - worth(column, sum);
      }, 0);
    },
    onLine(line, next, instead) {
      const { enemy, count, apart } = LINES[line];
      const { armour, hold, speed } = ENEMIES[enemy];
      const roads = field.level.map.roads.map((_, road) => road);
      // As the card does, on the road one sees most of.
      const road = roads.reduce((best, one) => (seenBy(next, one).length > seenBy(next, best).length ? one : best));
      const column: Column = {
        ...{ index: -1, wave, road, after: 0, count, gap: apart / speed, speed, armour, hold, line },
        ...{ health: 100, harm: 0, apart: apart / UNIT, inNight: isNight(level.look, wave + 1) },
      };
      const rest = posts.filter((post) => post !== instead);
      const lit = litNow(column);
      const of = (all: readonly Post[]) => sumOf(column, all, iceOn(column, all), lit);
      return (of([...rest, next]) - of(rest)) * healthOf(column);
    },
  };
}
