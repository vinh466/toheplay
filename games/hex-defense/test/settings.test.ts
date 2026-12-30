import { describe, expect, it } from 'vitest';
import { createClock, READING_PACE } from '../client/clock.ts';
import { SPEEDS } from '../client/save.ts';
import { SETTING_IDS, SETTINGS } from '../client/settings/list.ts';
import { createSettings, type KeptSettings, readSettings } from '../client/settings/store.ts';
import { SETTINGS_WORDS } from '../client/ui/settings-words.ts';
import { FIRST_LEVEL as LEVEL } from '../content/levels.ts';
import { command, fingerprint, newGame, step } from '../rules/game.ts';
import { playBot } from './bot.ts';

const open = (kept: unknown, map = 'here', device: 'touch' | 'mouse' = 'touch') =>
  createSettings(readSettings(kept), map, device);

describe('the list', () => {
  it('has a base among the options, no option twice, and words for all of it in both languages', () => {
    for (const id of SETTING_IDS) {
      const { base, options } = SETTINGS[id];
      expect(options, id).toContain(base);
      expect(new Set(options).size, id).toBe(options.length);
      for (const locale of ['vi', 'en'] as const) {
        const words = SETTINGS_WORDS[locale].list[id];
        expect(Object.keys(words.options).sort(), id).toEqual([...options].sort());
        expect(new Set(Object.values(words.options)).size, id).toBe(options.length);
        // Short enough to stand in one line.
        expect(words.name.length, id).toBeLessThan(40);
      }
    }
  });
});

describe('which value holds', () => {
  const all = { reading: 'same' };

  it('is the base when nothing was chosen', () => {
    for (const id of SETTING_IDS) expect(open(undefined).get(id)).toBe(SETTINGS[id].base);
    expect(open(undefined).changed).toBe(false);
  });

  it('is what suits this device before the base, is not kept, and gives way to any choice', () => {
    const settings = open(undefined);
    settings.suit('picture', 'simple');
    expect([settings.get('picture'), settings.isChosen('picture'), settings.changed]).toEqual(['simple', false, false]);
    expect(settings.keep()).toEqual({ all: {}, maps: {} });
    settings.choose('picture', 'fine', 'all');
    expect([settings.get('picture'), settings.isChosen('picture')]).toEqual(['fine', true]);
    settings.reset();
    expect(settings.get('picture'), 'the device is still what it is').toBe('simple');
    settings.suit('picture', undefined);
    expect(settings.get('picture')).toBe('fine');
  });

  it('is the one for every map before the base', () => {
    expect(open({ all }).get('reading')).toBe('same');
    expect(open({ all }).isOwn('reading')).toBe(false);
  });

  it("is this map's own before the one for every map, and no other map's", () => {
    const kept = { all, maps: { here: { reading: 'slow' }, there: { reading: 'same' } } };
    expect(open(kept).get('reading')).toBe('slow');
    expect(open(kept).isOwn('reading')).toBe(true);
    expect(open(kept, 'elsewhere').get('reading')).toBe('same');
    expect(open({ maps: { there: { reading: 'same' } } }).get('reading')).toBe('slow');
  });

  it('passes over a value nobody knows any more, and keeps it for a newer game', () => {
    const kept = { all: { reading: 'same', weather: 'rain' }, maps: { here: { reading: 'sometimes' } } };
    const settings = open(kept);
    expect(settings.get('reading')).toBe('same');
    expect(settings.isOwn('reading')).toBe(false);
    expect(open({ all: { reading: 'constructor' } }).get('reading')).toBe('slow');
    expect(settings.keep()).toEqual(kept);
  });

  it('is one for touch and another for mouse, where the device matters', () => {
    const phone = open(undefined);
    phone.choose('picture', 'simple', 'all');
    phone.choose('reading', 'same', 'all');
    const computer = open(phone.keep(), 'here', 'mouse');
    expect(computer.get('picture')).toBe('fine');
    expect(computer.get('reading')).toBe('same');
    expect(open(phone.keep()).get('picture')).toBe('simple');
  });
});

