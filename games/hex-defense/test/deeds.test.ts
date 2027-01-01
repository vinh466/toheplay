// What bosses do besides walking (rules/deeds.ts), by what they do and never by name: whoever has a deed in
// content/units.ts is tried here.
import { describe, expect, it } from 'vitest';
import { isState } from '../client/save.ts';
import first from '../content/levels/first.json' with { type: 'json' };
import { FIRST_LEVEL } from '../content/levels.ts';
import { type Deed, ENEMIES, type EnemyKind, isBoss, TOWERS } from '../content/units.ts';
import { calledBy, timesOf } from '../rules/deeds.ts';
import { command, type Foe, fingerprint, type GameEvent, newGame, type State, step } from '../rules/game.ts';
import { FORMAT, type Level, MAX_WAVE, RULES, readLevel } from '../rules/level.ts';
import { spots } from './bot.ts';
import { CROSSROADS } from './known.ts';

const KINDS = Object.keys(ENEMIES) as EnemyKind[];
type DeedOf<Does extends Deed['does']> = Extract<Deed, { does: Does }>;
function whoDoes<Does extends Deed['does']>(does: Does): { boss: EnemyKind; deed: DeedOf<Does> } {
  const boss = KINDS.find((kind) => ENEMIES[kind].deed?.does === does);
  if (!boss) throw new Error(`nobody ${does}`);
  return { boss, deed: ENEMIES[boss].deed as DeedOf<Does> };
}

/** One wave with one boss in it, on the first level's land or another. */
const levelWith = (boss: EnemyKind, land = FIRST_LEVEL): Level => ({
  ...land,
  strength: 100,
  waves: [
    { groups: [{ enemy: boss, count: 1, gap: 1, after: 0, gate: 0 }], health: 100, reward: 0 },
    { groups: [{ enemy: 'walker', count: 1, gap: 1, after: 0, gate: 0 }], health: 100, reward: 0 },
  ],
});
const length = (level: Level) => level.map.roads[0]?.length ?? 0;

/** The boss stands on its road, so far along it, and this blow is about to fall on it. */
function struck(level: Level, distance: number, { damage = 0, health }: { damage?: number; health?: number } = {}) {
  const state = newGame(level);
  state.lives = 1000;
  command(level, state, { type: 'wave', player: 0 });
  step(level, state);
  const [boss] = state.foes as [Foe];
  boss.distance = distance;
  if (health !== undefined) boss.health = health;
  if (damage > 0) boss.health -= damage;
  return { state, boss };
}
/** Blows as large as one likes: an arrow of the game's, and what it does not take is taken before it lands. */
function strike(state: State, boss: Foe, left: number): void {
  const [{ damage = 0 } = {}] = TOWERS.arrow;
  const took = Math.max(1, damage - ENEMIES[boss.kind].armour);
  boss.health = left + took;
  const at = { q: 0, r: 0 };
  const shot = { kind: 'arrow', level: 0, player: 0, from: at, target: boss.id, at, fired: state.step } as const;
  state.shots.push({ ...shot, lands: state.step });
}
const deedsIn = (events: readonly GameEvent[]) => events.filter(({ type }) => type === 'deed');

describe('who has a deed', () => {
  it('is said to have come when it enters, and nobody else is', () => {
    for (const kind of KINDS) {
      const level = levelWith(kind);
      const state = newGame(level);
      command(level, state, { type: 'wave', player: 0 });
      const came = step(level, state).filter(({ type }) => type === 'came');
      expect(came, kind).toMatchObject(isBoss(kind) ? [{ kind, id: 1 }] : []);
      expect(state.foes[0], 'nothing is noted before it did something').not.toHaveProperty('done');
    }
  });

  it('calls nobody who calls others, or a wave would have no end', () => {
    for (const kind of KINDS) {
      const called = calledBy(kind);
      if (called) expect(ENEMIES[called.kind].deed, kind).toBeUndefined();
    }
  });

  it('costs its lives at the keep, and does nothing there', () => {
    for (const kind of KINDS.filter(isBoss)) {
      const level = levelWith(kind);
      const { state } = struck(level, length(level) - 1);
      const events = step(level, state);
      expect(events).toEqual([{ type: 'leak', kind }, { type: 'wave-cleared' }]);
      expect(state.lives).toBe(1000 - ENEMIES[kind].harm);
      expect(state.foes).toEqual([]);
    }
  });
});

