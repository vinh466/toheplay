// The rules of Thủ Thành: a pure, fixed-step machine. It knows no map and no wave by name: it is given a level. The
// same level and the same commands at the same steps give the same game on every engine; whole numbers only, no time, no randomness, no DOM. A player is an index from the start,
// so two or three can share a map later with nothing here changed (ADR-0014, decision 7).
import {
  ENEMIES,
  type EnemyKind,
  isBoss,
  isShooterKind,
  SELL_PERCENT,
  type Shooter,
  type ShooterKind,
  TOWERS,
  type TowerKind,
  type TowerLevel,
} from '../content/units.ts';
import { act, paceOf } from './deeds.ts';
import { type Hex, hexKey, lengthSquared, sameHex, UNIT } from './hex.ts';
import type { Level } from './level.ts';
import { cellOn, inTheDark, isNight, litBy } from './light.ts';
import { type GameMap, type Road, roadPoint } from './map.ts';
import {
  newTally,
  noteBuilt,
  noteFree,
  noteHeld,
  noteHit,
  noteIce,
  noteSold,
  noteThrough,
  noteWave,
  type Tally,
} from './tally.ts';

export type Phase = 'ready' | 'wave' | 'won' | 'lost';

export type Tower = {
  readonly q: number;
  readonly r: number;
  readonly kind: TowerKind;
  readonly player: number;
  /** 0 to 2. */
  level: number;
  /** Everything paid for it. */
  spent: number;
  /** Steps until it may shoot; 0 for one that never does. */
  cooldown: number;
};

export type Foe = {
  readonly id: number;
  readonly kind: EnemyKind;
  /** The road it walks, as a place in the map's `roads`. */
  readonly road: number;
  readonly maxHealth: number;
  health: number;
  /** How far it is along its road, in fixed point. */
  distance: number;
  /** How far the last step took it: the view draws between two steps. */
  moved: number;
  /** Steps left at half speed. */
  slow: number;
  /** How often it did its deed. Only a boss has one, and only once it did. */
  done?: number;
};

export type Shot = {
  readonly kind: ShooterKind;
  readonly level: number;
  readonly player: number;
  readonly from: Hex;
  readonly target: number;
  /**
   * Where it lands, in fixed point. One that hits a group falls where its target stood when it was fired, so who is fast
   * enough has left; any other follows its target, and lands where that was last seen.
   */
  at: Hex;
  readonly fired: number;
  readonly lands: number;
};

export type State = {
  /** The level's id. */
  readonly level: string;
  step: number;
  phase: Phase;
  lives: number;
  /** Each player's gold. */
  gold: number[];
  /** Waves started so far. */
  wave: number;
  /** The step the wave under way started. */
  waveStep: number;
  nextId: number;
  /** Another list whenever one is built, raised or sold, and only then: what they light is kept by it (light.ts). */
  towers: Tower[];
  foes: Foe[];
  shots: Shot[];
  /** Who did what. Written here, never read; a machine that plays thousands of games does without. */
  readonly tally?: Tally;
};

export type Command =
  | {
      readonly type: 'build';
      readonly player: number;
      readonly q: number;
      readonly r: number;
      readonly kind: TowerKind;
    }
  | { readonly type: 'upgrade' | 'sell'; readonly player: number; readonly q: number; readonly r: number }
  | { readonly type: 'wave'; readonly player: number };

/** What a step did, for the view and the sound. Never part of the state. */
export type GameEvent =
  /** The tower on `from` fired. */
  | { readonly type: 'shot'; readonly kind: ShooterKind; readonly from: Hex }
  /** A shot came down, on somebody or not. */
  | { readonly type: 'landed'; readonly kind: ShooterKind; readonly at: Hex; readonly splash: number }
  /** An enemy was struck, one event for each; `kind`, `from` and `player` are the tower's. */
  | {
      readonly type: 'hit';
      readonly kind: ShooterKind;
      readonly from: Hex;
      readonly player: number;
      readonly id: number;
      readonly enemy: EnemyKind;
      readonly at: Hex;
      /** The health it cost, never more than was left. */
      readonly took: number;
      /** The part of `took` that would not have been without ice: the frost tower's, not the shooter's. */
      readonly added: number;
      /** It fell. */
      readonly isFall: boolean;
      /** It wore ice, and the blow was the harder for it. */
      readonly brokeIce: boolean;
      /** Its armour took more than half. */
      readonly isBlunted: boolean;
      /** It stood in the dark, which took its part. */
      readonly isDark: boolean;
    }
  | { readonly type: 'kill'; readonly id: number; readonly kind: EnemyKind; readonly at: Hex }
  | { readonly type: 'leak'; readonly kind: EnemyKind }
  /** A boss came through its gate, or did its deed. */
  | { readonly type: 'came' | 'deed'; readonly id: number; readonly kind: EnemyKind; readonly at: Hex }
  | { readonly type: 'wave-cleared' | 'won' | 'lost' };

