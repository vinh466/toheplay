// What a dart leaves in an enemy (content/units.ts, `poison`): so much health each second, for so long, armour or not.
import { describe, expect, it } from 'vitest';
import { isState } from '../client/save.ts';
import { CALM, statsOf } from '../content/forms.ts';
import { ENEMIES, type Poison, rangeOf, type Shooter, TOWERS, type TowerKind } from '../content/units.ts';
import { command, type Foe, fingerprint, type GameEvent, type State, start, step, type Venom } from '../rules/game.ts';
import { type Hex, hexKey } from '../rules/hex.ts';
import type { Level } from '../rules/level.ts';
import { inTheDark, isNight } from '../rules/light.ts';
import { createTrials } from '../rules/trial.ts';
import { LINE_IDS } from '../rules/worth.ts';
import { playBot, spots } from './bot.ts';
import { at, away, FIRST, field, HEALTH, hitsIn, LEVEL, nearest, raise, rich, SPOTS, until } from './field.ts';
import { WITH_POISON } from './known.ts';

const [spot, second, third] = SPOTS as [Hex, Hex, Hex];
const HERE = nearest(spot);
const LEVELS = TOWERS.poison as readonly (Shooter & { readonly poison: Poison })[];
const [weak, , strong] = LEVELS as [(typeof LEVELS)[number], unknown, (typeof LEVELS)[number]];
const { every, lasts } = strong.poison;
const TIMES = lasts / every;

/** One who does not walk away. */
const still = (state: State): Foe => {
  for (const foe of state.foes) foe.still = 100_000;
  return state.foes[0] as Foe;
};
/** Nobody shoots any more, and nothing is in the air. */
const disarm = (state: State) => {
  for (const tower of state.towers) tower.cooldown = 100_000;
  state.shots = [];
};
/** What the poison takes from now on, and at which step after now. */
function bites(state: State, steps: number, level: Level = LEVEL) {
  return Array.from({ length: steps }, (_, i) => hitsIn(step(level, state)).map((hit) => ({ after: i + 1, hit })))
    .flat()
    .filter(({ hit }) => hit.isPoison);
}
const venom = (state: State, level: number, left: number, from: Hex = spot): Venom => ({
  ...{ kind: 'poison', level, player: 0, from: { q: from.q, r: from.r } },
  ...{ fired: state.step - 5, until: state.step + left },
});

describe('the tower that poisons', () => {
  it('has whole numbers, hurts nobody by its dart, and works at every level at the same moments for as long', () => {
    for (const [i, { poison, damage, splash, slow, onIce, range, cost }] of LEVELS.entries()) {
      expect([...Object.values(poison), range, cost].every(Number.isSafeInteger)).toBe(true);
      expect({ damage, splash, slow, onIce }).toEqual({ damage: 0, splash: 0, slow: 0, onIce: 100 });
      expect([poison.every, poison.lasts]).toEqual([every, lasts]);
      const before = LEVELS[i - 1];
      if (before) expect(poison.damage).toBeGreaterThan(before.poison.damage);
    }
    expect(lasts % every).toBe(0);
  });

  it('reaches no farther than others: every card watches the road for as far as the farthest reach', () => {
    const others = (Object.keys(TOWERS) as TowerKind[]).filter((kind) => kind !== 'poison');
    const farthest = Math.max(...others.flatMap((kind) => TOWERS[kind].map(rangeOf)));
    for (const { range } of LEVELS) expect(range).toBeLessThanOrEqual(farthest);
  });
});