describe('one who calls', () => {
  const { boss: kind, deed } = whoDoes('calls');
  const level = levelWith(kind);
  const middle = Math.floor(length(level) / 2);
  const others = (state: State) => state.foes.filter((foe) => foe.kind === deed.kind);

  it('does so each time a part of its health is gone, and when it falls', () => {
    const { state, boss } = struck(level, middle);
    const seen: number[] = [];
    for (const quarters of [4, 3, 2, 1, 0]) {
      const left = Math.ceil((boss.maxHealth * quarters) / deed.parts);
      // One more than the part leaves it where it was.
      if (quarters < deed.parts) {
        strike(state, boss, left + 1);
        expect(deedsIn(step(level, state)), `just above ${quarters}`).toHaveLength(0);
      }
      strike(state, boss, left);
      const events = step(level, state);
      expect(deedsIn(events), `${quarters} left`).toHaveLength(quarters === deed.parts ? 0 : 1);
      seen.push(others(state).length);
    }
    expect(seen).toEqual([0, 1, 2, 3, 4].map((times) => times * deed.count));
    expect(state.foes).not.toContain(boss);
    expect(calledBy(kind)).toEqual({ ...deed, count: deed.count * deed.parts });
  });

  it('calls each a cell of the road of its own, in a row about it, as strong as the wave is', () => {
    const { state, boss } = struck(level, middle);
    strike(state, boss, Math.floor(boss.maxHealth / 2));
    step(level, state);
    const all = others(state);
    expect(all).toHaveLength(2 * deed.count);
    expect(new Set(all.map(({ distance }) => distance)).size, 'nobody stands in another').toBe(all.length);
    for (const { distance, health, maxHealth, road } of all) {
      expect(Math.abs(distance - boss.distance)).toBeLessThanOrEqual((deed.count * deed.apart) / 2);
      expect([health, maxHealth, road]).toEqual([ENEMIES[deed.kind].health, ENEMIES[deed.kind].health, boss.road]);
    }
    expect(all.map(({ id }) => id)).toEqual(all.map((_, i) => boss.id + 1 + i));
  });

  it('calls them onto its own road, where there are others', () => {
    const level = levelWith(kind, CROSSROADS);
    expect(CROSSROADS.map.roads.length).toBeGreaterThan(1);
    for (const road of CROSSROADS.map.roads.keys()) {
      const { state, boss } = struck(level, 2000);
      state.foes = [{ ...boss, road }];
      strike(state, state.foes[0] as Foe, 0);
      step(level, state);
      expect(others(state).map((foe) => foe.road)).toEqual(Array(deed.count * deed.parts).fill(road));
    }
  });

  it('calls nobody to before the gate, nor into the keep', () => {
    for (const at of [0, length(level) - 2 * ENEMIES[kind].speed]) {
      const { state, boss } = struck(level, at);
      strike(state, boss, 0);
      step(level, state);
      const places = others(state).map(({ distance }) => distance);
      expect(places).toHaveLength(deed.count * deed.parts);
      expect(Math.min(...places)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...places)).toBeLessThan(length(level));
      expect(state.lives, 'nobody is through who did not walk').toBe(1000);
    }
  });

  it('keeps the wave going until those it called are gone too, and they bring no gold', () => {
    const { state, boss } = struck(level, middle);
    strike(state, boss, 0);
    const [before = 0] = state.gold;
    while (state.phase === 'wave') step(level, state);
    expect(state.phase).toBe('ready');
    expect(state.lives).toBe(1000 - deed.count * deed.parts * ENEMIES[deed.kind].harm);
    expect(state.gold).toEqual([before + ENEMIES[kind].gold]);
  });

  /** A whole wave against cannons, saved and read again before the step `stop` of it. One ball takes over half of it. */
  const run = (stop?: number) => {
    const [, , { damage = 0 } = {}] = TOWERS.cannon;
    const level = { ...levelWith(kind), strength: Math.round((160 * damage) / ENEMIES[kind].health) };
    let state = newGame(level);
    state.gold = [5000];
    for (const spot of spots(level.map).slice(0, 4)) {
      command(level, state, { type: 'build', player: 0, ...spot, kind: 'cannon' });
      for (let i = 0; i < 2; i++) command(level, state, { type: 'upgrade', player: 0, ...spot });
    }
    command(level, state, { type: 'wave', player: 0 });
    const log: { calls: number; print: number }[] = [];
    while (state.phase === 'wave') {
      if (log.length === stop) {
        const kept: unknown = JSON.parse(JSON.stringify(state));
        if (!isState(kept, level)) throw new Error('the save is no game');
        state = kept;
      }
      log.push({ calls: deedsIn(step(level, state)).length, print: fingerprint(state) });
    }
    return log;
  };

  it('comes back the same from a save before and after the very step in which it calls twice', () => {
    const log = run();
    const twice = log.findIndex(({ calls }) => calls === 2);
    expect(twice, 'it was struck through two parts at once').toBeGreaterThan(0);
    for (const at of [twice, twice + 1, twice + 2]) expect(run(at), `saved before step ${at}`).toEqual(log);
  });

  it('is no game to go on with if what it did does not read', () => {
    const { state, boss } = struck(level, middle);
    strike(state, boss, 1);
    step(level, state);
    const saved = (done: unknown) => ({ ...state, foes: state.foes.map((foe) => ({ ...foe, done })) });
    expect(isState(JSON.parse(JSON.stringify(state)), level)).toBe(true);
    for (const wrong of [-1, 0.5, 'two', deed.parts + 1, 1e9])
      expect(isState(saved(wrong), level), String(wrong)).toBe(false);
  });
});

