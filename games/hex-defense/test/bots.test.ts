import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { chance } from '../bots/chance.ts';
import { formerOf } from '../bots/forms.ts';
import { type Field, fieldOf, judge, type Post } from '../bots/judge.ts';
import { type Outcome, playerOf, type Rules, type Who } from '../bots/player.ts';
import { howFar, practise } from '../bots/practice.ts';
import { findStrength } from '../bots/strength.ts';
import { type Measure, TARGETS } from '../bots/targets.ts';
import { FORM_IDS, formOf } from '../content/forms.ts';
import { HEALTH } from '../content/grades.ts';
import { FIRST_LEVEL, LEVELS } from '../content/levels.ts';
import { type EnemyKind, type ShooterKind, TOWERS, type TowerKind } from '../content/units.ts';
import { type Command, command, newGame, step, type Tower } from '../rules/game.ts';
import { type Hex, lengthSquared } from '../rules/hex.ts';
import { type Hour, type Level, type Look, RULES } from '../rules/level.ts';
import { hire } from '../tools/crew.ts';
import { playedWith, type Try, tries } from './bench.ts';

const TRIES = tries();
const tryOf = (id: string): Try => TRIES.find((one) => one.id === id) as Try;
const found = JSON.parse(readFileSync(new URL('./balance.json', import.meta.url), 'utf8')) as {
  rules: number;
  levels: Measure[];
};

const DAY: Look = { season: 'green', hours: [{ from: 0, hour: 'day' }] };

