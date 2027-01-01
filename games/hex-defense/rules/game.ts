// The rules of Hex Defense: a pure, fixed-step machine. It knows no map and no wave by name: it is given a level. The
// same level and the same commands at the same steps give the same game on every engine; whole numbers only, no time, no randomness, no DOM. A player is an index from the start,
// so two or three can share a map later with nothing here changed (ADR-0014, decision 7).
import { AIMS, type Aim, CALM, type FormId, formOf, statsOf } from '../content/forms.ts';
import type { GradeId } from '../content/grades.ts';
import {
  ENEMIES,
  type EnemyKind,
  isBoss,
  isShooterKind,
  SELL_PERCENT,
  type ShooterKind,
  TOWERS,
  type TowerKind,
  type TowerLevel,
} from '../content/units.ts';
import { fall } from './blows.ts';
import { act, paceOf } from './deeds.ts';
import { type Grade, gradeFor } from './grade.ts';
import { type Hex, hexKey, sameHex } from './hex.ts';
import type { Level } from './level.ts';
import { type GameMap, placeOf, roadOf } from './map.ts';
import { formsFor, type Options, optionsFor } from './options.ts';
import { aimOf, shoot } from './shooting.ts';
import { newTally, noteBuilt, noteFree, noteHeld, noteSold, noteThrough, noteWave, type Tally } from './tally.ts';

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
  /** What it became after its highest level, for good. */
  form?: FormId;
  /** Whom it takes first, if its player ever said so. */
  aim?: Aim;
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
  /** Steps until it can be stopped again; it stands still while more than `CALM` of them are left. */
  still?: number;
  /** How much more every blow hurts it while it wears this ice, in percent. */
  brittle?: number;
  /** What a dart left in it; only while it works. */
  poison?: Venom;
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
  /** The form of the tower that shot it. */
  readonly form?: FormId;
};

/** The poison in an enemy: whose it is, and of which level of that tower. */
export type Venom = Pick<Shot, 'kind' | 'level' | 'player' | 'from' | 'fired'> & {
  /** The step in which it works for the last time. */
  readonly until: number;
};

/** What a shot left burning on the road. */
export type Fire = Pick<Shot, 'kind' | 'player' | 'from' | 'fired' | 'at'> & {
  readonly form: FormId;
  /** The step in which it burns for the last time. */
  readonly until: number;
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
  /** Another list whenever one is built, raised, given its last form or sold: what they light is kept by it (light.ts). */
  towers: Tower[];
  foes: Foe[];
  shots: Shot[];
  /** Only while something burns. */
  fires?: Fire[];
  /** What this game allows beyond towers of three levels; none where the level says nothing of it. */
  readonly options?: Options;
  /** How strong its enemies are, where that is not the level's own strength. */
  readonly grade?: Grade;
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
  /** A tower of the highest level becomes one of its last forms. */
  | { readonly type: 'form'; readonly player: number; readonly q: number; readonly r: number; readonly form: FormId }
  /** From now on a tower takes these first. */
  | { readonly type: 'aim'; readonly player: number; readonly q: number; readonly r: number; readonly aim: Aim }
  | { readonly type: 'wave'; readonly player: number };

/** What a step did, for the view and the sound. Never part of the state. */
export type GameEvent =
  /** The tower on `from` fired. `form` is here and below only where the tower has one. */
  | { readonly type: 'shot'; readonly kind: ShooterKind; readonly from: Hex; readonly form?: FormId }
  /** A shot came down, on somebody or not. */
  | {
      readonly type: 'landed';
      readonly kind: ShooterKind;
      readonly at: Hex;
      readonly splash: number;
      readonly form?: FormId;
    }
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
      readonly form?: FormId;
      /** No shot struck it: it stands in a fire. */
      readonly isFire?: true;
      /** Nor did one now: the poison works that is in it. */
      readonly isPoison?: true;
    }
  | { readonly type: 'kill'; readonly id: number; readonly kind: EnemyKind; readonly at: Hex }
  | { readonly type: 'leak'; readonly kind: EnemyKind }
  /** A boss came through its gate, or did its deed. */
  | { readonly type: 'came' | 'deed'; readonly id: number; readonly kind: EnemyKind; readonly at: Hex }
  | { readonly type: 'wave-cleared' | 'won' | 'lost' };

export const newGame = (level: Level, players = 1, isTallied = true): State => start(level, {}, players, isTallied);

/** What whoever starts a game chooses for it: its strength, and what the map leaves open. */
export type Chosen = Partial<Options> & { readonly grade?: GradeId };

