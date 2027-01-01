// The film of a last form: a line of enemies and that tower, by the game's own rules, again and again (rules/film.ts), and
// how it is seen.
import { InstancedMesh, type Material } from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FORM_IDS, FORMS, type FormId } from '../content/forms.ts';
import { levelById } from '../content/levels.ts';
import { type Film, filmOf } from '../rules/film.ts';
import { fingerprint, healthOf, newGame, type State, start, type Tower } from '../rules/game.ts';
import { type Hex, lengthSquared } from '../rules/hex.ts';
import type { Level } from '../rules/level.ts';
import { createTrials } from '../rules/trial.ts';
import { spots } from './bot.ts';
import { sceneOn } from './drawing.ts';

const LEVEL = levelById('duong-tach') as Level;
const [CELL] = spots(LEVEL.map);
if (!CELL) throw new Error('no cell');
const standWith = (form: FormId) => ({ ...CELL, kind: FORMS[form].of, level: 2, player: 0, form });

describe('the film of a last form', () => {
  it('shows each at work in every round, and begins again', () => {
    for (const form of FORM_IDS) {
      const film = filmOf(LEVEL, 5, standWith(form));
      if (!film) throw new Error(form);
      const rounds: { hits: number; steps: number }[] = [];
      let was: State | undefined;
      for (let i = 0; i < 3000 && rounds.length < 3; i++) {
        const hits = film.next().filter(({ type }) => type === 'hit').length;
        if (film.state !== was) rounds.push({ hits: 0, steps: 0 });
        was = film.state;
        const round = rounds.at(-1);
        if (round) [round.hits, round.steps] = [round.hits + hits, round.steps + 1];
        for (const foe of film.state.foes) expect(film.sizeOf(foe)).toBeGreaterThanOrEqual(0);
      }
      const [first, second] = rounds;
      expect(rounds, form).toHaveLength(3);
      expect(first?.hits, form).toBeGreaterThan(3);
      expect(second, `${form}: the same each time`).toEqual(first);
      // Between 3 and 20 seconds, or one waits for it too long.
      expect(first?.steps, form).toBeGreaterThan(60);
      expect(first?.steps, form).toBeLessThan(400);
    }
  });

  it('brings enemies as strong as those of the wave ahead, with armour for one that goes through it', () => {
    const film = (form: FormId) => filmOf(LEVEL, 7, standWith(form))?.state.foes[0];
    expect(film('rain')).toMatchObject({ kind: 'walker', health: healthOf(LEVEL, 7, 'walker') });
    expect(film('owl')).toMatchObject({ kind: 'shell' });
    expect(film('storm'), 'it strikes many').toMatchObject({ kind: 'walker' });
  });

  it('takes the roads of a gate in turn, as the game does: past an arm comes every second one', () => {
    const { roads } = LEVEL.map;
    const far = ({ q, r }: Hex, road: number) =>
      Math.min(...(roads[road]?.cells ?? []).map((on) => lengthSquared(on.q - q, on.r - r)));
    for (const arm of [0, 1]) {
      const cell = LEVEL.map.cells.find(
        (one) => one.ground === 'grass' && far(one, arm) === 1 && far(one, 1 - arm) > 5 * 5,
      ) as Hex;
      const film = filmOf(LEVEL, 5, { ...standWith('rain'), q: cell.q, r: cell.r }) as Film;
      const [came, struck] = [new Map<number, number>(), new Set<number>()];
      for (const { state } = film; film.state === state; ) {
        const events = film.next();
        for (const { id, road } of state.foes) came.set(id, road);
        for (const event of events) if (event.type === 'hit') struck.add(event.id);
      }
      const others = [...came].filter(([, road]) => road !== arm);
      expect(
        [...came.keys()].filter((id) => id % 2 === 1).every((id) => came.get(id) === arm),
        'the first here',
      ).toBe(true);
      expect(others).toHaveLength(4);
      expect(others.filter(([id]) => struck.has(id))).toEqual([]);
      expect(struck.size).toBeGreaterThan(2);
    }
  });

  it('is none where the tower reaches no road', () => {
    const far = LEVEL.map.cells.find(
      ({ q, r, ground }) =>
        ground === 'grass' && !filmOf(LEVEL, 1, { ...standWith('oil'), q, r }) && Math.abs(q - (CELL?.q ?? 0)) > 2,
    );
    expect(far).toBeDefined();
  });

  it('is one film until another is asked for, and nothing of the game under way', () => {
    const state = newGame(LEVEL);
    state.towers = [{ ...standWith('rain'), form: undefined, spent: 0, cooldown: 0 } as unknown as Tower];
    const before = fingerprint(state);
    const trials = createTrials(LEVEL);
    const film = trials.filmOf(state, CELL, 'rain');
    for (let i = 0; i < 200; i++) film?.next();
    expect(trials.filmOf(state, CELL, 'rain')).toBe(film);
    expect(trials.filmOf(state, CELL, 'owl')).not.toBe(film);
    expect(fingerprint(state)).toBe(before);
    expect(trials.filmOf(newGame(LEVEL), CELL, 'rain'), 'no tower').toBeUndefined();
  });

  it('brings enemies as strong as the game has them, also when another game begins on the same land', () => {
    const trials = createTrials(LEVEL);
    const came = (['middle', 'hard', 'easy', 'middle'] as const).map((grade) => {
      const state = start(LEVEL, { grade });
      state.towers = [{ ...standWith('rain'), form: undefined, spent: 0, cooldown: 0 } as unknown as Tower];
      const own = healthOf({ ...LEVEL, strength: (LEVEL.strength * (state.grade?.percent ?? 100)) / 100 }, 1, 'walker');
      const health = trials.filmOf(state, CELL, 'rain')?.state.foes[0]?.health ?? 0;
      expect(health, grade).toBe(own);
      return health;
    });
    expect(new Set(came).size).toBe(3);
  });

  it('aims as the tower does: as its player said, or else as the form', () => {
    const state = newGame(LEVEL);
    const plays = (aim?: Tower['aim']) => {
      state.towers = [
        { ...CELL, ...{ kind: 'arrow', level: 2, player: 0, spent: 0, cooldown: 0 }, ...(aim && { aim }) },
      ];
      const film = createTrials(LEVEL).filmOf(state, CELL, 'bolt') as Film;
      expect(film.state.towers[0]?.aim).toBe(aim);
      return JSON.stringify(Array.from({ length: 200 }, film.next));
    };
    expect(plays('last'), 'others are struck').not.toBe(plays());
    expect(plays('keep')).toBe(plays());
  });

  it('can hold at a moment that shows the most', () => {
    for (const form of FORM_IDS) {
      const film = filmOf(LEVEL, 5, standWith(form));
      film?.hold();
      expect(film?.state.foes.length, form).toBeGreaterThan(0);
      const step = film?.state.step;
      film?.hold();
      expect(film?.state.step, 'and stays there').toBe(step);
    }
  });
});