describe('a dart', () => {
  it('takes nothing where it lands, and then the same each second, whatever armour it meets', () => {
    for (const kind of ['walker', 'shell', 'boulder'] as const) {
      const state = field([{ along: HERE, kind }], [[spot, 'poison']]);
      const foe = still(state);
      const landing = until(state, 'landed');
      expect(hitsIn(landing), kind).toEqual([]);
      expect(foe.health).toBe(HEALTH);
      disarm(state);
      const seen = bites(state, lasts + 50);
      expect(seen.map(({ after }) => after)).toEqual(Array.from({ length: TIMES }, (_, i) => (i + 1) * every));
      for (const { hit } of seen)
        expect(hit).toMatchObject({
          ...{ kind: 'poison', from: { q: spot.q, r: spot.r }, took: strong.poison.damage },
          ...{ isBlunted: false, brokeIce: false, added: 0 },
        });
      expect(foe.health).toBe(HEALTH - TIMES * strong.poison.damage);
      expect(foe, 'nothing of it is left').not.toHaveProperty('poison');
    }
  });

  it('does not add to another, but makes it last longer, and it goes on at the same moments', () => {
    const state = field([{ along: HERE }], [[spot, 'poison']]);
    still(state);
    until(state, 'landed');
    disarm(state);
    const own = { kind: 'poison', level: 2, player: 0, target: 1, at: { q: 0, r: 0 }, fired: state.step } as const;
    const from = { q: second.q, r: second.r };
    state.shots = [{ ...own, from, lands: state.step + every + 7 }];
    const seen = bites(state, 3 * lasts);
    // The second came 8 steps after the first had worked once, so it makes it last one time longer and no more.
    expect(seen.map(({ after }) => after)).toEqual(Array.from({ length: TIMES + 1 }, (_, i) => (i + 1) * every));
    expect(seen.map(({ hit }) => hexKey(hit.from))).toEqual(seen.map((_, i) => hexKey(i === 0 ? spot : second)));
    expect(new Set(seen.map(({ hit }) => hit.took))).toEqual(new Set([strong.poison.damage]));
  });

  it('is never put off by others that follow closely', () => {
    const state = field(
      [{ along: HERE }],
      [
        [spot, 'poison'],
        [second, 'poison'],
        [third, 'poison'],
      ],
    );
    still(state);
    until(state, 'landed');
    expect(bites(state, 10 * every).map(({ after }) => after % every)).toEqual(Array(10).fill(0));
  });

  it('gives way to a stronger poison, and does nothing to one', () => {
    for (const [now, then] of [
      [0, 2],
      [2, 0],
    ] as const) {
      const state = field([{ along: HERE }]);
      const foe = still(state);
      foe.poison = venom(state, now, lasts - 1);
      const old = { ...foe.poison };
      const own = { kind: 'poison', player: 0, target: 1, at: { q: 0, r: 0 }, fired: state.step } as const;
      state.shots = [{ ...own, level: then, from: { q: second.q, r: second.r }, lands: state.step + 30 }];
      const took = bites(state, 2 * lasts).map(({ hit }) => hit.took);
      if (then > now) {
        expect(took.slice(0, 2)).toEqual([weak.poison.damage, strong.poison.damage]);
        expect(new Set(took.slice(1)).size).toBe(1);
        expect(took.length).toBeGreaterThan(TIMES);
      } else expect([took, old.level]).toEqual([Array(TIMES).fill(strong.poison.damage), 2]);
    }
  });

  it('is for one who has no poison yet, whatever the tower aims at; and of two towers none wastes one', () => {
    const line = [{ along: HERE - 1 }, { along: HERE }, { along: HERE + 1 }];
    const state = field(line, [
      [spot, 'poison'],
      [second, 'poison'],
    ]);
    still(state);
    until(state, 'shot');
    expect(
      state.shots.map(({ target }) => target),
      'loaded together',
    ).toEqual([3, 2]);
    const other = field(line, [[spot, 'poison']]);
    still(other);
    command(LEVEL, other, { type: 'aim', ...at(spot), aim: 'last' });
    (other.foes[0] as Foe).poison = venom(other, 0, lasts - 1);
    until(other, 'shot');
    expect(other.shots[0]?.target).toBe(2);
    const all = field(line, [[spot, 'poison']]);
    still(all);
    for (const foe of all.foes) foe.poison = venom(all, 2, lasts - 1);
    until(all, 'shot');
    expect(all.shots[0]?.target, 'all have some: then as it aims').toBe(3);
  });

  it('lets those pass who are too quick for frost, and takes who walks behind them', () => {
    const quick = [{ along: HERE + 1, kind: 'runner' as const }, { along: HERE }];
    const state = field(quick, [[spot, 'poison']]);
    still(state);
    until(state, 'shot');
    expect(state.shots.map(({ target }) => target)).toEqual([2]);
    const alone = field(quick.slice(0, 1), [[spot, 'poison']]);
    still(alone);
    for (let i = 0; i < 100; i++) expect(step(LEVEL, alone)).toEqual([]);
  });

  it('is for nobody who is at the keep before it worked once, by the pace each really has', () => {
    const end = FIRST.at(-1) as Hex;
    const [last] = spots(LEVEL.map).sort((a, b) => away(a, end) - away(b, end)) as [Hex];
    const { length } = LEVEL.map.roads[0] as { length: number };
    const { flight } = strong;
    const ways: Readonly<Record<string, Partial<Foe>>> = {
      'one who walks freely': {},
      'one in ice for a while': { slow: 11 },
      'one in ice all the way': { slow: 90 },
      'one whom frost stopped': { slow: 90, still: CALM + 9 },
      'a boss that runs': { kind: 'boulder', done: 1 },
    };
    for (const [who, more] of Object.entries(ways)) {
      const stand = (distance: number, towers: Parameters<typeof field>[1]) => {
        const state = field([{ along: 0 }], towers);
        Object.assign(state.foes[0] as Foe, { ...more, distance });
        return state;
      };
      // It walks before the tower looks; then the dart flies, and the poison works for the first time.
      const walked = stand(0, []);
      for (let i = 0; i < 1 + flight + every; i++) step(LEVEL, walked);
      const way = walked.foes[0]?.distance ?? 0;
      const seen = [way, way + 1].map((left) => {
        const state = stand(length - left, [[last, 'poison']]);
        const events = Array.from({ length: 200 }, () => step(LEVEL, state)).flat();
        return {
          shots: events.filter(({ type }) => type === 'shot').length,
          bites: hitsIn(events).length,
          isThrough: events.some(({ type }) => type === 'leak'),
        };
      });
      expect(seen, who).toEqual([
        { shots: 0, bites: 0, isThrough: true },
        { shots: 1, bites: 1, isThrough: true },
      ]);
    }
  });
});