export function newGame(level: Level, players = 1, isTallied = true): State {
  return {
    level: level.id,
    step: 0,
    phase: 'ready',
    lives: level.lives,
    gold: Array.from({ length: players }, () => level.gold),
    wave: 0,
    waveStep: 0,
    nextId: 1,
    towers: [],
    foes: [],
    shots: [],
    ...(isTallied && { tally: newTally() }),
  };
}

export const towerAt = (state: State, hex: Hex): Tower | undefined => state.towers.find((tower) => sameHex(tower, hex));
export const levelOf = (tower: Tower): TowerLevel => TOWERS[tower.kind][tower.level] as TowerLevel;
export const upgradeCost = (tower: Tower): number | undefined => TOWERS[tower.kind][tower.level + 1]?.cost;
export const sellValue = (tower: Tower): number => Math.floor((tower.spent * SELL_PERCENT) / 100);

/** Whether a command would be taken now. The buttons and the rules ask the same question. */
export function allowed(level: Level, state: State, command: Command): boolean {
  const gold = state.gold[command.player];
  if (gold === undefined || state.phase === 'won' || state.phase === 'lost') return false;
  if (command.type === 'wave') return state.phase === 'ready' && state.wave < level.waves.length;
  const tower = towerAt(state, command);
  if (command.type === 'build') {
    const cost = level.towers.includes(command.kind) ? TOWERS[command.kind][0]?.cost : undefined;
    return cost !== undefined && !tower && level.map.byKey.get(hexKey(command))?.ground === 'grass' && gold >= cost;
  }
  if (!tower || tower.player !== command.player) return false;
  if (command.type === 'sell') return true;
  const cost = upgradeCost(tower);
  return cost !== undefined && gold >= cost;
}

/** Applies a command to the state; says whether it was taken. */
export function command(level: Level, state: State, order: Command): boolean {
  if (!allowed(level, state, order)) return false;
  const pay = (amount: number) => {
    state.gold[order.player] = (state.gold[order.player] as number) - amount;
  };
  if (order.type === 'wave') {
    state.phase = 'wave';
    state.wave += 1;
    state.waveStep = state.step;
    noteWave(state);
    return true;
  }
  if (order.type === 'build') {
    const cost = (TOWERS[order.kind][0] as TowerLevel).cost;
    pay(cost);
    const { q, r, kind, player } = order;
    state.towers = [...state.towers, { q, r, kind, player, level: 0, spent: cost, cooldown: 0 }];
    noteBuilt(state, order);
    return true;
  }
  const tower = towerAt(state, order) as Tower;
  if (order.type === 'sell') {
    pay(-sellValue(tower));
    state.towers = state.towers.filter((other) => other !== tower);
    noteSold(state, tower);
    return true;
  }
  const cost = upgradeCost(tower) as number;
  pay(cost);
  tower.level += 1;
  tower.spent += cost;
  state.towers = [...state.towers];
  return true;
}

/** Moves the game on by one step, a twentieth of a second. Changes `state`; returns what happened. */
export function step(level: Level, state: State): GameEvent[] {
  const { map } = level;
  const events: GameEvent[] = [];
  if (state.phase === 'won' || state.phase === 'lost') return events;
  if (state.phase === 'wave') spawn(level, state, events);
  walk(map, state, events);
  land(level, state, events);
  bestir(level, state, events);
  shoot(map, state, events);
  state.step += 1;
  settle(level, state, events);
  return events;
}

/** The steps from a wave's start to its last enemy. */
export const waveLength = (level: Level, wave: number): number =>
  Math.max(...(level.waves[wave - 1]?.groups ?? []).map((group) => group.after + (group.count - 1) * group.gap));

