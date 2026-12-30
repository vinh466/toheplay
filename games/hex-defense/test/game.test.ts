import { describe, expect, it } from 'vitest';
import { FIRST_LEVEL as LEVEL } from '../content/levels.ts';
import { ENEMIES, type EnemyKind, SELL_PERCENT, STEPS_PER_SECOND, TOWERS } from '../content/units.ts';
import { allowed, type Command, command, fingerprint, newGame, type State, step } from '../rules/game.ts';
import { type Hex, sameHex, UNIT } from '../rules/hex.ts';
import type { Road } from '../rules/map.ts';
import { playBot, spots } from './bot.ts';
import { CROSSROADS } from './known.ts';

const { map: MAP, waves: WAVES, gold: START_GOLD, lives: START_LIVES } = LEVEL;
const ROAD = MAP.roads[0] as Road;
const spot = spots(MAP)[0] as { q: number; r: number };
const build = (kind: 'arrow' | 'cannon' | 'frost' = 'arrow', at = spot): Command => ({
  type: 'build',
  player: 0,
  ...at,
  kind,
});
const until = (state: State, done: (state: State) => boolean, level = LEVEL) => {
  for (let i = 0; i < 100_000 && !done(state); i++) step(level, state);
  return state;
};

/** Every number in a value, however deep. */
function numbers(value: unknown): number[] {
  if (typeof value === 'number') return [value];
  return typeof value === 'object' && value !== null ? Object.values(value).flatMap(numbers) : [];
}

describe('commands', () => {
  it('build takes the gold, and only on free grass', () => {
    const state = newGame(LEVEL);
    expect(command(LEVEL, state, build())).toBe(true);
    expect(state.gold).toEqual([START_GOLD - (TOWERS.arrow[0]?.cost ?? 0)]);
    expect(command(LEVEL, state, build()), 'a second tower on the cell').toBe(false);
    const road = ROAD.cells[3] as { q: number; r: number };
    expect(allowed(LEVEL, state, build('arrow', road)), 'on the road').toBe(false);
    expect(allowed(LEVEL, state, build('arrow', { q: 99, r: 99 })), 'off the map').toBe(false);
  });

  it('refuses what cannot be paid, and changes nothing', () => {
    const state = newGame(LEVEL);
    state.gold = [49];
    const before = fingerprint(state);
    expect(command(LEVEL, state, build())).toBe(false);
    expect(fingerprint(state)).toBe(before);
  });

  it('upgrades to the third level and no further; selling gives a part of everything back', () => {
    const state = newGame(LEVEL);
    state.gold = [1000];
    command(LEVEL, state, build());
    const order = { player: 0, ...spot } as const;
    expect(command(LEVEL, state, { type: 'upgrade', ...order })).toBe(true);
    expect(command(LEVEL, state, { type: 'upgrade', ...order })).toBe(true);
    expect(command(LEVEL, state, { type: 'upgrade', ...order })).toBe(false);
    const spent = TOWERS.arrow.reduce((sum, level) => sum + level.cost, 0);
    expect(state.gold).toEqual([1000 - spent]);
    command(LEVEL, state, { type: 'sell', ...order });
    expect(state.gold).toEqual([1000 - spent + Math.floor((spent * SELL_PERCENT) / 100)]);
    expect(state.towers).toEqual([]);
  });

  it("players have their own gold and cannot touch each other's towers", () => {
    const state = newGame(LEVEL, 2);
    command(LEVEL, state, build());
    expect(state.gold).toEqual([START_GOLD - 50, START_GOLD]);
    expect(allowed(LEVEL, state, { type: 'sell', player: 1, ...spot })).toBe(false);
    expect(allowed(LEVEL, state, { type: 'wave', player: 2 }), 'a player who is not there').toBe(false);
  });
});

