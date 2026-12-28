import { describe, expect, it } from 'vitest';
import { FIRST_MAP as MAP } from '../content/maps.ts';
import { ENEMIES, SELL_PERCENT, START_GOLD, START_LIVES, STEPS_PER_SECOND, TOWERS, WAVES } from '../content/units.ts';
import { allowed, type Command, command, fingerprint, newGame, type State, step } from '../rules/game.ts';
import { UNIT } from '../rules/hex.ts';
import { playBot, spots } from './bot.ts';

const spot = spots(MAP)[0] as { q: number; r: number };
const build = (kind: 'arrow' | 'cannon' | 'frost' = 'arrow', at = spot): Command => ({
  type: 'build',
  player: 0,
  ...at,
  kind,
});
const until = (state: State, done: (state: State) => boolean) => {
  for (let i = 0; i < 100_000 && !done(state); i++) step(MAP, state);
  return state;
};

/** Every number in a value, however deep. */
function numbers(value: unknown): number[] {
  if (typeof value === 'number') return [value];
  return typeof value === 'object' && value !== null ? Object.values(value).flatMap(numbers) : [];
}

describe('commands', () => {
  it('build takes the gold, and only on free grass', () => {
    const state = newGame(MAP);
    expect(command(MAP, state, build())).toBe(true);
    expect(state.gold).toEqual([START_GOLD - (TOWERS.arrow[0]?.cost ?? 0)]);
    expect(command(MAP, state, build()), 'a second tower on the cell').toBe(false);
    const road = MAP.road[3] as { q: number; r: number };
    expect(allowed(MAP, state, build('arrow', road)), 'on the road').toBe(false);
    expect(allowed(MAP, state, build('arrow', { q: 99, r: 99 })), 'off the map').toBe(false);
  });

  it('refuses what cannot be paid, and changes nothing', () => {
    const state = newGame(MAP);
    state.gold = [49];
    const before = fingerprint(state);
    expect(command(MAP, state, build())).toBe(false);
    expect(fingerprint(state)).toBe(before);
  });

  it('upgrades to the third level and no further; selling gives a part of everything back', () => {
    const state = newGame(MAP);
    state.gold = [1000];
    command(MAP, state, build());
    const order = { player: 0, ...spot } as const;
    expect(command(MAP, state, { type: 'upgrade', ...order })).toBe(true);
    expect(command(MAP, state, { type: 'upgrade', ...order })).toBe(true);
    expect(command(MAP, state, { type: 'upgrade', ...order })).toBe(false);
    const spent = TOWERS.arrow.reduce((sum, level) => sum + level.cost, 0);
    expect(state.gold).toEqual([1000 - spent]);
    command(MAP, state, { type: 'sell', ...order });
    expect(state.gold).toEqual([1000 - spent + Math.floor((spent * SELL_PERCENT) / 100)]);
    expect(state.towers).toEqual([]);
  });

  it("players have their own gold and cannot touch each other's towers", () => {
    const state = newGame(MAP, 2);
    command(MAP, state, build());
    expect(state.gold).toEqual([START_GOLD - 50, START_GOLD]);
    expect(allowed(MAP, state, { type: 'sell', player: 1, ...spot })).toBe(false);
    expect(allowed(MAP, state, { type: 'wave', player: 2 }), 'a player who is not there').toBe(false);
  });
});

