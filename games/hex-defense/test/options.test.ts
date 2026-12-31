// What a map allows beyond towers of three levels (rules/options.ts): how a level says it, whose word holds, and that no
// save says otherwise. Each line of the table in docs/architecture/hex-defense.md §14 is a test.
import { describe, expect, it } from 'vitest';
import { isState } from '../client/save.ts';
import { LEVELS } from '../content/levels.ts';
import type { State } from '../rules/game.ts';
import { newGame, start } from '../rules/game.ts';
import { type Level, readLevel } from '../rules/level.ts';
import { formsFor, type MapOptions, OPTION_IDS, OPTIONS, type Options, optionsFor } from '../rules/options.ts';
import { CROSSROADS } from './known.ts';
import crossroads from './levels/crossroads.json' with { type: 'json' };

const BASE: Options = { forms: 3, each: 'once', aims: true };
const OTHER: Options = { forms: 0, each: 'any', aims: false };
const read = (options: unknown) => readLevel({ ...crossroads, play: { ...crossroads.play, options } });
const withOptions = (options: MapOptions): Level => ({ ...CROSSROADS, options });
const saved = (state: State): State => JSON.parse(JSON.stringify(state)) as State;

describe('a level', () => {
  it('that says nothing of it has no last forms and no aims, whatever is chosen, and nothing of it in its games', () => {
    const without = [...LEVELS, CROSSROADS].filter((level) => !level.options);
    expect(without.length, 'most levels are played as before').toBeGreaterThan(4);
    for (const level of without) {
      expect(start(level, BASE)).toEqual(newGame(level));
      expect(newGame(level)).not.toHaveProperty('options');
      expect(formsFor('arrow', newGame(level).options)).toEqual([]);
    }
  });

  it('says how many forms, how many of each and whether one aims, and which of these are open', () => {
    const all = { forms: 2, each: 'any', aims: false, open: ['forms', 'aims'] };
    expect(read(all).level?.options).toEqual(all);
    expect(read({ forms: 0 }).level?.options).toEqual({ ...BASE, forms: 0, open: [] });
  });

  it('has a fault for each value that is none', () => {
    const wrong = (path: string) => [{ code: 'field', path: `play.options${path}` }];
    for (const [options, path] of [
      [7, ''],
      [null, ''],
      [{ forms: 1 }, '.forms'],
      [{ forms: '3' }, '.forms'],
      [{ each: 'twice' }, '.each'],
      [{ aims: 1 }, '.aims'],
      [{ towers: 3 }, '.towers'],
      [{ open: 'forms' }, '.open'],
      [{ open: [] }, '.open'],
      [{ open: ['forms', 'gold'] }, '.open.1'],
      [{ open: ['forms', 'forms'] }, '.open'],
    ] as const)
      expect(read(options).faults, JSON.stringify(options)).toEqual(wrong(path));
  });
});

describe('whose word holds', () => {
  it("the map's, where it locks one, whatever whoever starts the game chose", () => {
    for (const id of OPTION_IDS) {
      const map: MapOptions = { ...BASE, open: OPTION_IDS.filter((other) => other !== id) };
      expect(start(withOptions(map), OTHER).options, id).toEqual({ ...OTHER, [id]: BASE[id] });
    }
  });

  it("then theirs who start the game, then the map's own", () => {
    for (const id of OPTION_IDS) {
      const map: MapOptions = { ...OTHER, open: [id] };
      expect(start(withOptions(map), { [id]: BASE[id] }).options, id).toEqual({ ...OTHER, [id]: BASE[id] });
      expect(start(withOptions(map), {}).options, id).toEqual(OTHER);
    }
  });

  it("then the base, where the map leaves one out; and a value nobody knows falls through to the map's", () => {
    const level = read({ open: ['forms'] }).level as Level;
    expect(start(level, {}).options).toEqual(BASE);
    expect(optionsFor(level.options, { forms: 9 })).toEqual(BASE);
    expect(optionsFor(level.options, { forms: 2 })).toEqual({ ...BASE, forms: 2 });
  });
});

describe('a save', () => {
  it('goes on with what was chosen where the map leaves it open', () => {
    const level = withOptions({ ...BASE, open: ['forms', 'aims'] });
    const state = start(level, { forms: 2, aims: false });
    expect(isState(saved(state), level)).toBe(true);
    expect(state.options).toEqual({ ...BASE, forms: 2, aims: false });
  });

  it('cannot change what is locked, nor bring options to a map without them, nor leave them out', () => {
    for (const id of OPTION_IDS) {
      const level = withOptions({ ...BASE, open: OPTION_IDS.filter((other) => other !== id) });
      const state = saved(newGame(level));
      for (const value of OPTIONS[id]) {
        const changed = { ...state, options: { ...state.options, [id]: value } };
        expect(isState(changed, level), `${id} is ${value}`).toBe(value === BASE[id]);
      }
    }
    const open = withOptions({ ...BASE, open: [...OPTION_IDS] });
    const { options, ...without } = saved(newGame(open));
    expect(isState(without, open)).toBe(false);
    expect(isState({ ...without, options }, CROSSROADS)).toBe(false);
    for (const wrong of [null, {}, { ...BASE, forms: 1 }, { ...BASE, more: 1 }, { forms: 3 }])
      expect(isState({ ...without, options: wrong }, open), JSON.stringify(wrong)).toBe(false);
  });
});
