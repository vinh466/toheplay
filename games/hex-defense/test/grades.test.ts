// "Dễ", "Vừa" and "Khó": how strong the enemies of a game are, from its start to its lamps (rules/grade.ts), and how one
// chooses it on the plate of an island.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { playerOf } from '../bots/player.ts';
import { gradesFor } from '../bots/strength.ts';
import { type Lamps, lampsOf } from '../client/campaign.ts';
import { createMenus } from '../client/menus.ts';
import { readSave, writeSave } from '../client/save.ts';
import { createSettings } from '../client/settings/store.ts';
import { copyFor } from '../client/ui/copy.ts';
import { GRADES, type GradeId } from '../content/grades.ts';
import { LAMPS, lampsAt } from '../content/lamps.ts';
import { FIRST_LEVEL, LEVELS } from '../content/levels.ts';
import { type Command, command, fingerprint, healthOf, newGame, type State, start, step } from '../rules/game.ts';
import { gradeIn } from '../rules/grade.ts';
import { canonical, type Level, readLevel } from '../rules/level.ts';
import { createTrials } from '../rules/trial.ts';
import { spots } from './bot.ts';
import { ledBy } from './lands.ts';

const LEVEL: Level = { ...FIRST_LEVEL, grades: { easy: 40, hard: 210 } };
const again = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const wave = (level: Level, state: State) => command(level, state, { type: 'wave', player: 0 });
/** Who came first, as strong as they were when they did. */
function firstOf(level: Level, grade: GradeId): number | undefined {
  const state = start(level, { grade });
  wave(level, state);
  while (state.foes.length === 0) step(level, state);
  return state.foes[0]?.maxHealth;
}

describe('the strength of a game', () => {
  it('is the health of everybody who comes, and of whom they call', () => {
    const { health } = LEVEL.waves[0] as Level['waves'][number];
    // A walker has so much at a hundred percent of everything.
    const plain = healthOf({ ...LEVEL, strength: 100 }, { ...LEVEL.waves[0], health: 100 } as never, 'walker');
    const at = (percent: number) => Math.floor((plain * health * LEVEL.strength * percent) / 1_000_000);
    expect(GRADES.map((grade) => firstOf(LEVEL, grade))).toEqual([at(40), at(100), at(210)]);
    expect(GRADES.map((grade) => firstOf(FIRST_LEVEL, grade))[1]).toBe(at(100));

    // Mother Slime leaves small ones behind, in the same wave.
    const led = { ...ledBy(FIRST_LEVEL, 'mother'), strength: 1000, grades: { hard: 300 } };
    const called = (grade: GradeId) => {
      const state = start(led, { grade });
      wave(led, state);
      state.towers = spots(led.map).map(({ q, r }) => ({
        ...{ q, r, kind: 'arrow' as const, player: 0, level: 2, spent: 0, cooldown: 0 },
      }));
      while (state.phase === 'wave' && !state.foes.some(({ kind }) => kind === 'slime')) step(led, state);
      return state.foes.find(({ kind }) => kind === 'slime')?.maxHealth ?? 0;
    };
    expect(called('hard') / called('middle')).toBeCloseTo(3, 1);
  });

  it('leaves nothing in a game at "Vừa", nor of a word nobody knows, which is the game there always was', () => {
    for (const grade of ['middle', 'nightmare', undefined] as never[]) {
      expect(fingerprint(start(LEVEL, { grade }))).toBe(fingerprint(newGame(LEVEL)));
      expect(start(LEVEL, { grade })).not.toHaveProperty('grade');
    }
    expect(start(LEVEL, { grade: 'hard' }).grade).toEqual({ id: 'hard', percent: 210 });
    expect(start({ ...LEVEL, grades: {} }, { grade: 'easy' }).grade).toEqual({ id: 'easy', percent: 50 });
  });

  it('stays what it was when the lab gives the level another number', () => {
    const begun = start(LEVEL, { grade: 'hard' });
    const later: Level = { ...LEVEL, grades: { hard: 150 } };
    const played = [LEVEL, later].map((level) => {
      const state = structuredClone(begun);
      wave(level, state);
      for (let i = 0; i < 300; i++) step(level, state);
      return fingerprint(state);
    });
    expect(played[0]).toBe(played[1]);
  });

  it('is the same in a game, in its save, and in a replay of it', () => {
    const orders: [at: number, order: Command][] = [];
    playerOf(FIRST_LEVEL)('good', 3, {
      grade: { id: 'hard', percent: FIRST_LEVEL.grades?.hard ?? 150 },
      tape: ({ step: at }, order) => orders.push([at, order]),
    });
    const play = (isKept: boolean) => {
      const rest = [...orders];
      let state = start(FIRST_LEVEL, { grade: 'hard' });
      for (let n = 0; state.phase !== 'won' && state.phase !== 'lost'; n++) {
        while (rest[0]?.[0] === state.step) command(FIRST_LEVEL, state, (rest.shift() as [number, Command])[1]);
        if (state.phase === 'ready') wave(FIRST_LEVEL, state);
        step(FIRST_LEVEL, state);
        if (!isKept || n % 1500 > 0) continue;
        const kept = readSave(again(writeSave({ ...readSave(undefined, LEVELS), game: state }, LEVELS)), LEVELS);
        expect(kept.dropped).toBe(false);
        state = kept.game as State;
      }
      return state;
    };
    const [whole, kept] = [play(false), play(true)];
    expect(gradeIn(kept)).toBe('hard');
    expect(fingerprint(kept)).toBe(fingerprint(whole));
    expect(whole.phase).toBe('won');
  });

  it('counts on the card of a tower too, at each strength anew', () => {
    const trials = createTrials(LEVEL);
    const counts = (from: typeof trials, grade: GradeId) =>
      spots(LEVEL.map).map((at) => from.worthOf(start(LEVEL, { grade }), at, 'arrow', 0));
    const all = GRADES.map((grade) => JSON.stringify(counts(trials, grade)));
    expect(new Set(all).size).toBe(3);
    // Who starts again at another strength is told nothing of before.
    expect(all).toEqual(GRADES.map((grade) => JSON.stringify(counts(createTrials(LEVEL), grade))));
  });

  it('is played by the bots as if the level were so strong', () => {
    const level: Level = { ...FIRST_LEVEL, strength: 50 };
    const play = playerOf(level);
    for (const who of ['weak', 'ordinary', 'good'] as const)
      expect(play(who, 2, { grade: { id: 'hard', percent: 160 } })).toEqual(play(who, 2, { strength: 80 }));
  });
});