describe('a wave', () => {
  it('starts only on a command, and an undefended keep falls', () => {
    const state = newGame(LEVEL);
    for (let i = 0; i < 500; i++) step(LEVEL, state);
    expect(state.phase).toBe('ready');
    expect(state.foes).toEqual([]);
    while (state.phase !== 'lost') {
      command(LEVEL, state, { type: 'wave', player: 0 });
      until(state, (s) => s.phase !== 'wave');
    }
    expect(state.lives).toBe(0);
    expect(state.wave).toBeLessThan(WAVES.length);
  });

  it('sends everyone it names, and pays when it is over', () => {
    const state = newGame(LEVEL);
    state.lives = 1000;
    command(LEVEL, state, { type: 'wave', player: 0 });
    until(state, (s) => s.phase !== 'wave');
    const count = WAVES[0]?.groups.reduce((sum, group) => sum + group.count, 0) ?? 0;
    expect(state.nextId - 1).toBe(count);
    expect(state.lives).toBe(1000 - count);
    expect(state.gold).toEqual([START_GOLD + (WAVES[0]?.reward ?? 0)]);
  });

  /** A wave under way with these enemies standing on the road, and nobody else to come. */
  const field = (foes: { kind: EnemyKind; distance: number }[]) => {
    const state = newGame(LEVEL);
    state.gold = [1000];
    state.phase = 'wave';
    state.wave = 1;
    state.waveStep = -100_000;
    state.foes = foes.map((foe, i) => ({
      ...foe,
      id: i + 1,
      road: 0,
      maxHealth: 1000,
      health: 1000,
      moved: 0,
      slow: 0,
    }));
    return state;
  };

  it('a cannon hits the group and spares who is far; a bow hits one', () => {
    const group = [5, 5.3, 12].map((at) => ({ kind: 'walker' as const, distance: Math.round(at * UNIT) }));
    const hurt = (kind: 'arrow' | 'cannon') => {
      const state = field(group);
      command(LEVEL, state, build(kind));
      until(state, (s) => s.foes.some((foe) => foe.health < 1000));
      return state.foes.filter((foe) => foe.health < 1000).length;
    };
    expect(hurt('cannon')).toBe(2);
    expect(hurt('arrow')).toBe(1);
  });

  it('a tower leaves alone who is out of its reach', () => {
    const state = field([{ kind: 'walker', distance: 0 }]);
    command(LEVEL, state, build('arrow', spots(MAP).at(-1)));
    for (let i = 0; i < 60; i++) step(LEVEL, state);
    expect(state.shots).toEqual([]);
    expect(state.foes[0]?.health).toBe(1000);
  });

  it('a brute at the keep costs three lives', () => {
    const state = field([{ kind: 'brute', distance: ROAD.length - 1 }]);
    step(LEVEL, state);
    expect(state.lives).toBe(START_LIVES - ENEMIES.brute.harm);
  });

  it('frost slows, and armour takes its part off each hit but never all of it', () => {
    const lone = (kind: 'walker' | 'shell') => {
      const state = newGame(LEVEL);
      state.gold = [1000];
      state.phase = 'wave';
      state.wave = 1;
      state.waveStep = -100_000;
      state.foes = [{ id: 1, kind, road: 0, maxHealth: 1000, health: 1000, distance: 5 * UNIT, moved: 0, slow: 0 }];
      return state;
    };
    const frost = lone('walker');
    command(LEVEL, frost, build('frost'));
    until(frost, (s) => (s.foes[0]?.slow ?? 0) > 0);
    step(LEVEL, frost);
    expect(frost.foes[0]?.moved).toBe(ENEMIES.walker.speed >> 1);
    const shell = lone('shell');
    command(LEVEL, shell, build('arrow'));
    until(shell, (s) => (s.foes[0]?.health ?? 0) < 1000);
    expect(shell.foes[0]?.health).toBe(1000 - Math.max(1, (TOWERS.arrow[0]?.damage ?? 0) - ENEMIES.shell.armour));
  });

  it('frost holds nobody who is quick, and first takes one it can hold', () => {
    const shotAt = (foes: { kind: EnemyKind; distance: number }[]) => {
      const state = field(foes);
      command(LEVEL, state, build('frost'));
      until(state, (s) => s.shots.length > 0);
      const target = state.shots[0]?.target;
      until(state, (s) => s.shots.length === 0);
      return { target, slow: state.foes.map((foe) => foe.slow) };
    };
    const { slow } = TOWERS.frost[0] as { slow: number };
    const runner = { kind: 'runner', distance: 5 * UNIT } as const;
    expect(shotAt([runner])).toEqual({ target: 1, slow: [0] });
    // The runner is nearer to the keep; two cells behind it somebody walks whom frost can hold.
    expect(shotAt([runner, { kind: 'walker', distance: 3.5 * UNIT }])).toEqual({ target: 2, slow: [0, slow] });
  });

  it('a cannon breaks ice, before armour takes its part; frost and bows do not', () => {
    const hurt = (kind: 'arrow' | 'cannon' | 'frost', slow: number, enemy: 'shell' | 'walker' = 'shell') => {
      const state = field([{ kind: enemy, distance: 5 * UNIT }]);
      (state.foes[0] as State['foes'][number]).slow = slow;
      command(LEVEL, state, build(kind));
      until(state, (s) => (s.foes[0]?.health ?? 0) < 1000);
      return 1000 - (state.foes[0]?.health ?? 0);
    };
    const { damage, onIce } = TOWERS.cannon[0] as { damage: number; onIce: number };
    expect(onIce).toBe(160);
    expect(hurt('cannon', 0)).toBe(damage - ENEMIES.shell.armour);
    expect(hurt('cannon', 1000)).toBe(Math.floor((damage * onIce) / 100) - ENEMIES.shell.armour);
    for (const kind of ['arrow', 'frost'] as const) expect(hurt(kind, 1000, 'walker')).toBe(TOWERS[kind][0]?.damage);
  });

  it('a cannonball falls where it was aimed, and who is quick has left; an arrow follows', () => {
    const shotAt = (kind: 'arrow' | 'cannon', enemy: 'runner' | 'walker') => {
      const state = field([{ kind: enemy, distance: 5 * UNIT }]);
      command(LEVEL, state, build(kind));
      until(state, (s) => s.shots.length > 0);
      const aimed = state.shots[0]?.at;
      for (;;) {
        const hit = step(LEVEL, state).find((event) => event.type === 'landed');
        if (hit) return { hurt: 1000 - (state.foes[0]?.health ?? 0), stayed: sameHex(hit.at, aimed as Hex) };
      }
    };
    expect(shotAt('cannon', 'runner')).toEqual({ hurt: 0, stayed: true });
    expect(shotAt('cannon', 'walker')).toEqual({ hurt: TOWERS.cannon[0]?.damage, stayed: true });
    expect(shotAt('arrow', 'runner')).toEqual({ hurt: TOWERS.arrow[0]?.damage, stayed: false });
  });

  it('says who fired, where it landed, and what a blow met', () => {
    const blow = (kind: 'arrow' | 'cannon', enemy: 'walker' | 'shell', slow: number) => {
      const state = field([{ kind: enemy, distance: 5 * UNIT }]);
      for (const foe of state.foes) foe.slow = slow;
      command(LEVEL, state, build(kind));
      const events = Array.from({ length: 60 }, () => step(LEVEL, state)).flat();
      const [tower] = state.towers;
      expect(events.find(({ type }) => type === 'shot')).toEqual({
        ...{ type: 'shot', kind },
        from: { q: tower?.q, r: tower?.r },
      });
      const types = events.map(({ type }) => type);
      expect(types.indexOf('landed'), 'before whom it met').toBe(types.indexOf('hit') - 1);
      const hit = events.find((event) => event.type === 'hit');
      return { id: hit?.id === state.foes[0]?.id, brokeIce: hit?.brokeIce, isBlunted: hit?.isBlunted };
    };
    expect(blow('arrow', 'walker', 0)).toEqual({ id: true, brokeIce: false, isBlunted: false });
    expect(blow('arrow', 'walker', 1000), 'an arrow breaks no ice').toMatchObject({ brokeIce: false });
    expect(blow('arrow', 'shell', 0)).toEqual({ id: true, brokeIce: false, isBlunted: true });
    expect(blow('cannon', 'shell', 1000)).toEqual({ id: true, brokeIce: true, isBlunted: false });
  });

  it("a level's strength is on everyone's health, in whole numbers", () => {
    const first = (strength: number) => {
      const level = { ...LEVEL, strength };
      const state = newGame(level);
      command(level, state, { type: 'wave', player: 0 });
      return until(state, (s) => s.foes.length > 0, level).foes[0]?.maxHealth;
    };
    expect(first(100)).toBe(ENEMIES.walker.health);
    expect(first(133)).toBe(Math.floor((ENEMIES.walker.health * 133) / 100));
    expect(first(1), 'never nobody').toBe(1);
  });
});