/** An enemy's health in a wave, counted from 1. At least 1: without health it would be gone before anyone struck it. */
export const healthOf = ({ waves, strength }: Level, wave: number, kind: EnemyKind): number =>
  Math.max(1, Math.floor((ENEMIES[kind].health * (waves[wave - 1]?.health ?? 100) * strength) / 10_000));

/** One more enemy, as it begins: at its gate, or wherever on its road it comes out of another. */
function join(level: Level, state: State, kind: EnemyKind, road: number, distance = 0): Foe {
  const health = healthOf(level, state.wave, kind);
  const foe: Foe = { id: state.nextId, kind, road, maxHealth: health, health, distance, moved: 0, slow: 0 };
  state.foes.push(foe);
  state.nextId += 1;
  return foe;
}

function spawn(level: Level, state: State, events: GameEvent[]): void {
  const wave = level.waves[state.wave - 1];
  const since = state.step - state.waveStep;
  for (const { enemy, count, gap, after, gate } of wave?.groups ?? []) {
    const passed = since - after;
    if (passed < 0 || passed % gap !== 0 || passed / gap >= count) continue;
    // Where a gate has several roads, the enemies of a group take them in turn: no chance, so every phone agrees.
    const roads = level.map.gates[gate]?.roads ?? [];
    const road = roads[(passed / gap) % roads.length] as number;
    const foe = join(level, state, enemy, road);
    if (isBoss(enemy)) events.push({ type: 'came', id: foe.id, kind: enemy, at: placeOf(level.map, foe) });
  }
}

function walk(map: GameMap, state: State, events: GameEvent[]): void {
  for (const foe of state.foes) {
    const pace = paceOf(foe);
    foe.moved = foe.slow > 0 ? pace >> 1 : pace;
    foe.distance += foe.moved;
    if (foe.slow === 0) continue;
    noteHeld(state, foe);
    foe.slow -= 1;
    if (foe.slow === 0) noteFree(state, foe);
  }
  state.foes = state.foes.filter((foe) => {
    if (foe.distance < roadOf(map, foe).length) return true;
    state.lives = Math.max(0, state.lives - ENEMIES[foe.kind].harm);
    noteThrough(state, foe);
    noteFree(state, foe);
    events.push({ type: 'leak', kind: foe.kind });
    return false;
  });
}

const roadOf = (map: GameMap, foe: Foe): Road => map.roads[foe.road] as Road;
/** Where an enemy is, in fixed point. */
const placeOf = (map: GameMap, foe: Foe): Hex => roadPoint(roadOf(map, foe), foe.distance);

const near = (a: Hex, b: Hex, reach: number): boolean => lengthSquared(a.q - b.q, a.r - b.r) <= reach * reach;

function land({ map, look }: Level, state: State, events: GameEvent[]): void {
  if (state.shots.length === 0) return;
  // By day and at dusk all of it is lit.
  const lit = isNight(look, state.wave) ? litBy(map, state.towers) : undefined;
  const byId = new Map(state.foes.map((foe) => [foe.id, foe]));
  for (const shot of state.shots) {
    const target = byId.get(shot.target);
    const level = TOWERS[shot.kind][shot.level] as Shooter;
    if (level.splash === 0 && target && target.health > 0) shot.at = placeOf(map, target);
    if (shot.lands > state.step) continue;
    events.push({ type: 'landed', kind: shot.kind, at: shot.at, splash: level.splash });
    const hit =
      level.splash > 0
        ? state.foes.filter((foe) => near(placeOf(map, foe), shot.at, level.splash))
        : target
          ? [target]
          : [];
    for (const foe of hit) {
      if (foe.health <= 0) continue;
      // Where it stands now counts, not where it was aimed at.
      const isDark = lit !== undefined && !lit.has(hexKey(cellOn(roadOf(map, foe), foe.distance)));
      const seen = (damage: number) => (isDark ? inTheDark(damage) : damage);
      // Ice first, then the light, then armour: what breaks ice is worth most against those who wear plate.
      const plain = seen(level.damage);
      const damage = foe.slow > 0 ? seen(Math.floor((level.damage * level.onIce) / 100)) : plain;
      const { armour } = ENEMIES[foe.kind];
      const at = placeOf(map, foe);
      const took = Math.min(foe.health, Math.max(1, damage - armour));
      const added = Math.max(0, took - Math.max(1, plain - armour));
      foe.health -= Math.max(1, damage - armour);
      noteHit(state, shot, foe, took, added);
      const [brokeIce, isBlunted, isFall] = [damage > plain, 2 * armour > damage, foe.health <= 0];
      const [{ kind, from, player }, { id, kind: enemy }] = [shot, foe];
      events.push({ type: 'hit', kind, from, player, id, enemy, at, took, added, brokeIce, isBlunted, isDark, isFall });
      const slow = Math.floor((level.slow * ENEMIES[foe.kind].hold) / 100);
      if (slow > foe.slow) noteIce(state, shot, foe);
      foe.slow = Math.max(foe.slow, slow);
      if (foe.health > 0) continue;
      noteFree(state, foe);
      state.gold[shot.player] = (state.gold[shot.player] ?? 0) + ENEMIES[foe.kind].gold;
      events.push({ type: 'kill', id: foe.id, kind: foe.kind, at });
    }
  }
  state.shots = state.shots.filter((shot) => shot.lands > state.step);
}

