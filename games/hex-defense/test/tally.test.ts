// The tallies (rules/tally.ts): what towers dealt is what enemies lost, in whole games on every land; and no game is
// another one for being counted.
import { describe, expect, it } from 'vitest';
import { LEVELS } from '../content/levels.ts';
import { ENEMIES, STEPS_PER_SECOND, TOWERS, type TowerKind } from '../content/units.ts';
import { type Command, command, type GameEvent, healthOf, newGame, type State, step } from '../rules/game.ts';
import { type Hex, hexDistance, hexKey, UNIT } from '../rules/hex.ts';
import type { Level } from '../rules/level.ts';
import { gotThrough, type Tally, type Work } from '../rules/tally.ts';
import { tries } from './bench.ts';
import { type Habits, playBot, spots } from './bot.ts';
import { CROSSROADS } from './known.ts';
import { sketches } from './sketches.ts';

const LEVEL = LEVELS[0] as Level;
/** The game's levels, the one with roads that join and split, and the lands of the bench that are no level yet. */
const ALL = [...LEVELS, CROSSROADS, ...tries().flatMap(({ level }) => (LEVELS.includes(level) ? [] : [level]))];
const PLANS: Readonly<Record<string, readonly [plan: readonly TowerKind[], width: number, habits?: Habits]>> = {
  mixed: [['arrow', 'cannon', 'frost'], 6],
  ice: [['frost', 'cannon'], 8],
  trader: [['frost', 'cannon', 'arrow'], 5, { sells: true }],
};
type Log = ReturnType<typeof playBot>['log'];

const sum = (all: readonly number[]): number => all.reduce((before, one) => before + one, 0);
const inAll = (record: Partial<Record<string, number>> = {}): number => sum(Object.values(record).map((n) => n ?? 0));
const tallyOf = ({ tally }: State): Tally => tally as Tally;
/** What the books say of a player over the whole game. */
const deedsOf = ({ waves }: Tally, player = 0) => {
  const all = waves.map(({ players }) => players[player]);
  const of = (what: 'felled' | 'held' | 'added') => sum(all.map((deeds) => deeds?.[what] ?? 0));
  return {
    dealt: sum(all.map((deeds) => inAll(deeds?.dealt))),
    felled: of('felled'),
    held: of('held'),
    added: of('added'),
  };
};
const uncounted = ({ tally: _tally, ...rest }: State): Omit<State, 'tally'> => rest;

/** Plays a log again; `before` sees each order, and `after` what each step did. */
function replay(
  level: Level,
  log: Log,
  state: State,
  after: (events: readonly GameEvent[]) => void,
  before: (order: Command) => void = () => {},
): State {
  let next = 0;
  while (state.phase !== 'won' && state.phase !== 'lost') {
    for (let order = log[next]; order?.[0] === state.step; order = log[next]) {
      before(order[1]);
      command(level, state, order[1]);
      next += 1;
    }
    after(step(level, state));
  }
  return state;
}

/** Counts by itself how much health all enemies lost: from the states, and from who fell. */
function createScale(level: Level) {
  let last = new Map<number, number>();
  const weighed = { lost: 0, felled: 0, through: 0 };
  return {
    weighed,
    weigh({ wave, foes }: State, events: readonly GameEvent[]): void {
      const now = new Map(foes.map(({ id, health }) => [id, health]));
      for (const { id, maxHealth, health } of foes) weighed.lost += (last.get(id) ?? maxHealth) - health;
      for (const event of events) {
        if (event.type !== 'kill') continue;
        // One may fall in the very step it came.
        weighed.lost += last.get(event.id) ?? healthOf(level, wave, event.kind);
        weighed.felled += 1;
        last.delete(event.id);
      }
      for (const id of last.keys()) if (!now.has(id)) weighed.through += 1;
      last = now;
    },
  };
}