describe('a wave', () => {
  it('starts only on a command, and an undefended keep falls', () => {
    const state = newGame(MAP);
    for (let i = 0; i < 500; i++) step(MAP, state);
    expect(state.phase).toBe('ready');
    expect(state.foes).toEqual([]);
    while (state.phase !== 'lost') {
      command(MAP, state, { type: 'wave', player: 0 });
      until(state, (s) => s.phase !== 'wave');
    }
    expect(state.lives).toBe(0);
    expect(state.wave).toBeLessThan(WAVES.length);
  });

  it('sends everyone it names, and pays when it is over', () => {
    const state = newGame(MAP);
    state.lives = 1000;
    command(MAP, state, { type: 'wave', player: 0 });
    until(state, (s) => s.phase !== 'wave');
    const count = WAVES[0]?.groups.reduce((sum, group) => sum + group.count, 0) ?? 0;
    expect(state.nextId - 1).toBe(count);
    expect(state.lives).toBe(1000 - count);
    expect(state.gold).toEqual([START_GOLD + (WAVES[0]?.reward ?? 0)]);
  });

  /** A wave under way with these enemies standing on the road, and nobody else to come. */
  const field = (foes: { kind: 'walker' | 'brute'; distance: number }[]) => {
    const state = newGame(MAP);
    state.gold = [1000];
    state.phase = 'wave';
    state.wave = 1;
    state.waveStep = -100_000;
    state.foes = foes.map((foe, i) => ({ ...foe, id: i + 1, maxHealth: 1000, health: 1000, moved: 0, slow: 0 }));
    return state;
  };

  it('a cannon hits the group and spares who is far; a bow hits one', () => {
    const group = [5, 5.3, 12].map((at) => ({ kind: 'walker' as const, distance: Math.round(at * UNIT) }));
    const hurt = (kind: 'arrow' | 'cannon') => {
      const state = field(group);
      command(MAP, state, build(kind));
      until(state, (s) => s.foes.some((foe) => foe.health < 1000));
      return state.foes.filter((foe) => foe.health < 1000).length;
    };
    expect(hurt('cannon')).toBe(2);
    expect(hurt('arrow')).toBe(1);
  });

  it('a tower leaves alone who is out of its reach', () => {
    const state = field([{ kind: 'walker', distance: 0 }]);
    command(MAP, state, build('arrow', spots(MAP).at(-1)));
    for (let i = 0; i < 60; i++) step(MAP, state);
    expect(state.shots).toEqual([]);
    expect(state.foes[0]?.health).toBe(1000);
  });

  it('a brute at the keep costs three lives', () => {
    const state = field([{ kind: 'brute', distance: MAP.length - 1 }]);
    step(MAP, state);
    expect(state.lives).toBe(START_LIVES - ENEMIES.brute.harm);
  });

  it('frost slows, and armour takes its part off each hit but never all of it', () => {
    const lone = (kind: 'walker' | 'shell') => {
      const state = newGame(MAP);
      state.gold = [1000];
      state.phase = 'wave';
      state.wave = 1;
      state.waveStep = -100_000;
      state.foes = [{ id: 1, kind, maxHealth: 1000, health: 1000, distance: 5 * UNIT, moved: 0, slow: 0 }];
      return state;
    };
    const frost = lone('walker');
    command(MAP, frost, build('frost'));
    until(frost, (s) => (s.foes[0]?.slow ?? 0) > 0);
    step(MAP, frost);
    expect(frost.foes[0]?.moved).toBe(ENEMIES.walker.speed >> 1);
    const shell = lone('shell');
    command(MAP, shell, build('arrow'));
    until(shell, (s) => (s.foes[0]?.health ?? 0) < 1000);
    expect(shell.foes[0]?.health).toBe(1000 - Math.max(1, (TOWERS.arrow[0]?.damage ?? 0) - ENEMIES.shell.armour));
  });
});

describe('a whole game', () => {
  const mixed = playBot(MAP, ['arrow', 'cannon', 'frost'], 6);

  it('is won by a sensible player, and lost by one with only bows, never upgraded', () => {
    expect(mixed.state.phase).toBe('won');
    expect(playBot(MAP, ['arrow'], 99).state.phase).toBe('lost');
  });

  it('lasts between 5 and 20 minutes of play at normal speed, building aside', () => {
    const minutes = mixed.state.step / STEPS_PER_SECOND / 60;
    expect(minutes).toBeGreaterThan(5);
    expect(minutes).toBeLessThan(20);
  });

  it('is the same game when its commands are played again, in whole numbers only', () => {
    const again = newGame(MAP);
    let next = 0;
    while (again.phase !== 'won' && again.phase !== 'lost') {
      while (mixed.log[next]?.[0] === again.step) command(MAP, again, mixed.log[next++]?.[1] as Command);
      step(MAP, again);
      if (again.step % 200 === 0) expect(numbers(again).every(Number.isInteger)).toBe(true);
    }
    expect(fingerprint(again)).toBe(fingerprint(mixed.state));
  });

  it('goes on the same from a save in the middle of a wave', () => {
    const run = (stop: number) => {
      let state = newGame(MAP);
      state.gold = [400];
      command(MAP, state, build('arrow'));
      command(MAP, state, build('cannon', spots(MAP)[1] as { q: number; r: number }));
      command(MAP, state, { type: 'wave', player: 0 });
      for (let i = 0; i < 400; i++) {
        if (i === stop) state = JSON.parse(JSON.stringify(state)) as State;
        step(MAP, state);
      }
      return fingerprint(state);
    };
    expect(run(150)).toBe(run(-1));
  });

  // The number is the game: it changes only when a rule or a value changes, and must be the same on every engine
  // (checked by hand in Node, Chromium and WebKit on 2026-12-28; co-op will need it checked on every change).
  it('has the fingerprint it is known by', () => {
    expect(fingerprint(mixed.state)).toMatchInlineSnapshot(`1221955660`);
  });

  it('START_LIVES are whole at the start', () => {
    expect(newGame(MAP).lives).toBe(START_LIVES);
  });
});
