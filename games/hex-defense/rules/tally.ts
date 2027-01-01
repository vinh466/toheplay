// Who did what: for each wave and player, and for each tower. It is part of the state, so a save keeps it and all phones
// agree on it. The step only writes it: every function of the step's returns nothing, so nothing in a game can hang on a
// figure, and a game without a tally is step for step the same (test/tally.test.ts). Whole numbers only.
import type { EnemyKind, TowerKind } from '../content/units.ts';
import type { Foe, Shot, State } from './game.ts';
import { type Hex, hexKey, sameHex } from './hex.ts';

/** What one player's towers did in one wave. */
export type Deeds = {
  /** Health taken, by the kind of tower. What a blow gained because its target walked in frost is the frost's. */
  dealt: Partial<Record<TowerKind, number>>;
  felled: number;
  /** How long the enemies were held, in half steps: a step at half speed is one. */
  held: number;
  /** The part of `dealt` that frost gave to the blows of other towers. */
  added: number;
};

export type WaveBook = {
  /** Who reached the keep. */
  through: Partial<Record<EnemyKind, number>>;
  /** By the player's index. */
  players: Deeds[];
};

/** What one tower did since it stands. */
export type Work = {
  /** Health taken in the last wave, or in the one under way. */
  wave: number;
  all: number;
  felled: number;
  /** As in `Deeds`; only for a tower that holds. */
  held?: number;
  added?: number;
  /** It was built while a shot of the one before it on this cell was in the air or still at work: that is not its own. */
  since?: number;
};

/** Whose a blow is: a shot's, or of what a shot left: a fire's or a poison's. */
export type Whose = Pick<Shot, 'kind' | 'player' | 'from' | 'fired'>;

/** Whose ice an enemy wears: the kind, the player, and the tower's cell unless it was sold. */
export type Ice = readonly [kind: TowerKind, player: number, tower?: string];

export type Tally = {
  /** One for each wave that was started. */
  waves: WaveBook[];
  /** By `hexKey`. */
  towers: Record<string, Work>;
  /** By the enemy's id, for as long as it is slow. */
  ice: Record<string, Ice>;
};

export const newTally = (): Tally => ({ waves: [], towers: {}, ice: {} });

/** Who reached the keep in the whole game. */
export function gotThrough({ waves }: Tally): Partial<Record<EnemyKind, number>> {
  const all: Partial<Record<EnemyKind, number>> = {};
  for (const { through } of waves) {
    for (const [kind, count] of Object.entries(through) as [EnemyKind, number][]) all[kind] = (all[kind] ?? 0) + count;
  }
  return all;
}

/** The book of the wave under way. */
function bookOf(tally: Tally, { wave, gold }: State): WaveBook {
  const at = Math.max(0, wave - 1);
  while (tally.waves.length <= at)
    tally.waves.push({ through: {}, players: gold.map(() => ({ dealt: {}, felled: 0, held: 0, added: 0 })) });
  return tally.waves[at] as WaveBook;
}
const deedsOf = (tally: Tally, state: State, player: number): Deeds => bookOf(tally, state).players[player] as Deeds;
/** The line of the tower that fired, if that one still stands. */
function workOf({ towers }: Tally, { from, fired }: Whose): Work | undefined {
  const work = towers[hexKey(from)];
  return work && fired >= (work.since ?? 0) ? work : undefined;
}

export function noteWave(state: State): void {
  const { tally } = state;
  if (!tally) return;
  bookOf(tally, state);
  for (const work of Object.values(tally.towers)) work.wave = 0;
}

export function noteBuilt({ tally, shots, fires = [], foes, step }: State, cell: Hex): void {
  if (!tally) return;
  const work: Work = { wave: 0, all: 0, felled: 0 };
  // What the tower that stood here before has in the air, burning on the road or working in an enemy is not its work.
  const left = [...shots, ...fires, ...foes.flatMap(({ poison }) => poison ?? [])];
  if (left.some(({ from }) => sameHex(from, cell))) work.since = step;
  tally.towers[hexKey(cell)] = work;
}

/** Its line goes with it. What it did stays in the books, and what its ice still does comes to them. */
export function noteSold({ tally }: State, cell: Hex): void {
  if (!tally) return;
  const key = hexKey(cell);
  delete tally.towers[key];
  for (const [id, [kind, player, tower]] of Object.entries(tally.ice))
    if (tower === key) tally.ice[id] = [kind, player];
}

/** An enemy walks this step at half speed, or stands still, which is two half steps. */
export function noteHeld(state: State, foe: Foe, by: number): void {
  const { tally } = state;
  const ice = tally?.ice[foe.id];
  if (!tally || !ice) return;
  // By its places and not taken apart: this is asked for every enemy on ice at every step.
  deedsOf(tally, state, ice[1]).held += by;
  const work = ice[2] === undefined ? undefined : tally.towers[ice[2]];
  if (work) work.held = (work.held ?? 0) + by;
}

/** An enemy wears no ice any more: it walks freely, or is gone. */
export function noteFree({ tally }: State, { id }: Foe): void {
  if (tally?.ice[id]) delete tally.ice[id];
}

/** An enemy is held longer than it was or in ice that is more brittle, and by this shot. */
export function noteIce({ tally }: State, shot: Whose, { id }: Foe): void {
  if (!tally) return;
  const { kind, player, from } = shot;
  tally.ice[id] = workOf(tally, shot) ? [kind, player, hexKey(from)] : [kind, player];
}

export function noteThrough(state: State, { kind }: Foe): void {
  if (!state.tally) return;
  const { through } = bookOf(state.tally, state);
  through[kind] = (through[kind] ?? 0) + 1;
}

/** A blow: `took` is the health it cost, and `added` the part of it that only the ice made possible. */
export function noteHit(state: State, shot: Whose, foe: Foe, took: number, added: number): void {
  const { tally } = state;
  if (!tally) return;
  const deal = (kind: TowerKind, player: number, tower: Work | undefined, health: number) => {
    const { dealt } = deedsOf(tally, state, player);
    dealt[kind] = (dealt[kind] ?? 0) + health;
    if (!tower) return;
    tower.wave += health;
    tower.all += health;
  };
  const ice = added > 0 ? tally.ice[foe.id] : undefined;
  const shooter = workOf(tally, shot);
  deal(shot.kind, shot.player, shooter, ice ? took - added : took);
  if (ice) {
    const [kind, player, cell] = ice;
    const holder = cell === undefined ? undefined : tally.towers[cell];
    deal(kind, player, holder, added);
    deedsOf(tally, state, player).added += added;
    if (holder) holder.added = (holder.added ?? 0) + added;
  }
  if (foe.health > 0) return;
  deedsOf(tally, state, shot.player).felled += 1;
  if (shooter) shooter.felled += 1;
}
