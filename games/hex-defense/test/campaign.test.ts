// The road of islands with one level, two and sixteen, and what of it lies in the save: read from the released version 2,
// from this one and from one that does not exist yet.
import { readFileSync } from 'node:fs';
import { inspectSaveData, manifestSchema } from '@toheplay/contract';
import { describe, expect, it } from 'vitest';
import {
  frontier,
  hasBuilt,
  isFirstTime,
  islandsOf,
  type Lamps,
  lampsOf,
  nextAfter,
  offerOf,
  withLamps,
} from '../client/campaign.ts';
import { readSave as read, type Save, writeSave as write } from '../client/save.ts';
import { FIRST_LEVEL, LEVELS } from '../content/levels.ts';
import manifest from '../game.json' with { type: 'json' };
import { command, newGame, type State, step } from '../rules/game.ts';
import { RULES } from '../rules/level.ts';
import { spots } from './bot.ts';
import { campaignOf } from './lands.ts';
import { sketches } from './sketches.ts';

/** With the levels of the game, unless a test has others. */
const readSave = (raw: unknown, levels = LEVELS) => read(raw, levels);
const writeSave = (save: Save, levels = LEVELS) => write(save, levels);

const drawings = sketches();
const ONE = campaignOf(1, drawings);
const TWO = campaignOf(2, drawings);
const ALL = campaignOf(16, drawings);
const held = (...ids: string[]): Lamps => Object.fromEntries(ids.map((id) => [id, ['held']]));
const again = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const file = (name: string): Record<string, unknown> =>
  JSON.parse(readFileSync(new URL(`./saves/${name}.json`, import.meta.url), 'utf8'));

/** A game somebody began: a tower stands, and the first wave is under way. */
function begun(level = FIRST_LEVEL): State {
  const state = newGame(level);
  const { q, r } = spots(level.map)[0] ?? { q: 0, r: 0 };
  command(level, state, { type: 'build', player: 0, q, r, kind: 'arrow' });
  command(level, state, { type: 'wave', player: 0 });
  for (let i = 0; i < 90; i++) step(level, state);
  return state;
}

describe('the lamps', () => {
  it('are one for a keep that was held and one for no life lost, and none before the end', () => {
    expect(lampsOf({ phase: 'won', lives: 20 }, { lives: 20 })).toEqual(['held', 'whole']);
    expect(lampsOf({ phase: 'won', lives: 1 }, { lives: 20 })).toEqual(['held']);
    for (const phase of ['ready', 'wave', 'lost'] as const)
      expect(lampsOf({ phase, lives: 20 }, { lives: 20 })).toEqual([]);
  });

  it('are never taken away by a worse game', () => {
    const both = withLamps({}, 'first', ['held', 'whole']);
    expect(withLamps(both, 'first', ['held'])).toBe(both);
    expect(withLamps(held('first'), 'first', ['held', 'whole'])).toEqual({ first: ['held', 'whole'] });
    expect(withLamps(held('first'), 'other', [])).toEqual(held('first'));
  });
});