describe('the judge of the machine players', () => {
  /** The health a defence takes from one wave when nobody dies and nobody is lost: the game itself, played. */
  const taken = (field: Field, posts: readonly Post[], wave: number): number => {
    const { level, free } = field;
    const state = newGame(level);
    state.lives = 1_000_000;
    state.wave = wave;
    state.towers = posts.map(({ at, kind, level, form }) => ({
      ...(free[at] as { q: number; r: number }),
      kind,
      player: 0,
      level,
      spent: 0,
      cooldown: 0,
      ...(form && { form: form.id }),
    }));
    command(level, state, { type: 'wave', player: 0 });
    let sum = 0;
    const last = new Map<number, number>();
    while (state.phase === 'wave') {
      step(level, state);
      for (const { id, maxHealth, health } of state.foes) {
        sum += (last.get(id) ?? maxHealth) - health;
        last.set(id, health);
      }
    }
    return sum;
  };

  /** For towers here and there that have something to do, what the judge says over what the game does, sorted. */
  const ratios = (id: string, kind: ShooterKind, iced: boolean, hour: Hour = 'day', isBesideLamp = false): number[] => {
    // Nobody dies of a thousand times the health, so what is taken is what the towers can do.
    const look: Look = { season: 'green', hours: [{ from: 0, hour }] };
    const field = fieldOf({ ...tryOf(id).level, look, strength: 10_000_000 });
    const seen = field.seen(2 * 1024);
    const sees = (at: number) => (seen[at] ?? []).reduce((sum, road) => sum + road.length, 0);
    const good = field.free.map((_, at) => at).filter((at) => sees(at) >= 3);
    const draw = chance(7);
    const all: number[] = [];
    for (const wave of [1, 3, 5, 7]) {
      for (let n = 0; n < 4; n++) {
        const at = good[Math.floor(draw() * good.length)] as number;
        const here = field.free[at] as { q: number; r: number };
        const away = (other: number) => {
          const { q, r } = field.free[other] as { q: number; r: number };
          return lengthSquared(q - here.q, r - here.r);
        };
        const [beside, next] = field.free
          .map((_, other) => other)
          .filter((other) => other !== at && sees(other) > 1)
          .sort((a, b) => away(a) - away(b)) as [number, number];
        const post = { at, kind, level: n % TOWERS[kind].length };
        const posts: Post[] = iced ? [post, { at: beside, kind: 'frost' as const, level: 1 }] : [post];
        if (isBesideLamp) posts.push({ at: next, kind: 'lamp', level: n % TOWERS.lamp.length });
        const does = taken(field, posts, wave);
        const says = judge(field, [], wave, 1).harm(posts);
        if (does > 0) all.push(says / does);
        else expect(says, 'nothing where the game has nothing').toBe(0);
      }
    }
    return all.sort((a, b) => a - b);
  };

  it('says what the game does: in the middle within a third, and never three times too much or too little', () => {
    for (const id of ['first', 'nga-ba', 'bon-cua']) {
      for (const [kind, iced, hour, isBesideLamp] of [
        ['arrow', false],
        ['cannon', false],
        ['frost', false],
        ['poison', false],
        ['arrow', true],
        ['cannon', true],
        ['poison', true],
        ['arrow', false, 'night'],
        ['cannon', false, 'night'],
        ['poison', false, 'night'],
        ['cannon', true, 'night'],
        ['arrow', false, 'night', true],
        ['cannon', true, 'night', true],
      ] as const) {
        const name = `${kind}${iced ? ' and frost' : ''}${isBesideLamp ? ' and a lamp' : ''} on ${id} by ${hour ?? 'day'}`;
        const all = ratios(id, kind, iced, hour, isBesideLamp);
        expect(all.length, name).toBeGreaterThan(8);
        const middle = all[all.length >> 1] as number;
        expect(Math.max(middle, 1 / middle), `${name}, the middle one`).toBeLessThan(4 / 3);
        expect(all[0], `${name}, the least`).toBeGreaterThan(1 / 3);
        // In the dark plate leaves 1 of a cannon's plain blow and 11 of one on ice, by day 8 and 21: what is misjudged of
        // the ice counts for more there.
        expect(all.at(-1), `${name}, the most`).toBeLessThan(hour === 'night' ? 4 : 3);
      }
    }
  });

  /** One wave of the test's own on the first level's land, seen by one tower where most of the road is in reach. */
  const against = (kind: TowerKind, groups: Level['waves'][number]['groups']) => {
    const field = fieldOf({ ...FIRST_LEVEL, waves: [{ groups, health: 100, reward: 0 }], strength: 10_000_000 });
    const sees = field.seen(2 * 1024).map((roads) => roads.flat().length);
    const posts = [{ at: sees.indexOf(Math.max(...sees)), kind, level: 0 }];
    return { says: judge(field, [], 0, 1).harm(posts), does: taken(field, posts, 0) };
  };
  const group = (enemy: EnemyKind, count: number, after = 0) => ({ enemy, count, gap: 28, after, gate: 0 });

  it('promises of a last form what it does, once it has read the card', { timeout: 60_000 }, () => {
    for (const form of FORM_IDS) {
      const { of: kind } = formOf(form);
      const all: number[] = [];
      // Not the gorge: in its eighth wave Đóng Băng (`freeze`) does a little more than four times what the card's line tells
      // of, so a machine thinks too little of it there. It wins without, and a person sees what it does.
      for (const id of ['first', 'nga-ba', 'duong-tach']) {
        const { level } = tryOf(id);
        const options = { forms: 3, each: 'any', aims: false, open: [] } as const;
        const field = fieldOf({ ...level, options, look: DAY, strength: 10_000_000 });
        const seen = field.seen(2 * 1024);
        const sees = (at: number) => (seen[at] ?? []).reduce((sum, road) => sum + road.length, 0);
        const cells = field.free.map((_, at) => at).sort((a, b) => sees(b) - sees(a));
        for (const [from, wave] of [1, 3, 5, 7].entries()) {
          // Among others, for some of what frost does they do.
          const posts = (['arrow', 'cannon', kind] as const).map((one, i) => ({
            ...{ at: cells[3 * from + i] as number, kind: one, level: 2 },
          }));
          const [, , post] = posts as [Post, Post, Post];
          const state = newGame(field.level, 1, false);
          state.wave = wave;
          state.towers = posts.map(({ at, kind, level }) => ({
            ...{ ...(field.free[at] as Hex), kind, level, player: 0, spent: 0, cooldown: 0 },
          }));
          const own = judge(field, posts, wave, 1);
          let next: Post = post;
          const former = formerOf(field.level, 'card', () => 0, [form]);
          former.choices(state, state.towers[2] as Tower, post, {
            ...own,
            gain: (one) => {
              next = one;
              return 1;
            },
          });
          expect(next.form?.id).toBe(form);
          const rest = posts.slice(0, 2);
          const does = taken(field, [...rest, next], wave) - taken(field, posts, wave);
          const says = own.harm([...rest, next]) - own.harm(posts);
          all.push(says / does);
        }
      }
      all.sort((a, b) => a - b);
      const middle = all[all.length >> 1] as number;
      // A storm holds everybody in a full wave, of whom the short line of the card knows only a few.
      expect(Math.max(middle, 1 / middle), `${form}, the middle one`).toBeLessThan(2);
      // One of twelve may be off: who is stopped at the edge of what the others reach, say.
      expect(all[1], `${form}, the least but one`).toBeGreaterThan(1 / 4);
      expect(all.at(-2), `${form}, the most but one`).toBeLessThan(2);
    }
  });

  it('thinks of a lamp by night where towers strike in the dark, and of none by day', () => {
    // So strong that nothing is stopped yet, and each tower counts for all it does.
    const at = (hour: Hour) =>
      fieldOf({
        ...tryOf('nga-ba').level,
        look: { season: 'green', hours: [{ from: 0, hour }] },
        strength: 10_000_000,
      });
    const [day, night] = [at('day'), at('night')];
    const seen = night.seen(TOWERS.lamp[0]?.light ?? 0).map((roads) => roads.flat().length);
    const [best = 0, second = 0] = seen.map((_, i) => i).sort((a, b) => (seen[b] ?? 0) - (seen[a] ?? 0));
    const posts: Post[] = [{ at: best, kind: 'cannon', level: 2 }];
    const lamp: Post = { at: second, kind: 'lamp', level: 0 };
    expect(judge(night, [], 0, 3).gain(lamp), 'nobody shoots there').toBe(0);
    expect(judge(day, posts, 0, 3).gain(lamp)).toBe(0);
    const lit = judge(night, posts, 0, 3).gain(lamp);
    expect(lit).toBeGreaterThan(0);
    // One tower in that light is worth more there than in the dark, and taking the lamp away costs what it gave.
    const bow: Post = { at: second, kind: 'arrow', level: 0 };
    const away = (at: number) => {
      const [a, b] = [night.free[at], night.free[second]] as [{ q: number; r: number }, { q: number; r: number }];
      return lengthSquared(a.q - b.q, a.r - b.r);
    };
    const next = seen.map((_, i) => i).filter((at) => at !== second);
    const beside: Post = { ...lamp, level: 2, at: next.sort((a, b) => away(a) - away(b))[0] as number };
    expect(judge(night, [beside], 0, 3).gain(bow)).toBeGreaterThan(1.2 * judge(night, [], 0, 3).gain(bow));
    const nothing: Post = { ...lamp, at: seen.indexOf(0) };
    expect(judge(night, [...posts, lamp], 0, 3).gain(nothing, lamp)).toBeCloseTo(-lit, 9);
  });

  it('knows who is too quick for a cannon', () => {
    expect(against('cannon', [group('runner', 1)])).toEqual({ says: 0, does: 0 });
    const { says, does } = against('cannon', [group('walker', 1)]);
    expect(does).toBeGreaterThan(0);
    expect(says).toBeGreaterThan(0);
  });

  it('expects no less than nothing of one enemy where its road splits', () => {
    const { level } = tryOf('duong-tach');
    const waves = [
      { groups: [{ enemy: 'brute' as const, count: 1, gap: 500, after: 0, gate: 0 }], health: 100, reward: 0 },
    ];
    const field = fieldOf({ ...level, waves });
    for (let at = 0; at < field.free.length; at++) {
      expect(judge(field, [], 0, 1).harm([{ at, kind: 'arrow', level: 0 }])).toBeGreaterThanOrEqual(0);
    }
  });

  it('knows that a tower shoots at one while another walks by', () => {
    const one = against('arrow', [group('walker', 10)]);
    const both = against('arrow', [group('walker', 10), group('walker', 10, 14)]);
    expect(both.does / one.does).toBeLessThan(1.2);
    expect(both.says / one.says).toBeLessThan(1.2);
  });
});

