// What a choice is worth, by the tables of content/ alone: how much of the coming waves a defence would stop, and how
// much more it would with one tower more, or one raised. A rough sum on purpose, as a person makes it in the head: it
// knows how much road a tower sees, how close the enemies walk, armour and ice. It does not play the game ahead.
import { ENEMIES, TOWERS, type TowerKind, type TowerLevel } from '../content/units.ts';
import { hexKey, lengthSquared, UNIT } from '../rules/hex.ts';
import type { Level } from '../rules/level.ts';
import { withStrength } from './strength.ts';

export interface Post {
  /** The cell, as a place in the field's `free`. */
  readonly at: number;
  readonly kind: TowerKind;
  readonly level: number;
}

/**
 * A level as a player sees it: the cells a tower may stand on, which cells of which road one sees from there, and who
 * will come. It is looked at once; how strong the enemies are changes none of it (fieldAt).
 */
export interface Field {
  readonly level: Level;
  readonly free: readonly { readonly q: number; readonly r: number }[];
  readonly placeOf: ReadonlyMap<string, number>;
  /** For a reach: for each free cell, for each road, the places on that road within it. */
  readonly seen: (range: number) => readonly (readonly (readonly number[])[])[];
  /** Which part of what a cell sees of one road, at a reach, is also a part of another: they have joined there. */
  readonly joined: (range: number, at: number, road: number, other: number) => number;
  /** Who comes, by wave. */
  readonly columns: readonly (readonly Column[])[];
  /** What a tower and a column have to do with each other, whatever else is built. */
  readonly attentions: Map<number, Attention>;
}

/** The same field with its enemies made stronger or weaker. */
export const fieldAt = (field: Field, strength: number): Field => ({
  ...field,
  level: withStrength(field.level, strength),
});