describe('a whole game', () => {
  const mixed = playBot(LEVEL, ['arrow', 'cannon', 'frost'], 6);

  it('is won by a sensible player, and lost by one with only bows, never upgraded', () => {
    expect(mixed.state.phase).toBe('won');
    expect(playBot(LEVEL, ['arrow'], 99).state.phase).toBe('lost');
  });

  it('lasts between 5 and 20 minutes of play at normal speed, building aside', () => {
    const minutes = mixed.state.step / STEPS_PER_SECOND / 60;
    expect(minutes).toBeGreaterThan(5);
    expect(minutes).toBeLessThan(20);
  });

  it('is the same game when its commands are played again, in whole numbers only', () => {
    const again = newGame(LEVEL);
    let next = 0;
    while (again.phase !== 'won' && again.phase !== 'lost') {
      while (mixed.log[next]?.[0] === again.step) command(LEVEL, again, mixed.log[next++]?.[1] as Command);
      step(LEVEL, again);
      if (again.step % 200 === 0) expect(numbers(again).every(Number.isInteger)).toBe(true);
    }
    expect(fingerprint(again)).toBe(fingerprint(mixed.state));
  });

  it('goes on the same from a save in the middle of a wave', () => {
    const run = (stop: number) => {
      let state = newGame(LEVEL);
      state.gold = [400];
      command(LEVEL, state, build('arrow'));
      command(LEVEL, state, build('cannon', spots(MAP)[1] as { q: number; r: number }));
      command(LEVEL, state, { type: 'wave', player: 0 });
      for (let i = 0; i < 400; i++) {
        if (i === stop) state = JSON.parse(JSON.stringify(state)) as State;
        step(LEVEL, state);
      }
      return fingerprint(state);
    };
    expect(run(150)).toBe(run(-1));
  });

  it('the lives are whole at the start', () => {
    expect(newGame(LEVEL).lives).toBe(START_LIVES);
  });
});