describe('the islands', () => {
  it('open one after the other, and each closed one names what opens it', () => {
    for (const levels of [ONE, TWO, ALL]) {
      expect(islandsOf(levels, {}).map(({ isOpen }) => isOpen)).toEqual(levels.map((_, i) => i === 0));
      const won = held(...levels.map(({ id }) => id));
      expect(islandsOf(levels, won).every(({ isOpen }) => isOpen)).toBe(true);
      for (const [i, { opener }] of islandsOf(levels, {}).entries()) expect(opener).toBe(levels[i - 1]);
    }
    expect(islandsOf(ALL, held('first', 'ho-giua-lang')).filter(({ isOpen }) => isOpen)).toHaveLength(3);
  });

  it('stay open once they were held, also when a level was put in before them', () => {
    const [first, second, third] = islandsOf(ALL, held('nga-ba'));
    expect([first?.isOpen, second?.isOpen, third?.isOpen]).toEqual([true, false, true]);
  });

  it('stay open while their game is under way, whatever was put in before them', () => {
    const [, , , fourth] = ALL;
    if (!fourth) throw new Error('no fourth level');
    // The third is new: the player had held the first two, and is in the middle of what was the third then.
    const lamps = held('first', 'ho-giua-lang');
    const isOpen = (game?: State) => islandsOf(ALL, lamps, game).map((island) => island.isOpen);
    expect(isOpen().slice(0, 5)).toEqual([true, true, true, false, false]);
    expect(isOpen(begun(fourth)).slice(0, 5)).toEqual([true, true, true, true, false]);
    expect(isOpen(newGame(fourth))[3], 'nothing was done in it').toBe(false);
    expect(isOpen({ ...begun(fourth), phase: 'lost' })[3], 'it is over').toBe(false);
  });

  it('show no lamp that only a newer game knows', () => {
    expect(islandsOf(ONE, { first: ['held', 'gold', 'hard'] })[0]?.lamps).toEqual(['held', 'hard']);
  });

  it('go on at the first that was not held, and end after the last', () => {
    expect(frontier(ONE, {})?.id).toBe('first');
    expect(frontier(ONE, held('first'))).toBeUndefined();
    expect(frontier(TWO, held('first'))?.id).toBe('ho-giua-lang');
    expect(nextAfter(ONE, 'first')).toBeUndefined();
    expect(nextAfter(TWO, 'first')?.id).toBe('ho-giua-lang');
    expect(nextAfter(ALL, 'ngoi-sao')).toBeUndefined();
    expect(nextAfter(ALL, 'nowhere')).toBeUndefined();
  });
});

describe('what the title offers', () => {
  const over = (phase: 'won' | 'lost'): State => ({ ...begun(), phase });
  const what = (levels: typeof ONE, lamps: Lamps, game: State | null) => {
    const { does, level } = offerOf(levels, lamps, FIRST_LEVEL, game);
    return `${does} ${level.id}`;
  };

  it('is the game under way, else the next island, else the last once more', () => {
    for (const levels of [ONE, TWO, ALL]) {
      expect(what(levels, {}, begun())).toBe('on first');
      expect(what(levels, held('first'), begun())).toBe('on first');
      expect(what(levels, {}, over('lost'))).toBe('play first');
      expect(what(levels, {}, null)).toBe('play first');
      expect(what(levels, {}, newGame(FIRST_LEVEL)), 'untouched is not under way').toBe('play first');
    }
    expect(what(ONE, held('first'), over('won'))).toBe('again first');
    expect(what(TWO, held('first'), over('won'))).toBe('play ho-giua-lang');
  });
});

describe('the very first time', () => {
  it('is as long as nothing was done', () => {
    const none = { lamps: {}, game: null, dropped: false };
    expect(isFirstTime(none)).toBe(true);
    expect(isFirstTime({ ...none, game: newGame(FIRST_LEVEL) }), 'only the speed was set').toBe(true);
    expect(isFirstTime({ ...none, game: begun() })).toBe(false);
    expect(isFirstTime({ ...none, lamps: held('first') })).toBe(false);
    expect(isFirstTime({ ...none, dropped: true }), 'who loses a game is told so on the title').toBe(false);
  });
});

describe('who has built before', () => {
  it('is told by a lamp or a tower in the save, also in a game that cannot go on', () => {
    const none = { lamps: {}, game: null };
    const [bare, built] = [
      { ...newGame(FIRST_LEVEL), wave: 1 },
      { ...newGame(FIRST_LEVEL), towers: begun().towers },
    ];
    expect(hasBuilt(none)).toBe(false);
    expect(hasBuilt({ lamps: { first: [] }, game: bare, stranded: { game: { towers: [] } } }), 'a wave alone').toBe(
      false,
    );
    expect(hasBuilt({ ...none, lamps: held('first') })).toBe(true);
    expect(hasBuilt({ ...none, game: built })).toBe(true);
    expect(hasBuilt({ ...none, stranded: { game: { towers: [...built.towers] } } })).toBe(true);
  });
});