/** Bosses do their deeds: who fell in this step still does its last, and then the fallen go. */
function bestir(level: Level, state: State, events: GameEvent[]): void {
  const { map } = level;
  for (const foe of [...state.foes]) {
    // Nobody comes out before the gate, nor in the keep.
    const last = roadOf(map, foe).length - 1;
    const times = act(foe, (kind, road, distance) => {
      join(level, state, kind, road, Math.min(Math.max(0, distance), last));
    });
    for (let i = 0; i < times; i++) events.push({ type: 'deed', id: foe.id, kind: foe.kind, at: placeOf(map, foe) });
  }
  state.foes = state.foes.filter((foe) => foe.health > 0);
}

/** Whether frost would change how this one walks. */
const holds = (foe: Foe): boolean => foe.slow === 0 && ENEMIES[foe.kind].hold > 0;

function shoot(map: GameMap, state: State, events: GameEvent[]): void {
  if (state.foes.length === 0) {
    for (const tower of state.towers) if (tower.cooldown > 0) tower.cooldown -= 1;
    return;
  }
  const places = state.foes.map((foe) => ({
    foe,
    at: placeOf(map, foe),
    // Roads differ in length, so who is nearest to the keep is counted from the keep.
    left: roadOf(map, foe).length - foe.distance,
  }));
  for (const tower of state.towers) {
    if (tower.cooldown > 0) {
      tower.cooldown -= 1;
      continue;
    }
    const { kind } = tower;
    if (!isShooterKind(kind)) continue;
    const level = TOWERS[kind][tower.level] as Shooter;
    const from = { q: tower.q * UNIT, r: tower.r * UNIT };
    // The one nearest to the keep; frost first takes one that still walks at full speed and that it can hold.
    let best: (typeof places)[number] | undefined;
    for (const place of places) {
      if (!near(place.at, from, level.range)) continue;
      const fresh = kind === 'frost' && holds(place.foe);
      const bestFresh = kind === 'frost' && best !== undefined && holds(best.foe);
      if (!best || (fresh && !bestFresh) || (fresh === bestFresh && place.left < best.left)) best = place;
    }
    if (!best) continue;
    tower.cooldown = level.wait;
    state.shots.push({
      kind,
      level: tower.level,
      player: tower.player,
      from: { q: tower.q, r: tower.r },
      target: best.foe.id,
      at: best.at,
      fired: state.step,
      lands: state.step + level.flight,
    });
    events.push({ type: 'shot', kind, from: { q: tower.q, r: tower.r } });
  }
}

function settle(level: Level, state: State, events: GameEvent[]): void {
  if (state.lives === 0) {
    state.phase = 'lost';
    events.push({ type: 'lost' });
    return;
  }
  if (state.phase !== 'wave' || state.foes.length > 0) return;
  if (state.step - state.waveStep <= waveLength(level, state.wave)) return;
  state.shots = [];
  if (state.wave === level.waves.length) {
    state.phase = 'won';
    events.push({ type: 'won' });
    return;
  }
  state.phase = 'ready';
  const reward = level.waves[state.wave - 1]?.reward ?? 0;
  state.gold = state.gold.map((gold) => gold + reward);
  events.push({ type: 'wave-cleared' });
}

/** A fingerprint of a state (FNV-1a over its JSON): two machines that played the same game have the same one. */
export function fingerprint(state: State): number {
  let hash = 0x811c9dc5;
  const text = JSON.stringify(state);
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return hash;
}