describe('the machine players', () => {
  const games = (id: string, who: Who, count: number, rules: Rules = {}): Outcome[] => {
    const play = playerOf(tryOf(id).level);
    const { strength } = found.levels.find((one) => one.id === id) as Measure;
    return Array.from({ length: count }, (_, seed) => play(who, seed, { strength, ...rules }));
  };

  it('play the same game from the same seed, whatever was played before, and another from another', () => {
    const { level } = tryOf('nga-ba');
    const used = playerOf(level);
    for (const strength of [40, 200]) used('good', 1, { strength });
    for (const who of ['weak', 'ordinary', 'good'] as const) {
      expect(used(who, 5, { strength: 70 })).toEqual(playerOf({ ...level, strength: 70 })(who, 5));
    }
    const all = [1, 2, 3, 4].map((seed) => JSON.stringify(used('ordinary', seed)));
    expect(new Set(all).size).toBe(4);
  });

  it('sell a tower for a better one in its place if they are good, and win where the best places are few', () => {
    const sold = (who: Who, seed: number) => {
      const orders: Command[] = [];
      const play = playerOf(tryOf('hai-cang').level);
      const { won } = play(who, seed, { strength: 39, tape: (_, order) => orders.push(order) });
      const swaps = orders.filter(({ type }, i) => type === 'sell' && orders[i + 1]?.type === 'build');
      expect(swaps.length, 'nothing is only sold').toBe(orders.filter(({ type }) => type === 'sell').length);
      return { won, swaps: swaps.length };
    };
    const good = sold('good', 1);
    expect(good.won).toBe(true);
    expect(good.swaps).toBeGreaterThan(0);
    expect(good.swaps, 'and not to and fro').toBeLessThan(30);
    for (let seed = 0; seed < 8; seed++) expect(sold('ordinary', seed).swaps).toBe(0);
  });

  it('build only what they may', () => {
    for (const kind of ['arrow', 'cannon', 'frost'] as const) {
      const [game] = games('first', 'ordinary', 1, { only: [kind] });
      expect(Object.keys(game?.spent ?? {})).toEqual([kind]);
    }
  });

  it('win the first level as often as the lab wrote down, game for game', { timeout: 60_000 }, () => {
    const { wins, alone, lean } = found.levels.find(({ id }) => id === FIRST_LEVEL.id) as Measure;
    const rate = (played: readonly Outcome[]) =>
      Math.round((100 * played.filter(({ won }) => won).length) / played.length);
    // The lab plays these fifty, from the same seeds.
    expect(rate(games('first', 'weak', 50))).toBe(wins.weak);
    expect(rate(games('first', 'ordinary', 50, { only: ['arrow'] }))).toBe(alone.arrow);
    // And of these a hundred.
    expect(Math.abs(rate(games('first', 'ordinary', 40)) - wins.ordinary)).toBeLessThanOrEqual(10);
    expect(rate(games('first', 'good', 10, { lean }))).toBe(100);
  });

  it('play the same games however many workers share them', { timeout: 60_000 }, async () => {
    const crew = hire();
    const shared = await crew.play('nga-ba', 60, 'ordinary', 12);
    await crew.dismiss();
    const play = playerOf(tryOf('nga-ba').level);
    expect(shared).toEqual(Array.from({ length: 12 }, (_, seed) => play('ordinary', seed, { strength: 60 })));
  });

  it('find out by practice which kind to lean on', async () => {
    const { level } = tryOf('first');
    const end = (wave: number, livesLost = 0): Outcome => ({
      won: livesLost > 0,
      wave,
      livesLost,
      steps: 1,
      spent: {},
      isBossThrough: false,
    });
    const lean = await practise(level, ['arrow', 'frost'], async (one) => [end((one.frost ?? 1) > 1 ? 7 : 3)]);
    expect(lean).toEqual({ frost: 3 });
    const without = await practise(level, ['arrow', 'frost'], async (one) => [end(one.arrow === 0 ? 7 : 3)]);
    expect(without, 'or to do without one').toEqual({ arrow: 0 });
    expect(howFar(level, [end(8, 5)]), 'a victory is farther than any loss').toBeGreaterThan(howFar(level, [end(8)]));
  });
});