describe('poison at work', () => {
  it('pays its player and its tower for who falls of it, and lets a boss call when its quarter is gone', () => {
    const state = field([{ along: HERE, kind: 'mother', health: 4 * strong.poison.damage }], [[spot, 'poison']]);
    const foe = still(state);
    const [before = 0] = state.gold;
    until(state, 'landed');
    disarm(state);
    const events: GameEvent[] = [];
    const young: number[] = [];
    while (foe.health > 0) {
      events.push(...step(LEVEL, state));
      young.push(state.foes.length - 1);
      expect(
        state.foes.filter(({ kind, poison }) => kind === 'slime' && poison),
        'her young have none',
      ).toEqual([]);
    }
    expect(Math.max(...young)).toBeGreaterThan(5);
    expect(hitsIn(events).at(-1)).toMatchObject({ isPoison: true, isFall: true });
    expect(state.gold[0]).toBe(before + ENEMIES.mother.gold);
    expect(state.tally?.towers[hexKey(spot)]).toMatchObject({ all: 4 * strong.poison.damage, felled: 1 });
    expect(state.tally?.waves[0]?.players[0]?.dealt).toEqual({ poison: 4 * strong.poison.damage });
  });

  it('goes on when its tower is sold, and is no work of one that is built there', () => {
    const state = field([{ along: HERE }], [[spot, 'poison']]);
    const foe = still(state);
    until(state, 'landed');
    command(LEVEL, state, { type: 'sell', ...at(spot) });
    raise(state, spot, 'poison');
    disarm(state);
    bites(state, lasts);
    expect(foe.health).toBe(HEALTH - TIMES * strong.poison.damage);
    expect(state.tally?.towers[hexKey(spot)]).toMatchObject({ all: 0 });
    expect(state.tally?.waves[0]?.players[0]?.dealt).toEqual({ poison: TIMES * strong.poison.damage });
  });

  it('takes as much from one in ice, more in brittle ice, and less in the dark', () => {
    const { damage } = strong.poison;
    const took = (more: Partial<Foe>, level: Level = LEVEL) => {
      const state = field([{ along: HERE }]);
      Object.assign(still(state), { ...more, poison: venom(state, 2, lasts) });
      return bites(state, every + 1, level)[0]?.hit;
    };
    expect(took({ slow: 1000 })).toMatchObject({ took: damage, added: 0, brokeIce: false });
    const more = Math.floor((damage * 130) / 100);
    expect(took({ slow: 1000, brittle: 30 })).toMatchObject({ took: more, added: more - damage });
    const night: Level = { ...LEVEL, look: { ...LEVEL.look, hours: [{ from: 0, hour: 'night' }] } };
    expect(isNight(night.look, 1)).toBe(true);
    expect(took({}, night)).toMatchObject({ took: inTheDark(damage), isDark: true });
  });
});