describe('choosing', () => {
  it('for this map does not reach another, and both are there after closing and opening', () => {
    const settings = open(undefined);
    settings.choose('reading', 'same', 'map');
    const kept = JSON.parse(JSON.stringify(settings.keep())) as KeptSettings;
    expect(open(kept).get('reading')).toBe('same');
    expect(open(kept, 'there').get('reading')).toBe('slow');
    const there = open(kept, 'there');
    there.choose('picture', 'simple', 'all');
    expect(open(there.keep()).get('reading')).toBe('same');
    expect(open(there.keep()).get('picture')).toBe('simple');
  });

  it("for every map lets go of this map's own, and of no other's", () => {
    const settings = open({ maps: { here: { reading: 'same' }, there: { reading: 'same' } } });
    settings.choose('reading', 'slow', 'all');
    expect(settings.get('reading')).toBe('slow');
    expect(settings.isOwn('reading')).toBe(false);
    expect(open(settings.keep(), 'there').get('reading')).toBe('same');
  });

  it('for this map goes with the map that is played', () => {
    const settings = open({ all: { reading: 'same' }, maps: { there: { reading: 'slow' } } });
    settings.turnTo('there');
    expect([settings.get('reading'), settings.isOwn('reading')]).toEqual(['slow', true]);
    settings.choose('picture', 'simple', 'map');
    settings.turnTo('here');
    expect([settings.get('reading'), settings.isOwn('reading')]).toEqual(['same', false]);
    expect(settings.get('picture'), 'what was set there stays there').toBe('fine');
    settings.choose('reading', 'slow', 'map');
    expect(settings.keep().maps).toEqual({
      here: { reading: 'slow' },
      there: { reading: 'slow', 'picture.touch': 'simple' },
    });
    // Coming back to it changes nothing, and a map without a word of its own is not in the save.
    settings.turnTo('elsewhere');
    settings.turnTo('there');
    expect(settings.get('picture')).toBe('simple');
    expect(Object.keys(settings.keep().maps).sort()).toEqual(['here', 'there']);
  });

  it('keeps for the next map what the device showed of itself', () => {
    const settings = open(undefined);
    settings.suit('picture', 'simple');
    settings.turnTo('there');
    expect([settings.get('picture'), settings.isChosen('picture')]).toEqual(['simple', false]);
  });

  it('takes no value that is not an option', () => {
    const settings = open(undefined);
    settings.choose('reading', 'never', 'all');
    expect(settings.changed).toBe(false);
  });

  it('can all be taken back, for every map', () => {
    const settings = open({
      all: { reading: 'same' },
      maps: { here: { 'picture.touch': 'simple' }, there: { a: 'b' } },
    });
    expect(settings.changed).toBe(true);
    settings.reset();
    expect(settings.changed).toBe(false);
    for (const id of SETTING_IDS) expect(settings.get(id)).toBe(SETTINGS[id].base);
    expect(settings.keep()).toEqual({ all: {}, maps: {} });
  });
});

describe('what lies in a save', () => {
  it('never makes the reader throw, and is left out where it does not read', () => {
    const none = { all: {}, maps: {} };
    for (const raw of [
      undefined,
      null,
      7,
      'x',
      [],
      {},
      { all: 3, maps: [] },
      { all: { reading: 4 }, maps: { here: 1 } },
    ])
      expect(readSettings(raw), JSON.stringify(raw)).toEqual(none);
    expect(readSettings({ all: { reading: 'same', other: 7 } })).toEqual({ all: { reading: 'same' }, maps: {} });
  });

  it('is let go of when there is far more than the game writes, so the save stays within its budget', () => {
    const many = Object.fromEntries(Array.from({ length: 900 }, (_, i) => [`k${i}`, 'value']));
    expect(readSettings({ all: many, maps: { here: { reading: 'same' } } })).toEqual({ all: {}, maps: {} });
  });

  it('is at most 6 kB with a value of its own for every setting on each of sixteen levels', () => {
    let kept = readSettings(undefined);
    for (let i = 0; i < 16; i++) {
      for (const device of ['touch', 'mouse'] as const) {
        const settings = createSettings(kept, `level-${i}`, device);
        for (const id of SETTING_IDS) settings.choose(id, SETTINGS[id].options[1], 'map');
        kept = settings.keep();
      }
    }
    expect(new TextEncoder().encode(JSON.stringify(kept)).length).toBeLessThan(6 * 1024);
  });
});

describe('a preference', () => {
  it('never changes a game: the same orders end the same, however slowly time runs', () => {
    const { log, state } = playBot(LEVEL, ['arrow', 'cannon', 'frost'], 6);
    for (const speed of SPEEDS) {
      for (const pace of [1, READING_PACE]) {
        const clock = createClock();
        const again = newGame(LEVEL);
        let next = 0;
        while (again.step < state.step) {
          const { steps } = clock.advance(100, speed * pace);
          for (let i = 0; i < steps && again.step < state.step; i++) {
            while (log[next]?.[0] === again.step) command(LEVEL, again, (log[next++] as (typeof log)[number])[1]);
            step(LEVEL, again);
          }
        }
        expect(fingerprint(again), `speed ${speed}, pace ${pace}`).toBe(fingerprint(state));
      }
    }
  });
});