describe('how it is seen', () => {
  afterEach(() => void vi.unstubAllGlobals());
  const filmed = async (calm: boolean, form: FormId = 'rain') => {
    const { scene, last } = sceneOn(LEVEL.map, { calm });
    scene.resize(600, 800);
    await scene.loadForms();
    const state = newGame(LEVEL);
    const film = filmOf(LEVEL, 5, standWith(form)) as Film;
    const preview = { hex: CELL, range: 0, as: 'mine', ghost: { kind: FORMS[form].of, level: 2, form } } as const;
    const pale = () =>
      last.scene.children
        .filter((each): each is InstancedMesh => each instanceof InstancedMesh && each.count > 0)
        .filter(({ material }) => (material as Material).transparent && 'emissive' in (material as Material))
        .reduce((sum, { count }) => sum + count, 0);
    return {
      ...{ scene, film, pale },
      draw: (now: number, isOn = true) =>
        scene.draw(state, 1, calm ? 0 : now, isOn ? { ...preview, film } : { ...preview, ghost: undefined }),
    };
  };

  it('is pale figures that walk by the clock on the wall, and none once nobody looks', async () => {
    const { scene, film, draw, pale } = await filmed(false);
    draw(1000);
    expect(pale()).toBeGreaterThan(0);
    expect(scene.busy).toBe(true);
    for (let now = 1100; now <= 2000; now += 100) draw(now);
    expect(film.state.step).toBe(20);
    draw(0);
    expect(film.state.step, 'a new size of the glass is no time').toBe(20);
    draw(9000);
    expect(film.state.step, 'a long gap is left out').toBe(22);
    draw(9100, false);
    expect(pale()).toBe(0);
    for (let now = 9200; now < 12_000; now += 100) draw(now, false);
    expect(scene.busy).toBe(false);
  });

  it('is one picture for who wants no motion', async () => {
    const { scene, film, draw, pale } = await filmed(true);
    draw(1000);
    const { step } = film.state;
    draw(5000);
    expect([film.state.step, pale() > 0, film.state.shots.length > 0]).toEqual([step, true, true]);
    expect(scene.busy).toBe(false);
  });
});