describe('a whole game with poison', () => {
  const { log, state: last } = playBot(WITH_POISON, ['poison', 'arrow', 'frost', 'cannon'], 9, { sells: true });

  it('reads from a save at each step of it, and ends the same', () => {
    let state = start(WITH_POISON, {});
    let next = 0;
    let poisoned = 0;
    while (state.phase !== 'won' && state.phase !== 'lost') {
      for (let order = log[next]; order?.[0] === state.step; order = log[next]) {
        command(WITH_POISON, state, order[1]);
        next += 1;
      }
      step(WITH_POISON, state);
      poisoned += state.foes.filter(({ poison }) => poison).length;
      if (state.step % 3 !== 0) continue;
      const kept: unknown = JSON.parse(JSON.stringify(state));
      if (!isState(kept, WITH_POISON)) expect.fail(`step ${state.step} does not read: ${JSON.stringify(state)}`);
      state = kept;
    }
    expect(poisoned).toBeGreaterThan(1000);
    expect(fingerprint(state)).toBe(fingerprint(last));
  });
});

describe('a save', () => {
  it('has no poison that these rules do not make', () => {
    const state = field([{ along: HERE }], [[spot, 'poison']]);
    until(state, 'landed');
    expect(isState(state, LEVEL)).toBe(true);
    const [foe] = state.foes as [Foe];
    const { poison } = foe as { poison: Venom };
    const of = (change: object, level: Level = LEVEL) =>
      isState({ ...state, foes: [{ ...foe, poison: { ...poison, ...change } }] }, level);
    expect(of({})).toBe(true);
    for (const [what, wrong] of Object.entries({
      'that works too long': { until: state.step + lasts },
      'that is over': { until: state.step - 1 },
      'of half a step': { until: state.step + 0.5 },
      'of another tower': { kind: 'arrow' },
      'of a lamp': { kind: 'lamp', level: 0 },
      'of a tower nobody knows': { kind: 'constructor' },
      'of a level there is not': { level: LEVELS.length },
      "of somebody else's": { player: 1 },
      'from nowhere': { from: { q: 0.5, r: 0 } },
      'shot at no time': { fired: null },
      'of a last form': { form: 'oil' },
      'of a form nobody knows': { form: 'zzz' },
      'of a form that is no word': { form: 7 },
    }))
      expect(of(wrong), what).toBe(false);
    const quick = { ...foe, kind: 'runner', poison };
    expect(isState({ ...state, foes: [quick] }, LEVEL), 'in one whom no dart catches').toBe(false);
    for (const nothing of [null, 0, [], 'yes'])
      expect(isState({ ...state, foes: [{ ...foe, poison: nothing }] }, LEVEL), `${nothing}`).toBe(false);
    const without: Level = { ...LEVEL, towers: LEVEL.towers.filter((kind) => kind !== 'poison') };
    const bare = { ...state, towers: [], shots: [] };
    expect(isState({ ...bare, foes: [{ ...foe, poison }] }, without), 'where nobody can build it').toBe(false);
  });
});

describe('the card of the tower that poisons', () => {
  it('grows with its level, is the same for those in armour, and counts that two share their work', () => {
    const { worthOf } = createTrials(LEVEL);
    const worths = LEVELS.map((_, level) => worthOf(rich(), spot, 'poison', level));
    for (const line of LINE_IDS) {
      const of = worths.map((worth) => worth[line]);
      expect(of).toEqual(of.toSorted((a, b) => a - b));
      expect(of[0]).toBeGreaterThan(0);
    }
    const beside = rich();
    for (const hex of [second, third]) raise(beside, hex, 'poison');
    // A single large one has room for no more than one poison.
    expect(worthOf(beside, spot, 'poison', 2).large).toBeLessThan((worths[2]?.large ?? 0) / 2);
    expect(statsOf({ kind: 'poison', level: 2 })).toBe(strong);
  });
});