describe('the sums', () => {
  it('are what the enemies lost, over whole games on every land', { timeout: 60_000 }, () => {
    const lands = sketches().map(({ name }) => name.replace('.json', ''));
    expect(ALL.map(({ id }) => id).sort(), 'every land, and each once').toEqual([...lands, CROSSROADS.id].sort());
    let added = 0;
    for (const level of ALL) {
      for (const [name, [plan, width, habits]] of Object.entries(PLANS)) {
        const what = `${level.id}, ${name}`;
        const state = newGame(level);
        const scale = createScale(level);
        const works: Work[] = [];
        let took = 0;
        replay(
          level,
          playBot(level, plan, width, habits).log,
          state,
          (events) => {
            scale.weigh(state, events);
            for (const event of events) if (event.type === 'hit') took += event.took;
          },
          (order) => {
            // The bot sells between waves, when nothing is in the air: no blow is without its tower.
            if (order.type === 'sell') works.push({ ...(tallyOf(state).towers[hexKey(order)] as Work) });
          },
        );
        const tally = tallyOf(state);
        works.push(...Object.values(tally.towers));
        const all = (part: 'all' | 'felled' | 'held' | 'added') => sum(works.map((work) => work[part] ?? 0));
        const deeds = deedsOf(tally);
        const { lost, felled, through } = scale.weighed;
        expect({ took, books: deeds.dealt, towers: all('all') }, what).toEqual({
          took: lost,
          books: lost,
          towers: lost,
        });
        expect({ books: deeds.felled, towers: all('felled') }, what).toEqual({ books: felled, towers: felled });
        expect([all('held'), all('added')], what).toEqual([deeds.held, deeds.added]);
        expect(inAll(gotThrough(tally)), `${what}: who got through`).toBe(through);
        expect(tally.waves, what).toHaveLength(state.wave);
        expect(Object.keys(tally.towers).sort(), what).toEqual(state.towers.map(hexKey).sort());
        added += deeds.added;
      }
    }
    expect(added, 'or this says nothing about ice').toBeGreaterThan(10_000);
  });

  it('are right for each of two players, who sell in the middle of a wave too', () => {
    const level = { ...LEVEL, gold: 900 };
    const state = newGame(level, 2);
    const scale = createScale(level);
    const kinds: readonly TowerKind[] = ['frost', 'cannon', 'arrow', 'cannon'];
    const places = spots(level.map).slice(0, 16);
    const [took, felled] = [
      [0, 0],
      [0, 0],
    ];
    const works: Work[] = [];
    // Each blow by itself: what is not the ice's is the shooter's, and the ice is the other's as often as one's own.
    while (state.phase !== 'won' && state.phase !== 'lost') {
      if (state.phase === 'ready') command(level, state, { type: 'wave', player: state.wave % 2 });
      if (state.step % 60 === 0) {
        const i = (state.step / 60) % places.length;
        const { q, r } = places[i] as Hex;
        const [player, kind] = [i % 2, kinds[(i >> 1) % kinds.length] as TowerKind];
        const work = tallyOf(state).towers[`${q},${r}`];
        if (state.step % 420 === 0 && command(level, state, { type: 'sell', player, q, r })) works.push(work as Work);
        else if (!command(level, state, { type: 'upgrade', player, q, r }))
          command(level, state, { type: 'build', player, q, r, kind });
      }
      const events = step(level, state);
      scale.weigh(state, events);
      for (const event of events) {
        if (event.type !== 'hit') continue;
        took[event.player] = (took[event.player] ?? 0) + event.took;
        if (event.isFall) felled[event.player] = (felled[event.player] ?? 0) + 1;
      }
    }
    const tally = tallyOf(state);
    const [one, two] = [deedsOf(tally, 0), deedsOf(tally, 1)];
    expect(one.dealt + two.dealt).toBe(scale.weighed.lost);
    expect([one.felled, two.felled]).toEqual(felled);
    expect(works.length, 'sold').toBeGreaterThan(5);
    expect(Math.min(one.added, two.added), 'both had ice that helped').toBeGreaterThan(0);
    // What ice made of a friend's blow is not the friend's.
    expect(one.dealt).not.toBe(took[0]);
    expect(Math.abs(one.dealt - (took[0] ?? 0))).toBeLessThanOrEqual(one.added + two.added);
    // Shots that were in the air when their tower went are in the books only.
    works.push(...Object.values(tally.towers));
    const byTowers = sum(works.map(({ all }) => all));
    expect(byTowers).toBeLessThan(scale.weighed.lost);
    expect(byTowers).toBeGreaterThan(scale.weighed.lost * 0.98);
  });
});