describe('the numbers of a level', () => {
  const file = JSON.parse(readFileSync(new URL('../content/levels/first.json', import.meta.url), 'utf8'));
  const read = (grades: unknown) => readLevel({ ...file, grades });

  it('are read from its file, one of them or both', () => {
    expect(read({ hard: 205 }).level?.grades).toEqual({ hard: 205 });
    expect(read({ easy: 45, hard: 205 }).level?.grades).toEqual({ easy: 45, hard: 205 });
    const { grades: _grades, ...bare } = file;
    expect(readLevel(bare).level).not.toHaveProperty('grades');
  });

  it('are refused where they would turn "Dễ" and "Khó" round, or name a third', () => {
    for (const [grades, path] of [
      [{ easy: 101 }, 'grades.easy'],
      [{ easy: 0 }, 'grades.easy'],
      [{ hard: 99 }, 'grades.hard'],
      [{ hard: 150.5 }, 'grades.hard'],
      [{ middle: 100 }, 'grades.middle'],
    ] as const)
      expect(read(grades).faults, JSON.stringify(grades)).toContainEqual({ code: 'field', path });
  });

  it('are no part of its name, so that a game under way goes on after the lab was there', () => {
    expect(canonical({ ...file, grades: { hard: 300 } })).toBe(canonical({ ...file, grades: undefined }));
  });

  it('are as everywhere where that does what it shall, and else what does', async () => {
    const wins = (edge: number) => async (percent: number) => (percent <= edge ? 1 : 0);
    expect(
      await gradesFor(
        async () => 0.85,
        async () => 0.2,
      ),
    ).toEqual({ easy: 50, hard: 150 });
    expect(await gradesFor(wins(37), wins(190))).toEqual({ easy: 37, hard: 190 });
    expect(await gradesFor(wins(60), wins(120))).toEqual({ easy: 50, hard: 120 });
  });
});