describe('a save of the released version 2', () => {
  const settings = {
    all: { reading: 'same', palette: 'candy', 'picture.touch': 'simple' },
    maps: { first: { where: 'dock' } },
  };

  it('keeps speed and settings, and tells that its game cannot go on by other rules', () => {
    const raw = file('version-2');
    expect(raw).toMatchObject({ version: 2, rules: 3, game: { wave: 4, phase: 'wave' } });
    expect(RULES).toBeGreaterThan(3);
    const { version, rules, hash, game } = raw;
    const stranded = { version, rules, hash, game };
    expect(readSave(raw)).toEqual({ speed: 2, settings, lamps: {}, game: null, dropped: true, stranded });
  });

  it('goes on where the rules are the same', () => {
    // The released one's twin, by the rules and on the level of today: no such file was ever written, for the rules
    // changed together with the save.
    const raw: Record<string, unknown> = { ...file('version-2'), rules: RULES, hash: FIRST_LEVEL.hash };
    const { game, dropped, ...rest } = readSave(raw);
    expect(game).toEqual(raw.game);
    expect({ ...rest, dropped }).toEqual({ speed: 2, settings, lamps: {}, dropped: false });
    // And from there it can be played to its end.
    const state = game as State;
    while (state.phase === 'wave') step(FIRST_LEVEL, state);
    expect(state.phase).toBe('ready');
  });

  it('gives the lamps of the game it had won, by whatever rules and on whatever land', () => {
    const raw = file('version-2-won');
    for (const spoil of [{}, { rules: RULES + 1 }, { hash: '0'.repeat(64) }]) {
      const read = readSave({ ...raw, ...spoil });
      expect(read.lamps, JSON.stringify(spoil)).toEqual({ first: ['held', 'whole'] });
      expect([read.speed, read.settings, read.dropped]).toEqual([2, settings, false]);
    }
    const hurt = { ...raw, rules: RULES + 1, game: { ...(raw.game as object), lives: 3 } };
    expect(readSave(hurt).lamps).toEqual({ first: ['held'] });
  });
});

describe('a save of this version', () => {
  const settings = { all: {}, maps: {} };

  it('comes back on whichever level it is, with all lamps', () => {
    for (const levels of [ONE, TWO, ALL]) {
      const level = levels.at(-1) ?? FIRST_LEVEL;
      const save: Save = { speed: 3, settings, lamps: held(...levels.map(({ id }) => id)), game: begun(level) };
      const raw = again(writeSave(save, levels));
      expect(raw).toMatchObject({ version: 3, hash: level.hash });
      expect(readSave(raw, levels)).toEqual({ ...save, dropped: false });
    }
  });

  it('keeps the lamps where the game cannot go on', () => {
    const save: Save = { speed: 1, settings, lamps: held('first'), game: begun(ALL[1]) };
    const raw = again(writeSave(save, ALL)) as Record<string, unknown>;
    for (const spoil of [{ rules: RULES + 1 }, { hash: 'f'.repeat(64) }, { game: { level: 'gone', wave: 2 } }]) {
      const read = readSave({ ...raw, ...spoil }, ALL);
      expect(read).toMatchObject({ speed: 1, settings, lamps: held('first'), game: null, dropped: true });
    }
  });

  it('reads no lamps out of what is none', () => {
    const raw = again(writeSave({ speed: 1, settings, lamps: {}, game: null })) as Record<string, unknown>;
    for (const lamps of [null, 7, [], 'x', { first: 'held' }, { first: [1, null] }, { first: [] }])
      expect(readSave({ ...raw, lamps }).lamps, JSON.stringify(lamps)).toEqual({});
    const many = Object.fromEntries(Array.from({ length: 900 }, (_, i) => [`level-${i}`, ['held']]));
    expect(readSave({ ...raw, lamps: many }).lamps).toEqual({});
    expect(readSave({ ...raw, lamps: { first: ['held', 'held'] } }).lamps).toEqual(held('first'));
  });

  it('is within the budget with every lamp of sixteen levels', () => {
    const lamps = Object.fromEntries(ALL.map(({ id }) => [id, ['held', 'whole', 'hard']]));
    const data = writeSave({ speed: 1, settings, lamps, game: begun() }, ALL);
    expect(inspectSaveData(data, manifestSchema.parse(manifest).budgets.saveBytes)).toBeUndefined();
    expect(JSON.stringify(lamps).length).toBeLessThan(1000);
  });
});