describe('a blow on ice', () => {
  const [near, ...others] = spots(LEVEL.map) as [Hex, ...Hex[]];
  const beside = others.find((hex) => hexDistance(hex, near) === 1) as Hex;
  /** Someone with armour under a frost tower of one player and a cannon of another, until the cannon breaks the ice. */
  const broken = (meanwhile: (state: State) => void = () => {}, health = 1000) => {
    const state = newGame(LEVEL, 2);
    state.gold = [1000, 1000];
    Object.assign(state, { phase: 'wave', wave: 1, waveStep: -100_000 });
    state.foes = [{ id: 1, kind: 'shell', road: 0, maxHealth: health, health, distance: 5 * UNIT, moved: 0, slow: 0 }];
    command(LEVEL, state, { type: 'build', player: 0, q: near.q, r: near.r, kind: 'frost' });
    while (!tallyOf(state).ice[1]) step(LEVEL, state);
    command(LEVEL, state, { type: 'build', player: 1, q: beside.q, r: beside.r, kind: 'cannon' });
    meanwhile(state);
    for (let i = 0; i < 100; i++) {
      const hit = step(LEVEL, state).find((event) => event.type === 'hit' && event.kind === 'cannon');
      if (hit?.type === 'hit') return { state, hit };
    }
    throw new Error('the cannon never struck');
  };
  const { damage, onIce } = TOWERS.cannon[0] as { damage: number; onIce: number };
  const { armour } = ENEMIES.shell;
  const [plain, gain] = [damage - armour, Math.floor((damage * onIce) / 100) - damage];

  it('gives the shooter what it does without ice, and the frost tower what the ice adds', () => {
    const { state, hit } = broken();
    expect(hit).toMatchObject({ took: plain + gain, added: gain, player: 1, isFall: false });
    expect(hexKey(hit.from)).toBe(hexKey(beside));
    const { waves, towers } = tallyOf(state);
    const [frost, cannon] = [towers[hexKey(near)], towers[hexKey(beside)]] as [Work, Work];
    expect(cannon).toEqual({ wave: plain, all: plain, felled: 0 });
    expect(frost.added).toBe(gain);
    expect(frost.all).toBe(waves[0]?.players[0]?.dealt.frost);
    expect(waves[0]?.players.map(({ added }) => added)).toEqual([gain, 0]);
    expect(waves[0]?.players[1]?.dealt).toEqual({ cannon: plain });
  });

  it('keeps it in the book of its player when the frost tower was sold meanwhile', () => {
    const sell = (state: State) => {
      state.shots = [];
      command(LEVEL, state, { type: 'sell', player: 0, q: near.q, r: near.r });
    };
    const { state } = broken(sell);
    const { waves, towers } = tallyOf(state);
    expect(Object.keys(towers)).toEqual([hexKey(beside)]);
    expect(waves[0]?.players[0]?.added).toBe(gain);
    // And another tower that was built there has no part in it.
    const { state: rebuilt } = broken((state) => {
      sell(state);
      command(LEVEL, state, { type: 'build', player: 0, q: near.q, r: near.r, kind: 'arrow' });
    });
    expect(tallyOf(rebuilt).waves[0]?.players[0]?.added).toBe(gain);
    expect(tallyOf(rebuilt).towers[hexKey(near)]?.added).toBeUndefined();
  });

  it('counts only the health that was left', () => {
    const { state, hit } = broken(() => {}, 30);
    const [left] = tallyOf(state).waves[0]?.players ?? [];
    const frost = TOWERS.frost[0]?.damage ?? 0;
    const lost = Math.max(1, frost - armour);
    expect(hit.took).toBeLessThanOrEqual(30 - lost);
    expect((left?.dealt.frost ?? 0) + hit.took - hit.added).toBeLessThanOrEqual(30);
  });

  it('is held for as long as it walks slowly, whoever shoots', () => {
    const { state } = broken();
    let slow = 0;
    const { held: before } = deedsOf(tallyOf(state));
    for (let i = 0; i < 40; i++) {
      if ((state.foes[0]?.slow ?? 0) > 0) slow += 1;
      step(LEVEL, state);
    }
    expect(slow).toBeGreaterThan(STEPS_PER_SECOND / 2);
    expect(deedsOf(tallyOf(state)).held - before).toBe(slow);
    expect(deedsOf(tallyOf(state), 1).held).toBe(0);
  });

  it('is no longer known when the enemy walks freely', () => {
    const { state } = broken();
    state.towers = [];
    state.shots = [];
    while ((state.foes[0]?.slow ?? 0) > 0) step(LEVEL, state);
    expect(tallyOf(state).ice).toEqual({});
  });
});