describe('a save', () => {
  it('has nobody who did more than it does, or who does nothing and did something', () => {
    for (const kind of KINDS) {
      const { state, boss } = struck(levelWith(kind), 1000);
      const saved = (done: number) => ({ ...state, foes: [{ ...boss, done }] });
      const most = timesOf(kind);
      expect(most > 0, kind).toBe(ENEMIES[kind].deed !== undefined);
      expect(isState(saved(most), levelWith(kind)), kind).toBe(true);
      expect(isState(saved(most + 1), levelWith(kind)), kind).toBe(false);
    }
  });
});

describe('one who runs', () => {
  const { boss: kind, deed } = whoDoes('runs');
  const level = levelWith(kind);

  it('walks faster once so much of its health is gone, once and for good; in frost at half of that', () => {
    const { speed } = ENEMIES[kind];
    const { state, boss } = struck(level, 1000);
    const least = Math.floor((boss.maxHealth * deed.below) / 100);
    strike(state, boss, least + 1);
    expect(deedsIn(step(level, state))).toHaveLength(0);
    step(level, state);
    expect(boss.moved).toBe(speed);
    strike(state, boss, least);
    expect(deedsIn(step(level, state))).toHaveLength(1);
    step(level, state);
    expect(boss.moved).toBe((speed * deed.pace) / 100);
    strike(state, boss, 1);
    expect(deedsIn(step(level, state)), 'only once').toHaveLength(0);
    boss.slow = 2;
    step(level, state);
    expect(boss.moved).toBe((speed * deed.pace) / 200);
  });

  it('is held no less by the frost it is in when it begins to run', () => {
    const { state, boss } = struck(level, 1000);
    boss.slow = 40;
    strike(state, boss, Math.floor((boss.maxHealth * deed.below) / 100));
    expect(deedsIn(step(level, state))).toHaveLength(1);
    expect(boss.slow).toBe(39);
    step(level, state);
    expect([boss.slow, boss.moved]).toEqual([38, (ENEMIES[kind].speed * deed.pace) / 200]);
  });

  it('does not run when it falls of one blow', () => {
    const { state, boss } = struck(level, 1000);
    strike(state, boss, 0);
    expect(step(level, state).map(({ type }) => type)).not.toContain('deed');
    expect(state.foes).toEqual([]);
  });
});

describe('a wave with one who calls', () => {
  it('counts those it calls among the most a wave may have', () => {
    const { boss, deed } = whoDoes('calls');
    const all = 1 + deed.count * deed.parts;
    const read = (walkers: number, bosses = 1) =>
      readLevel({
        ...first,
        ...{ format: FORMAT, rules: RULES },
        play: {
          ...first.play,
          waves: [
            {
              ...{ health: 100, reward: 0 },
              groups: [
                { enemy: boss, count: bosses, gap: 1, after: 0, gate: 0 },
                { enemy: 'walker', count: walkers, gap: 1, after: 0, gate: 0 },
              ],
            },
          ],
        },
      }).faults;
    expect(read(MAX_WAVE - all)).toBeUndefined();
    const wrong = [{ code: 'field', path: 'play.waves.0.groups' }];
    expect(read(MAX_WAVE - all + 1)).toEqual(wrong);
    expect(read(MAX_WAVE - 3 * all, 3), 'each of a group calls').toBeUndefined();
    expect(read(MAX_WAVE - 3 * all + 1, 3)).toEqual(wrong);
  });
});