describe('the strength in a save', () => {
  const won = (grade: GradeId, lives = FIRST_LEVEL.lives): State => ({
    ...start(FIRST_LEVEL, { grade }),
    ...{ phase: 'won', lives, wave: FIRST_LEVEL.waves.length },
  });
  const empty = readSave(undefined, LEVELS);

  it('lights the third lamp for a keep that was held at "Khó", and no other way', () => {
    expect(lampsOf(won('hard'), FIRST_LEVEL)).toEqual(['held', 'whole', 'hard']);
    expect(lampsOf(won('hard', 3), FIRST_LEVEL)).toEqual(['held', 'hard']);
    for (const grade of ['easy', 'middle'] as const) {
      expect(lampsOf(won(grade), FIRST_LEVEL)).toEqual(['held', 'whole']);
      expect(lampsAt(grade)).toEqual(['held', 'whole']);
    }
    expect(lampsAt('hard')).toEqual(LAMPS);
    // Another game than the map's own: no lamps, however strong.
    const chosen = { options: { forms: 2, each: 'any', aims: true, open: ['forms'] } } as const;
    const free = { ...won('hard'), options: { forms: 0, each: 'any', aims: true } } as never;
    expect(lampsOf(free, { ...FIRST_LEVEL, ...chosen })).toEqual([]);
  });

  it('of a game that was won before its lamps were written down gives them, also when the rules have changed since', () => {
    const save = again(writeSave({ ...empty, game: won('hard') }, LEVELS)) as Record<string, unknown>;
    expect(readSave(save, LEVELS).lamps).toEqual({ first: ['held', 'whole', 'hard'] });
    expect(readSave({ ...save, rules: 1 }, LEVELS).lamps).toEqual({ first: ['held', 'whole', 'hard'] });
  });

  it('is the one chosen last, and comes back also where only a newer game knows it', () => {
    expect(writeSave(empty, LEVELS), 'nothing was chosen yet').not.toHaveProperty('grade');
    for (const grade of ['hard', 'nightmare']) {
      const kept = readSave(again(writeSave({ ...empty, grade }, LEVELS)), LEVELS);
      expect(kept.grade).toBe(grade);
      expect(writeSave(kept, LEVELS)).toHaveProperty('grade', grade);
    }
    for (const grade of [3, null, '', 'x'.repeat(5000), { id: 'hard' }])
      expect(readSave({ ...(writeSave(empty, LEVELS) as object), grade }, LEVELS).grade).toBeUndefined();
  });

  it('must be one a game can have begun with', () => {
    const save = (grade: unknown) => {
      const game = { ...won('middle'), phase: 'ready', wave: 2, grade };
      return readSave(again(writeSave({ ...empty, game: game as never }, LEVELS)), LEVELS);
    };
    expect(save({ id: 'hard', percent: 210 }).game?.grade).toEqual({ id: 'hard', percent: 210 });
    for (const grade of [
      'hard',
      { id: 'hard' },
      { id: 'middle', percent: 100 },
      { id: 'hard', percent: 40 },
      { id: 'easy', percent: 0 },
      { id: 'hard', percent: 1e9 },
      { id: 'hard', percent: 150, more: 1 },
    ])
      expect(save(grade).game, JSON.stringify(grade)).toBeNull();
  });
});

