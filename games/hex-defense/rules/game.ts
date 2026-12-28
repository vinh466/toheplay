// The rules of Thủ Thành: a pure, fixed-step machine. The same map and the same commands at the same steps give the
// same game on every engine; whole numbers only, no time, no randomness, no DOM. A player is an index from the start,
// so two or three can share a map later with nothing here changed (ADR-0014, decision 7).
import {
  ENEMIES,
  type EnemyKind,
  SELL_PERCENT,
  START_GOLD,
  START_LIVES,
  TOWERS,
  type TowerKind,
  type TowerLevel,
  WAVES,
} from '../content/units.ts';
import { type Hex, hexKey, lengthSquared, sameHex, UNIT } from './hex.ts';
import { type GameMap, roadPoint } from './map.ts';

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
  /** Steps until it may shoot. */
  cooldown: number;
};

export type Foe = {
  readonly id: number;
  readonly kind: EnemyKind;
  readonly maxHealth: number;
  health: number;
  /** How far it is along the road, in fixed point. */
  distance: number;
  /** How far the last step took it: the view draws between two steps. */
  moved: number;
  /** Steps left at half speed. */
  slow: number;
};

export type Shot = {
  readonly kind: TowerKind;
  readonly level: number;
  readonly player: number;
  readonly from: Hex;
  readonly target: number;
  /** Where the target was last seen, in fixed point: a shot lands there when the target is gone. */
  at: Hex;
  readonly fired: number;
  readonly lands: number;
};