describe('a save from before the second chapter was whole', () => {
  // The game had five levels then: three came in before the last of them, and one after it. Those that came later still
  // change nothing here.
  const EIGHT = LEVELS.slice(0, 8);
  const FIVE = ['first', 'ho-giua-lang', 'nga-ba', 'mong-ngua', 'duong-tach'].map((id) => {
    const level = LEVELS.find((one) => one.id === id);
    if (!level) throw new Error(`no level ${id}`);
    return level;
  });
  const NEW = ['doi-bac-thang', 'song-cau', 'hem-nui'];
  const [split] = FIVE.slice(-1) as [(typeof FIVE)[number]];
  const settings = { all: {}, maps: {} };
  const come = (lamps: Lamps, game: State | null = null) =>
    readSave(again(writeSave({ speed: 2, settings, lamps, game }, FIVE)), EIGHT);
  const open = ({ lamps, game }: Save) =>
    islandsOf(EIGHT, lamps, game ?? undefined).flatMap(({ level, isOpen }) => (isOpen ? [level.id] : []));

  it('keeps all its lamps and every island it had held, and opens the new ones', () => {
    const lamps = { ...held(...FIVE.map(({ id }) => id)), 'nga-ba': ['held', 'whole', 'hard'] };
    const save = come(lamps);
    expect(save.lamps).toEqual(lamps);
    expect(open(save)).toEqual([
      'first',
      'ho-giua-lang',
      'nga-ba',
      'mong-ngua',
      'doi-bac-thang',
      'duong-tach',
      'hem-nui',
    ]);
    // The one in the middle opens as soon as the one before it is held, like any other.
    expect(open({ ...save, lamps: withLamps(save.lamps, 'doi-bac-thang', ['held']) })).toEqual(
      EIGHT.map(({ id }) => id),
    );
    // It was at the end, and has somewhere to go on again: the first of the new ones, and then each after it.
    const went: string[] = [];
    let now: Lamps = save.lamps;
    for (let next = frontier(EIGHT, now); next; next = frontier(EIGHT, now)) {
      went.push(next.id);
      now = withLamps(now, next.id, ['held']);
    }
    expect(went).toEqual(NEW);
  });

  it('goes on with its game on an island that is farther now, and from there to the next', () => {
    const game = begun(split);
    const save = come(held('first', 'ho-giua-lang', 'nga-ba', 'mong-ngua'), game);
    expect([save.game, save.dropped]).toEqual([game, false]);
    expect(open(save)).toEqual(['first', 'ho-giua-lang', 'nga-ba', 'mong-ngua', 'doi-bac-thang', 'duong-tach']);
    expect(offerOf(EIGHT, save.lamps, split, save.game)).toEqual({ does: 'on', level: split });
    const won = { ...save, lamps: withLamps(save.lamps, split.id, ['held']), game: null };
    expect(nextAfter(EIGHT, split.id)?.id).toBe('hem-nui');
    expect(open(won)).toContain('hem-nui');
  });
});

describe('a save whose level is not here yet', () => {
  const [, , , fourth] = ALL;
  if (!fourth) throw new Error('no fourth level');
  const save: Save = { speed: 2, settings: { all: {}, maps: {} }, lamps: held('first', 'nga-ba'), game: begun(fourth) };
  const raw = again(writeSave(save, ALL));

  it('loses neither its game nor a lamp while only the first level is here', () => {
    const { dropped, ...read } = readSave(raw, ONE);
    expect([read.game, dropped, read.lamps]).toEqual([null, true, save.lamps]);
    // Level 1 is played meanwhile, and won.
    const lamps = withLamps(read.lamps, 'first', ['held', 'whole']);
    const written = again(writeSave({ ...read, lamps, game: begun() }, ONE));
    expect(written).toEqual({ ...(raw as object), lamps });
    // Whether the level comes at once, or the next time the game is opened.
    expect(readSave(written, ALL)).toMatchObject({ game: save.game, dropped: false, lamps });
    expect(readSave(read.stranded, ALL).game).toEqual(save.game);
  });

  it('is of a game that is lost only if no level that is here has it, or its rules are others', () => {
    expect(readSave(readSave(raw, ONE).stranded, TWO)).toMatchObject({ game: null, dropped: true });
    const old = { ...(raw as object), rules: RULES - 1 };
    expect(readSave(readSave(old, ONE).stranded, ALL)).toMatchObject({ game: null, dropped: true });
  });
});