/**
 * A new game. What was chosen for it, where the level leaves that open, goes into its state here, once, and is never asked
 * again.
 */
export function start(level: Level, chosen: Chosen, players = 1, isTallied = true): State {
  const options = optionsFor(level.options, chosen);
  const grade = gradeFor(level, chosen.grade);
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
    ...(options && { options }),
    ...(grade && { grade }),
    ...(isTallied && { tally: newTally() }),
  };
}

export const towerAt = (state: State, hex: Hex): Tower | undefined => state.towers.find((tower) => sameHex(tower, hex));
/** The numbers it goes by. */
export const levelOf = (tower: Tower): TowerLevel => statsOf(tower);
export const upgradeCost = (tower: Tower): number | undefined => TOWERS[tower.kind][tower.level + 1]?.cost;
export const sellValue = (tower: Tower): number => Math.floor((tower.spent * SELL_PERCENT) / 100);

/** Whether a tower may become this last form now: its player has not one of it where each may be had once, and can pay. */
export function canTake({ options, towers, gold }: State, tower: Tower, form: FormId): boolean {
  const { kind, player } = tower;
  if (upgradeCost(tower) !== undefined || tower.form || !formsFor(kind, options).includes(form)) return false;
  const isTaken = towers.some((other) => other.player === player && other.form === form);
  return !(isTaken && options?.each === 'once') && (gold[player] ?? 0) >= formOf(form).cost;
}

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
  const raised = upgradeCost(tower);
  const { options } = state;
  if (command.type === 'aim') {
    const { aim } = command;
    // Who strikes all about itself takes nobody first.
    const aims = isShooterKind(tower.kind) && !(tower.form && formOf(tower.form).isAround);
    return options?.aims === true && aims && AIMS.includes(aim) && aim !== aimOf(tower);
  }
  if (command.type === 'form') return canTake(state, tower, command.form);
  return raised !== undefined && gold >= raised;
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
  if (order.type === 'aim') {
    tower.aim = order.aim;
    return true;
  }
  const cost = order.type === 'form' ? formOf(order.form).cost : (upgradeCost(tower) as number);
  pay(cost);
  if (order.type === 'form') tower.form = order.form;
  else tower.level += 1;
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
  fall(level, state, events);
  bestir(level, state, events);
  shoot(map, state, events);
  state.step += 1;
  settle(level, state, events);
  return events;
}

/** The steps from a wave's start to its last enemy. */
export const waveLength = (level: Level, wave: number): number =>
  Math.max(...(level.waves[wave - 1]?.groups ?? []).map((group) => group.after + (group.count - 1) * group.gap));

/**
 * An enemy's health in a wave, counted from 1, in a game of this strength. At least 1: without health it would be gone
 * before anyone struck it.
 */
export const healthOf = ({ waves, strength }: Level, wave: number, kind: EnemyKind, grade?: Grade): number => {
  const percents = (waves[wave - 1]?.health ?? 100) * strength * (grade?.percent ?? 100);
  return Math.max(1, Math.floor((ENEMIES[kind].health * percents) / 1_000_000));
};

/** One more enemy, as it begins: at its gate, or wherever on its road it comes out of another. */
function join(level: Level, state: State, kind: EnemyKind, road: number, distance = 0): Foe {
  const health = healthOf(level, state.wave, kind, state.grade);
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

/** Whether it will not take a step now: frost has stopped it. */
export const standsStill = ({ still = 0 }: Foe): boolean => still > CALM;

function walk(map: GameMap, state: State, events: GameEvent[]): void {
  for (const foe of state.foes) {
    const pace = paceOf(foe);
    const isStill = standsStill(foe);
    foe.moved = isStill ? 0 : foe.slow > 0 ? pace >> 1 : pace;
    foe.distance += foe.moved;
    if (foe.still) foe.still -= 1;
    if (foe.still === 0) delete foe.still;
    if (foe.slow === 0) continue;
    noteHeld(state, foe, isStill ? 2 : 1);
    foe.slow -= 1;
    if (foe.slow > 0) continue;
    if (foe.brittle) delete foe.brittle;
    noteFree(state, foe);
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

function settle(level: Level, state: State, events: GameEvent[]): void {
  if (state.lives === 0) {
    state.phase = 'lost';
    events.push({ type: 'lost' });
    return;
  }
  if (state.phase !== 'wave' || state.foes.length > 0) return;
  if (state.step - state.waveStep <= waveLength(level, state.wave)) return;
  state.shots = [];
  if (state.fires) delete state.fires;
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