export type State = {
  readonly map: string;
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
  towers: Tower[];
  foes: Foe[];
  shots: Shot[];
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
  | { readonly type: 'shot'; readonly kind: TowerKind }
  | { readonly type: 'hit'; readonly kind: TowerKind; readonly at: Hex; readonly splash: number }
  | { readonly type: 'kill'; readonly kind: EnemyKind; readonly at: Hex }
  | { readonly type: 'leak' }
  | { readonly type: 'wave-cleared' | 'won' | 'lost' };

export function newGame(map: GameMap, players = 1): State {
  return {
    map: map.id,
    step: 0,
    phase: 'ready',
    lives: START_LIVES,
    gold: Array.from({ length: players }, () => START_GOLD),
    wave: 0,
    waveStep: 0,
    nextId: 1,
    towers: [],
    foes: [],
    shots: [],
  };
}

export const towerAt = (state: State, hex: Hex): Tower | undefined => state.towers.find((tower) => sameHex(tower, hex));
export const levelOf = (tower: Tower): TowerLevel => TOWERS[tower.kind][tower.level] as TowerLevel;
export const upgradeCost = (tower: Tower): number | undefined => TOWERS[tower.kind][tower.level + 1]?.cost;
export const sellValue = (tower: Tower): number => Math.floor((tower.spent * SELL_PERCENT) / 100);

/** Whether a command would be taken now. The buttons and the rules ask the same question. */
export function allowed(map: GameMap, state: State, command: Command): boolean {
  const gold = state.gold[command.player];
  if (gold === undefined || state.phase === 'won' || state.phase === 'lost') return false;
  if (command.type === 'wave') return state.phase === 'ready' && state.wave < WAVES.length;
  const tower = towerAt(state, command);
  if (command.type === 'build') {
    const cost = TOWERS[command.kind]?.[0]?.cost;
    return cost !== undefined && !tower && map.byKey.get(hexKey(command))?.ground === 'grass' && gold >= cost;
  }
  if (!tower || tower.player !== command.player) return false;
  if (command.type === 'sell') return true;
  const cost = upgradeCost(tower);
  return cost !== undefined && gold >= cost;
}

/** Applies a command to the state; says whether it was taken. */
export function command(map: GameMap, state: State, order: Command): boolean {
  if (!allowed(map, state, order)) return false;
  const pay = (amount: number) => {
    state.gold[order.player] = (state.gold[order.player] as number) - amount;
  };
  if (order.type === 'wave') {
    state.phase = 'wave';
    state.wave += 1;
    state.waveStep = state.step;
    return true;
  }
  if (order.type === 'build') {
    const cost = (TOWERS[order.kind][0] as TowerLevel).cost;
    pay(cost);
    const { q, r, kind, player } = order;
    state.towers.push({ q, r, kind, player, level: 0, spent: cost, cooldown: 0 });
    return true;
  }
  const tower = towerAt(state, order) as Tower;
  if (order.type === 'sell') {
    pay(-sellValue(tower));
    state.towers = state.towers.filter((other) => other !== tower);
    return true;
  }
  const cost = upgradeCost(tower) as number;
  pay(cost);
  tower.level += 1;
  tower.spent += cost;
  return true;
}

/** Moves the game on by one step, a twentieth of a second. Changes `state`; returns what happened. */
export function step(map: GameMap, state: State): GameEvent[] {
  const events: GameEvent[] = [];
  if (state.phase === 'won' || state.phase === 'lost') return events;
  if (state.phase === 'wave') spawn(state);
  walk(map, state, events);
  land(map, state, events);
  shoot(map, state, events);
  state.step += 1;
  settle(state, events);
  return events;
}

/** The steps from a wave's start to its last enemy. */
export const waveLength = (wave: number): number =>
  Math.max(...(WAVES[wave - 1]?.groups ?? []).map((group) => group.after + (group.count - 1) * group.gap));

function spawn(state: State): void {
  const wave = WAVES[state.wave - 1];
  const since = state.step - state.waveStep;
  for (const { enemy, count, gap, after } of wave?.groups ?? []) {
    const passed = since - after;
    if (passed < 0 || passed % gap !== 0 || passed / gap >= count) continue;
    const health = Math.floor((ENEMIES[enemy].health * (wave?.health ?? 100)) / 100);
    state.foes.push({ id: state.nextId, kind: enemy, maxHealth: health, health, distance: 0, moved: 0, slow: 0 });
    state.nextId += 1;
  }
}

function walk(map: GameMap, state: State, events: GameEvent[]): void {
  for (const foe of state.foes) {
    const { speed } = ENEMIES[foe.kind];
    foe.moved = foe.slow > 0 ? speed >> 1 : speed;
    foe.distance += foe.moved;
    if (foe.slow > 0) foe.slow -= 1;
  }
  state.foes = state.foes.filter((foe) => {
    if (foe.distance < map.length) return true;
    state.lives = Math.max(0, state.lives - ENEMIES[foe.kind].harm);
    events.push({ type: 'leak' });
    return false;
  });
}

const near = (a: Hex, b: Hex, reach: number): boolean => lengthSquared(a.q - b.q, a.r - b.r) <= reach * reach;

function land(map: GameMap, state: State, events: GameEvent[]): void {
  if (state.shots.length === 0) return;
  const byId = new Map(state.foes.map((foe) => [foe.id, foe]));
  for (const shot of state.shots) {
    const target = byId.get(shot.target);
    if (target && target.health > 0) shot.at = roadPoint(map, target.distance);
    if (shot.lands > state.step) continue;
    const level = TOWERS[shot.kind][shot.level] as TowerLevel;
    events.push({ type: 'hit', kind: shot.kind, at: shot.at, splash: level.splash });
    const hit =
      level.splash > 0
        ? state.foes.filter((foe) => near(roadPoint(map, foe.distance), shot.at, level.splash))
        : target
          ? [target]
          : [];
    for (const foe of hit) {
      if (foe.health <= 0) continue;
      foe.health -= Math.max(1, level.damage - ENEMIES[foe.kind].armour);
      foe.slow = Math.max(foe.slow, level.slow);
      if (foe.health > 0) continue;
      state.gold[shot.player] = (state.gold[shot.player] ?? 0) + ENEMIES[foe.kind].gold;
      events.push({ type: 'kill', kind: foe.kind, at: roadPoint(map, foe.distance) });
    }
  }
  state.shots = state.shots.filter((shot) => shot.lands > state.step);
  state.foes = state.foes.filter((foe) => foe.health > 0);
}

function shoot(map: GameMap, state: State, events: GameEvent[]): void {
  if (state.foes.length === 0) {
    for (const tower of state.towers) if (tower.cooldown > 0) tower.cooldown -= 1;
    return;
  }
  const places = state.foes.map((foe) => ({ foe, at: roadPoint(map, foe.distance) }));
  for (const tower of state.towers) {
    if (tower.cooldown > 0) {
      tower.cooldown -= 1;
      continue;
    }
    const level = levelOf(tower);
    const from = { q: tower.q * UNIT, r: tower.r * UNIT };
    // The one furthest along; frost first takes one that still walks at full speed.
    let best: (typeof places)[number] | undefined;
    for (const place of places) {
      if (!near(place.at, from, level.range)) continue;
      const fresh = tower.kind === 'frost' && place.foe.slow === 0;
      const bestFresh = tower.kind === 'frost' && best?.foe.slow === 0;
      if (!best || (fresh && !bestFresh) || (fresh === bestFresh && place.foe.distance > best.foe.distance))
        best = place;
    }
    if (!best) continue;
    tower.cooldown = level.wait;
    state.shots.push({
      kind: tower.kind,
      level: tower.level,
      player: tower.player,
      from: { q: tower.q, r: tower.r },
      target: best.foe.id,
      at: best.at,
      fired: state.step,
      lands: state.step + level.flight,
    });
    events.push({ type: 'shot', kind: tower.kind });
  }
}

function settle(state: State, events: GameEvent[]): void {
  if (state.lives === 0) {
    state.phase = 'lost';
    events.push({ type: 'lost' });
    return;
  }
  if (state.phase !== 'wave' || state.foes.length > 0) return;
  if (state.step - state.waveStep <= waveLength(state.wave)) return;
  state.shots = [];
  if (state.wave === WAVES.length) {
    state.phase = 'won';
    events.push({ type: 'won' });
    return;
  }
  state.phase = 'ready';
  const reward = WAVES[state.wave - 1]?.reward ?? 0;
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