describe('a save of a version to come', () => {
  // Made up: nobody knows what version 4 will be. Only what is the player's own keeps its place and its meaning.
  const later = {
    version: 4,
    rules: RULES + 9,
    speed: 4,
    settings: { all: { reading: 'same', weather: 'rain' }, maps: { 'sky-islands': { where: 'dock' } } },
    lamps: { first: ['held', 'hard'], 'sky-islands': ['held'] },
    hash: 'a'.repeat(64),
    game: { level: 'sky-islands', phase: 'wave', wave: 3, towers: [], clouds: 7 },
  };

  it('gives speed, settings and lamps, and its game is dropped', () => {
    const read = readSave(later);
    expect(read).toMatchObject({ speed: 1, otherSpeed: 4, game: null, dropped: true });
    expect(read.settings.all.reading).toBe('same');
    expect(islandsOf(TWO, read.lamps).map(({ isOpen }) => isOpen)).toEqual([true, true]);
  });

  it('gets back what this game does not know in them', () => {
    const { dropped: _dropped, ...read } = readSave(later);
    const written = again(writeSave({ ...read, lamps: withLamps(read.lamps, 'first', ['held', 'whole']) }));
    expect(written).toMatchObject({
      speed: 4,
      settings: later.settings,
      lamps: { first: ['held', 'hard', 'whole'], 'sky-islands': ['held'] },
    });
    // Until the player sets a speed of ours.
    expect(writeSave({ ...read, speed: 2, otherSpeed: undefined })).toMatchObject({ speed: 2 });
  });

  it('gets back the fields it has beside ours', () => {
    const beside = { best: { first: 17 }, strength: 'hard', medals: ['x', { of: null, isNew: true }] };
    const { dropped: _dropped, ...read } = readSave({ ...later, game: null, ...beside });
    const written = again(writeSave({ ...read, game: begun() })) as object;
    expect(written).toMatchObject({ ...beside, version: 3, game: { level: 'first' } });
    // And again, by a phone that only passes it on.
    expect(again(writeSave(readSave(written)))).toEqual(written);
    // What is ours is never taken from beside.
    expect(Object.keys(written).sort()).toEqual(
      ['version', 'rules', 'speed', 'settings', 'lamps', 'hash', 'game', ...Object.keys(beside)].sort(),
    );
  });

  it('gets back nothing that a save may not hold', () => {
    const at = (more: object) => again(writeSave(readSave({ ...later, ...more }))) as object;
    expect(at({ share: 0.5, deep: { of: [1, { by: 1e300 }] }, best: 7 })).toMatchObject({ best: 7 });
    expect(Object.keys(at({ share: 0.5, deep: { of: [1, { by: 1e300 }] } }))).toHaveLength(7);
    // Far too much for this game's share: then only what is known here is kept, and that is whole.
    const much = at({ log: 'x'.repeat(50_000) });
    expect(much).toMatchObject({ version: 3, game: null, speed: 4, settings: later.settings, lamps: later.lamps });
    expect(much).not.toHaveProperty('log');
  });

  it('gets back its game as long as nothing was done in a new one', () => {
    const { dropped, ...read } = readSave(later);
    expect(dropped).toBe(true);
    // The player looked in, changed a setting, and began a level without building anything.
    const settings = { all: { reading: 'slow' }, maps: {} };
    const written = again(writeSave({ ...read, settings, lamps: held('first'), game: newGame(FIRST_LEVEL) }));
    const { version, rules, hash, game } = later;
    expect(written).toMatchObject({ version, rules, hash, game, settings, lamps: held('first') });
    expect(readSave(written).dropped, 'and is told so again').toBe(true);
    expect(writeSave({ ...read, stranded: undefined, game: begun() })).toMatchObject({
      ...{ version: 3, rules: RULES, hash: FIRST_LEVEL.hash },
      game: { level: 'first', wave: 1 },
    });
  });
});