describe('roads that join and split', () => {
  const [left, right] = CROSSROADS.map.gates as [(typeof MAP.gates)[0], (typeof MAP.gates)[0]];

  it('the enemies of a group take the ways of their gate in turn', () => {
    const state = newGame(CROSSROADS);
    command(CROSSROADS, state, { type: 'wave', player: 0 });
    const roads = new Map<number, number>();
    while (state.phase === 'wave') {
      step(CROSSROADS, state);
      for (const foe of state.foes) roads.set(foe.id, foe.road);
    }
    const taken = [...roads.values()];
    expect(taken.filter((road) => road === left.roads[0])).toHaveLength(8);
    expect(taken.filter((road) => road !== left.roads[0])).toEqual([1, 2, 1, 2, 1, 2, 1, 2]);
    expect(right.roads).toEqual([1, 2]);
  });

  it('a tower takes the one with the least left to walk, not the one that has walked the most', () => {
    const [short, long] = [CROSSROADS.map.roads[0], CROSSROADS.map.roads[2]] as [Road, Road];
    const near = { ...short, name: 0, left: Math.round(0.6 * UNIT) };
    const far = { ...long, name: 2, left: Math.round(0.9 * UNIT) };
    // The one farther from the keep has walked farther, because its road is longer.
    const longer = { ...long, length: long.length + 9 * UNIT, cells: [...detour(long, 9), ...long.cells.slice(1)] };
    const level = {
      ...CROSSROADS,
      map: { ...CROSSROADS.map, roads: [short, CROSSROADS.map.roads[1] as Road, longer] },
    };
    const state = newGame(level);
    state.gold = [1000];
    state.phase = 'wave';
    state.wave = 1;
    state.waveStep = -100_000;
    state.foes = [
      { road: far.name, distance: longer.length - far.left },
      { road: near.name, distance: short.length - near.left },
    ].map((foe, i) => ({ ...foe, id: i + 1, kind: 'brute', maxHealth: 1000, health: 1000, moved: 0, slow: 0 }));
    expect(state.foes[0]?.distance).toBeGreaterThan(state.foes[1]?.distance ?? 0);
    const keep = level.map.keep;
    const beside = spots(level.map).find(({ q, r }) => Math.abs(q - keep.q) <= 1 && Math.abs(r - keep.r) <= 1);
    command(level, state, build('arrow', beside));
    until(state, (s) => s.shots.length > 0, level);
    expect(state.shots[0]?.target).toBe(2);
  });

  it('an enemy has at least one health, however weak its wave', () => {
    const level = { ...LEVEL, waves: WAVES.map((wave) => ({ ...wave, health: 1 })) };
    const state = newGame(level);
    command(level, state, { type: 'wave', player: 0 });
    until(state, (s) => s.foes.length > 0, level);
    expect(state.foes[0]).toMatchObject({ health: 1, maxHealth: 1 });
  });

  it('only what a level opens can be built', () => {
    const level = { ...LEVEL, towers: ['arrow' as const] };
    expect(allowed(level, newGame(level), build('arrow'))).toBe(true);
    expect(allowed(level, newGame(level), build('frost'))).toBe(false);
  });
});

/** Cells that lead to a road's gate from outside the map, so the road is longer by that many. */
function detour(road: Road, by: number): { q: number; r: number }[] {
  const start = road.cells[0] as { q: number; r: number };
  return Array.from({ length: by + 1 }, (_, i) => ({ q: start.q + by - i, r: start.r - by + i }));
}