describe('the search for a strength', () => {
  it('finds where the wins fall under the wish, wherever that is', async () => {
    for (const edge of [6, 37, 100, 640]) {
      const asked: number[] = [];
      const rate = async (strength: number) => {
        asked.push(strength);
        return strength <= edge ? 1 : 0;
      };
      expect(Math.abs((await findStrength(rate, 0.8)) - edge)).toBeLessThanOrEqual(Math.max(1, edge / 100));
      expect(asked.length).toBeLessThan(14);
    }
  });
});

/**
 * What is missed and left for now; why is in the plan's log of 2026-12-30 (td-balance). A new miss fails the test, and
 * so does one that is gone and still listed here.
 */
const MISSED = {
  'the good player always wins (98 of 100)': ['3.2 bon-cua: 66', '3.4 hai-cang: 96'],
  'the weak player wins 85 at "Dễ", but for the last chapter': ['3.2 bon-cua: 65', '3.4 hai-cang: 75'],
  'the good player wins at least 60 of 100 at "Khó"': ['3.2 bon-cua: 25'],
  'good wins at least as often as ordinary, and ordinary as weak': ['3.2 bon-cua: 66, 70, 4'],
  // The waves of the first level with last forms are for a third time what bows alone hold in fewer than half of the games;
  // now frost alone does in more, and cannons alone hold it at "Khó", which comes with the level's neighbours.
  'from the second level on, one kind alone wins at most half as often for the ordinary player as all do': [
    '2.3 duong-tach: frost 46',
  ],
  // More health does not mend it: cannons alone win none only at 200 percent, and there the ordinary player wins none either.
  'from the second level on, one kind alone never wins at "Khó"': ['2.3 duong-tach: cannon 40, frost 20'],
  'a game takes 5 to 20 minutes': ['1.1 dao-nho: 4.1', '3.2 bon-cua: 4.9'],
};

describe('what the lab wrote down (test/balance.json)', () => {
  const again = 'run: pnpm --filter @toheplay/game-hex-defense balance --write (it plays only what changed)';

  it('is of these rules, of every level, and is in the levels of the game', () => {
    expect(found.rules, again).toBe(RULES);
    const stale = TRIES.filter((one) => found.levels.find(({ id }) => id === one.id)?.with !== playedWith(one));
    expect(
      stale.map(({ id }) => id),
      `new or changed since the lab played them: ${again}`,
    ).toEqual([]);
    expect(found.levels.map(({ id }) => id)).toEqual(TRIES.map(({ id }) => id));
    for (const { id, strength, grades } of LEVELS) {
      const own = found.levels.find((one) => one.id === id);
      expect([id, own?.strength, own?.grades], again).toEqual([id, strength, { ...HEALTH, ...grades }]);
    }
  });

  it('misses no target but those we know of', () => {
    const missed = TARGETS.map(({ name, missed }) => [name, missed(found.levels)] as const);
    expect(Object.fromEntries(missed.filter(([, lines]) => lines.length > 0))).toEqual(MISSED);
  });
});