describe('choosing on the plate of an island', () => {
  async function open({
    grade = 'middle' as GradeId,
    begun = undefined as GradeId | undefined,
    lamps = {} as Lamps,
    locale = 'vi' as 'vi' | 'en',
  }) {
    const [level, other] = LEVELS as [Level, Level];
    const seen = { level, grade, state: start(level, begun ? { grade: begun } : {}) };
    if (begun) seen.state.wave = 3;
    const begins: string[] = [];
    const said: string[] = [];
    const menus = createMenus({
      ...{ copy: copyFor(locale), session: { muted: false, setMuted: () => {} }, first: 'title' },
      settings: createSettings({ all: {}, maps: {} }, level.id, 'touch'),
      hud: { focus: () => true },
      now: () => ({ ...seen, lamps, pace: undefined, levels: LEVELS, isAll: true, isShort: false }),
      ...{ more: async () => {}, settle: () => {}, cross: (_way, act) => act() },
      sea: { places: () => LEVELS.map(() => ({ x: 100, y: 100 })), goTo: () => {} },
      choose: (id) => {
        seen.grade = id;
      },
      play: ({ id }) => {
        begins.push(`${id} at ${seen.grade}`);
        menus.begin();
      },
      say: (text) => said.push(text),
      ...{ learned: () => {}, turned: () => {}, adjusted: () => {}, changed: () => {} },
    });
    await menus.load();
    menus.turnTo('islands');
    const find = (id: string) => menus.things('')?.find((thing) => thing.id === id);
    const lit = () => GRADES.filter((id) => find(`grade-${id}`)?.isOn);
    const press = (id: string) => menus.presses[id]?.();
    return { menus, seen, begins, said, find, lit, press, level, other };
  }

  it('lights the one chosen last, and begins with the one that is lit', async () => {
    const { lit, press, begins, said, find } = await open({});
    expect(lit()).toEqual(['middle']);
    press('grade-hard');
    expect(lit()).toEqual(['hard']);
    expect(find('harbour')?.face).toMatchObject({ about: 'Quái khoẻ hơn nhiều. Giữ được là thêm một đèn.' });
    expect(said.at(-1)).toBe(find('sail')?.says);
    press('sail');
    expect(begins).toEqual(['first at hard']);
  });

  it('leaves a game under way its own, and asks before another strength takes its place', async () => {
    const { menus, lit, press, begins, find } = await open({ grade: 'easy', begun: 'hard' });
    expect(lit(), 'that of the game, not the one chosen last').toEqual(['hard']);
    expect(find('sail')?.says).toBe('Chơi tiếp. Đợt 4/10');
    press('grade-easy');
    expect(lit()).toEqual(['easy']);
    expect(find('sail')?.says).toBe('Vào đảo');
    press('sail');
    expect(begins).toEqual([]);
    expect(find('sail')?.says).toMatch(/^Bỏ ván dở\?/);
    press('grade-middle');
    expect(find('sail')?.says, 'another choice takes the question back').toBe('Vào đảo');
    press('grade-hard');
    expect(find('sail')?.says, 'its own again, and nothing is asked').toBe('Chơi tiếp. Đợt 4/10');
    press('sail');
    expect([menus.screen, begins]).toEqual(['play', []]);
  });

  it('offers none where the island is closed', async () => {
    const { press, find, lit } = await open({});
    press('after');
    expect(find('grade-hard')).toBeUndefined();
    expect(lit()).toEqual([]);
    expect(find('harbour')?.face).toMatchObject({ about: '' });
  });

  it('goes on as strong as one just played, for the same land and for the next', async () => {
    for (const [id, where] of [
      ['again', 'first'],
      ['next', 'ho-giua-lang'],
    ] as const) {
      const { seen, press, begins, menus } = await open({ grade: 'easy', begun: 'hard' });
      Object.assign(seen.state, { phase: 'won' });
      menus.turnTo('end');
      press(id);
      expect(begins).toEqual([`${where} at hard`]);
    }
  });

  it('is told on the title and in the pause, but for "Vừa"', async () => {
    for (const [begun, text] of [
      ['hard', 'Chơi tiếp. Đảo nhỏ · Khó · đợt 4/10'],
      ['middle', 'Chơi tiếp. Đảo nhỏ · đợt 4/10'],
    ] as const) {
      const { menus, find } = await open({ grade: 'easy', begun });
      menus.turnTo('title');
      expect(find('go')?.says).toBe(text);
      menus.turnTo('pause');
      const told =
        menus
          .things('')
          ?.map(({ says }) => says)
          .join(' ') ?? '';
      expect(told.includes('· Khó')).toBe(begun === 'hard');
    }
    const { seen, menus, find } = await open({ grade: 'easy' });
    menus.turnTo('title');
    expect(find('go')?.says).toBe('Chơi. Đảo nhỏ · Dễ');
    // Before the first wave too: there is no wave to tell it with.
    Object.assign(seen.state, { wave: 0, grade: { id: 'hard', percent: 150 } });
    menus.turnTo('pause');
    expect(find('title')?.says).toBe('Tạm dừng. Khó. ');
  });

  it('promises the third lamp only where it does not burn yet', async () => {
    for (const [locale, meaning, promise] of [
      ['vi', 'Quái khoẻ hơn nhiều.', ' Giữ được là thêm một đèn.'],
      ['en', 'Much stronger foes.', ' Hold them for one more lamp.'],
    ] as const) {
      // The first island has it, the next one has not.
      const { find, press } = await open({ locale, grade: 'hard', lamps: { first: ['held', 'hard'] } });
      const told = () => [find('harbour')?.face, find('grade-hard')?.says];
      const name = locale === 'vi' ? 'Khó' : 'Hard';
      expect(told()).toEqual([expect.objectContaining({ about: meaning + promise }), `${name}. ${meaning}${promise}`]);
      press('before');
      expect(told()).toEqual([expect.objectContaining({ about: meaning }), `${name}. ${meaning}`]);
    }
  });
});