export function fieldOf(level: Level): Field {
  const { cells, roads } = level.map;
  const free = cells.filter((cell) => cell.ground === 'grass').map(({ q, r }) => ({ q, r }));
  const kept = new Map<number, readonly (readonly (readonly number[])[])[]>();
  const seen = (range: number) => {
    const known = kept.get(range);
    if (known) return known;
    const most = range * range;
    const fresh = free.map(({ q, r }) =>
      roads.map((road) =>
        road.cells.flatMap((cell, i) => (lengthSquared((cell.q - q) * UNIT, (cell.r - r) * UNIT) <= most ? [i] : [])),
      ),
    );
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
  return { level, free, placeOf, seen, joined, columns: columnsOf(level), attentions: new Map() };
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
  /** Health of one of them in a level of strength 100. */
  readonly health: number;
  /** Lives lost if all of them get through. */
  readonly harm: number;
  /** Cells between two of them. */
  readonly apart: number;
}

function columnsOf({ waves, map }: Level): Column[][] {
  let index = 0;
  return waves.map(({ groups, health }, wave) =>
    groups.flatMap(({ enemy, count, gap, after, gate }) => {
      const roads = map.gates[gate]?.roads ?? [];
      const { speed, armour, hold, harm, health: own } = ENEMIES[enemy];
      const share = count / roads.length;
      return roads.map((road) => ({
        index: index++,
        wave,
        road,
        after,
        count: share,
        gap: gap * roads.length,
        speed,
        armour,
        hold,
        health: (own * health) / 100,
        harm: share * harm,
        apart: (gap * roads.length * speed) / UNIT,
      }));
    }),
  );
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

/** How many of a column one shot of a tower strikes, on average. What falls on a place misses who has left it. */
function struck(column: Column, { splash, flight }: TowerLevel, { aimed, crowded }: Attention, slowed = false): number {
  const ran = (slowed ? column.speed / 2 : column.speed) * flight;
  return (splash === 0 || ran <= splash ? aimed : 0) + crowded * beside(column, splash, slowed);
}

/** Which part of the time one of the column walks slowly while this tower sees it. */
function chill(column: Column, stats: TowerLevel, seen: readonly number[], attention: Attention): number {
  if (stats.slow === 0 || seen.length === 0) return 0;
  const inReach = Math.max(1, Math.min(column.count, seen.length / Math.max(0.2, column.apart)));
  const held = (stats.slow * column.hold) / 100;
  return Math.min(1, (held * struck(column, stats, attention)) / ((stats.wait + 1) * inReach));
}

/** How much health a tower takes from a column. `ice` is by place on the road. */
function taken(
  column: Column,
  stats: TowerLevel,
  seen: readonly number[],
  ice: readonly number[],
  attention: Attention,
): number {
  let cells = 0;
  let cold = 0;
  for (const i of seen) {
    const slowed = ice[i] ?? 0;
    // At half the speed they stay twice as long.
    cells += 1 + slowed;
    cold += 2 * slowed;
  }
  const stay = (cells * UNIT) / column.speed;
  const shots = Math.min(followers(column.count) * column.gap + stay, column.count * stay) / (stats.wait + 1);
  const onIce = cold / cells;
  const plain = Math.max(1, stats.damage - column.armour);
  const iced = Math.max(1, (stats.damage * stats.onIce) / 100 - column.armour);
  const each =
    struck(column, stats, attention) * plain * (1 - onIce) + struck(column, stats, attention, true) * iced * onIce;
  return shots * each;
}

const statsOf = (kind: TowerKind, level: number): TowerLevel => TOWERS[kind][level] as TowerLevel;

/** A defence, and what one more tower or a raised one would add to it. */
export interface Judge {
  /** The health a defence takes from all that come, by this sum; for the tests, which hold it against the game. */
  readonly harm: (all: readonly Post[]) => number;
  readonly gain: (next: Post, instead?: Post) => number;
}

const KINDS = Object.keys(TOWERS);
const MOST_LEVELS = Math.max(...Object.values(TOWERS).map(({ length }) => length));

export function judge(field: Field, posts: readonly Post[], wave: number, ahead: number): Judge {
  const { attentions, level } = field;
  const columns = field.columns.slice(wave, wave + ahead).flat();
  const healthOf = ({ health, count }: Column): number => Math.max(1, (health * level.strength) / 100) * count;
  const seenBy = ({ at, kind, level }: Post, road: number): readonly number[] =>
    field.seen(statsOf(kind, level).range)[at]?.[road] ?? [];
  const nameOf = (column: Column, { at, kind, level }: Post): number =>
    ((column.index * field.free.length + at) * KINDS.length + KINDS.indexOf(kind)) * MOST_LEVELS + level;

  /** A tower shoots while anybody is before it, and at each column as often as it is there. */
  const attentionOf = (column: Column, post: Post): Attention => {
    const name = nameOf(column, post);
    const known = attentions.get(name);
    if (known) return known;
    const { range } = statsOf(post.kind, post.level);
    const pass = passOf(column, seenBy(post, column.road));
    let all = pass.filled;
    let crowd = pass.filled;
    let nobody = 1 - pass.filled;
    for (const other of field.columns[column.wave] ?? []) {
      if (other === column) continue;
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

  const iceOn = (column: Column, all: readonly Post[]): number[] => {
    const ice: number[] = [];
    for (const post of all) {
      const stats = statsOf(post.kind, post.level);
      const seen = stats.slow > 0 ? seenBy(post, column.road) : [];
      if (seen.length === 0) continue;
      const cold = chill(column, stats, seen, attentionOf(column, post));
      for (const i of seen) ice[i] = 1 - (1 - (ice[i] ?? 0)) * (1 - cold);
    }
    return ice;
  };
  /** Which part of a column's health a tower takes. */
  const partOf = (column: Column, post: Post, ice: readonly number[]): number => {
    const seen = seenBy(post, column.road);
    if (seen.length === 0) return 0;
    return taken(column, statsOf(post.kind, post.level), seen, ice, attentionOf(column, post)) / healthOf(column);
  };
  const sumOf = (column: Column, all: readonly Post[], ice: readonly number[]) =>
    all.reduce((sum, post) => sum + partOf(column, post, ice), 0);
  // The more of a column is stopped already, the less one more tower adds.
  const worth = (column: Column, sum: number) => (column.harm * sum) / (1 + sum);

  const now = columns.map((column) => {
    const ice = iceOn(column, posts);
    return { column, ice, sum: sumOf(column, posts, ice) };
  });
  return {
    harm: (all) =>
      columns.reduce((harm, column) => harm + sumOf(column, all, iceOn(column, all)) * healthOf(column), 0),
    gain(next, instead) {
      const all = [...posts.filter((post) => post !== instead), next];
      const cools = statsOf(next.kind, next.level).slow > 0;
      return now.reduce((gain, { column, ice, sum }) => {
        if (seenBy(next, column.road).length === 0) return gain;
        const after = cools
          ? sumOf(column, all, iceOn(column, all))
          : sum + partOf(column, next, ice) - (instead ? partOf(column, instead, ice) : 0);
        return gain + worth(column, after) - worth(column, sum);
      }, 0);
    },
  };
}