describe('a tower', () => {
  it('built where one was sold has no part in what the old one had in the air', () => {
    const [{ q, r }] = spots(LEVEL.map) as [Hex];
    const state = newGame(LEVEL);
    state.gold = [1000];
    Object.assign(state, { phase: 'wave', wave: 1, waveStep: -100_000 });
    const foe = { id: 1, kind: 'walker', road: 0, maxHealth: 1000, health: 1000, moved: 0, slow: 0 } as const;
    state.foes = [{ ...foe, distance: 5 * UNIT }];
    command(LEVEL, state, { type: 'build', player: 0, q, r, kind: 'cannon' });
    while (state.shots.length === 0) step(LEVEL, state);
    command(LEVEL, state, { type: 'sell', player: 0, q, r });
    command(LEVEL, state, { type: 'build', player: 0, q, r, kind: 'cannon' });
    // Its own first shot lands only after the old one's.
    while (state.foes[0]?.health === 1000) step(LEVEL, state);
    expect(tallyOf(state).towers[`${q},${r}`]?.all).toBe(0);
    expect(deedsOf(tallyOf(state)).dealt).toBe(TOWERS.cannon[0]?.damage);
    for (let i = 0; i < 20; i++) step(LEVEL, state);
    expect(tallyOf(state).towers[`${q},${r}`]?.all).toBe(TOWERS.cannon[0]?.damage);
  });

  it('begins each wave anew, and keeps the whole game', () => {
    const { state } = playBot(LEVEL, ['arrow', 'cannon', 'frost'], 6, { limit: 2500 });
    while (state.phase === 'wave') step(LEVEL, state);
    const before = structuredClone(tallyOf(state).towers);
    expect(sum(Object.values(before).map(({ wave }) => wave))).toBe(
      inAll(tallyOf(state).waves.at(-1)?.players[0]?.dealt),
    );
    command(LEVEL, state, { type: 'wave', player: 0 });
    for (const [key, { wave, all }] of Object.entries(tallyOf(state).towers))
      expect([wave, all]).toEqual([0, before[key]?.all]);
  });
});

describe('the game', () => {
  it('is step for step the same without a tally, and with a spoilt one', { timeout: 60_000 }, () => {
    const games = [...LEVELS, CROSSROADS].flatMap((level) =>
      Object.values(PLANS).map((plan) => [level, plan] as const),
    );
    for (const [level, [plan, width, habits]] of games) {
      const { log } = playBot(level, plan, width, habits);
      const [without, spoilt] = [newGame(level, 1, false), newGame(level)];
      const seen: string[] = [];
      replay(level, log, without, (events) => void seen.push(JSON.stringify([without, events])));
      expect(without.tally).toBeUndefined();
      let at = 0;
      const same = (state: State) => (events: readonly GameEvent[]) => {
        const now = JSON.stringify([uncounted(state), events]);
        if (now !== seen[at]) expect.fail(`${level.id}, step ${state.step}: ${now} is not ${seen[at]}`);
        at += 1;
      };
      const counted = newGame(level);
      replay(level, log, counted, same(counted));
      expect(at).toBe(seen.length);
      at = 0;
      replay(level, log, spoilt, (events) => {
        same(spoilt)(events);
        if (spoilt.step % 7 === 0) spoil(tallyOf(spoilt), spoilt.step);
      });
      expect(at).toBe(seen.length);
    }
  });
});

/** Every number another one, ice on whoever wears none, and towers that are not there. */
function spoil(tally: Tally, by: number): void {
  for (const { through, players } of tally.waves) {
    through.brute = by;
    for (const deeds of players)
      Object.assign(deeds, { dealt: { arrow: -by }, felled: by * by, held: -1, added: by / 3 });
  }
  for (const work of Object.values(tally.towers))
    Object.assign(work, { wave: -by, all: by * 1e9, felled: -1, since: 0 });
  for (let id = 0; id < 200; id += 3) tally.ice[id] = ['cannon', 0, `${by % 9},${by % 7}`];
  tally.towers[`${by % 9},${by % 7}`] = { wave: by, all: by, felled: by };
}

describe('the size', () => {
  it('is at most 4 kB for forty towers and twelve waves', () => {
    const { level } = tries().find(({ id }) => id === 'thung-lung') as { level: Level };
    const rich = { ...level, gold: 9000 };
    const { state } = playBot(rich, ['arrow', 'cannon', 'frost'], 40);
    expect(state.wave).toBe(12);
    expect(state.towers.length).toBeGreaterThanOrEqual(40);
    const bytes = JSON.stringify(state.tally).length;
    expect(bytes).toBeLessThan(4096);
  });
});
