// The title's day, without a browser: what follows what, that nothing of it jumps, and that a land is given back as it
// is played.
import { PerspectiveCamera, Scene } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLiving, type Moment, momentAt } from '../client/living.ts';
import { LIGHTS, type Light } from '../client/scene/hours.ts';
import { noNight } from '../client/scene/lightmap.ts';
import { createPalette } from '../client/scene/paints.ts';
import { LEVELS } from '../content/levels.ts';
import { SEASONS } from '../rules/level.ts';
import { element, withoutBrowser } from './elements.ts';

const HOURS = ['day', 'dusk', 'night'] as const;

describe('the day of the title', () => {
  it('begins at the hour of its level, and is in the night within a quarter of a minute when that is dusk', () => {
    for (const hour of HOURS) expect(momentAt(0, hour, 'green')).toMatchObject({ look: hour, turned: 0, dressed: 0 });
    expect(momentAt(15, 'dusk', 'green').look).toBe('night');
  });

  it('takes a minute and a half, and each night ends in another season', () => {
    const seasons = [0, 90, 180, 270, 360].map((at) => momentAt(at, 'day', 'green'));
    for (const { look } of seasons) expect(look).toBe('day');
    expect(seasons.map(({ season }) => season)).toEqual(['green', 'autumn', 'snow', 'spring', 'green']);
    // Also the first morning is another season than the evening before.
    for (const own of SEASONS) {
      const { look, season } = momentAt(50, 'dusk', own);
      expect([look, season === own]).toEqual(['morning', false]);
    }
  });

  it('has one autumn in the year, whichever of them the level has', () => {
    for (const own of ['early-autumn', 'harvest', 'autumn', 'late-autumn'] as const) {
      const seasons = [0, 90, 180, 270, 360].map((at) => momentAt(at, 'day', own).season);
      expect(seasons).toEqual([own, 'snow', 'spring', 'green', 'autumn']);
    }
  });

  it('changes the season only in the dark, and never jumps', () => {
    /** What is seen: how much of each hour, and how much of each season. */
    const seen = ({ look, next, turned, season, nextSeason, dressed }: Moment) => {
      const all: Record<string, number> = {};
      const add = (what: string, share: number) => {
        all[what] = (all[what] ?? 0) + share;
      };
      add(look, 1 - turned);
      add(next, turned);
      add(season, 1 - dressed);
      add(nextSeason, dressed);
      return all;
    };
    for (const hour of HOURS) {
      let last = seen(momentAt(0, hour, 'green'));
      for (let at = 0.05; at < 280; at += 0.05) {
        const moment = momentAt(at, hour, 'green');
        const now = seen(moment);
        for (const what of new Set([...Object.keys(last), ...Object.keys(now)]))
          expect(Math.abs((now[what] ?? 0) - (last[what] ?? 0)), `${what} after ${at} s`).toBeLessThan(0.012);
        if (moment.dressed > 0 && moment.dressed < 1) expect([moment.look, moment.turned]).toEqual(['night', 0]);
        last = now;
      }
    }
  });
});

describe('the title', () => {
  beforeEach(withoutBrowser);
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function stand(index: number) {
    const level = LEVELS[index];
    if (!level) throw new Error('no level');
    const hour = level.look.hours[0]?.hour ?? 'day';
    /** A scene of this land, as it is when nobody turns its day. */
    function open() {
      const palette = createPalette();
      const lights: (Light | undefined)[] = [];
      const own = () => palette.paint(hour, hour, 1, level?.look.season ?? 'green');
      own();
      const parts = {
        ...{ scene: new Scene(), camera: new PerspectiveCamera(), palette },
        sky: {
          wear(light?: Light) {
            lights.push(light);
            if (!light) own();
          },
        },
        light: { night: noNight(), show: vi.fn() },
        lit: undefined as unknown,
      };
      return { parts, lights, palette, loadLight: () => Promise.resolve() };
    }
    const renderer = { compile: () => {}, render: () => {}, info: { programs: [] } };
    const ground = element();
    const play = { level, state: { towers: [] }, hour, scene: open() };
    const living = createLiving({ renderer, ground, play: () => play } as unknown as Parameters<
      typeof createLiving
    >[0]);
    /** So many seconds of pictures, sixty each; how often the land was drawn. */
    const pass = async (seconds: number) => {
      let drawn = 0;
      for (let i = 0; i < seconds * 60; i++) {
        if (living.step(1000 / 60)) drawn += 1;
        if (i % 20 === 0) await Promise.resolve();
      }
      return drawn;
    };
    return { living, play, ...play.scene, ground, pass, open };
  }

  it('draws the land only while its light turns, and at most fifteen times a second', async () => {
    const { living, pass, parts } = stand(0);
    expect(await pass(1), 'before it begins').toBe(0);
    living.begin();
    expect(await pass(12)).toBeLessThan(6);
    expect(parts.lit, 'what lights the night is there before it').toBeDefined();
    const turning = await pass(18);
    expect(turning).toBeGreaterThan(60);
    expect(turning).toBeLessThan(18 * 16);
  });

  it('gives the land back as it is played, softly or at once', async () => {
    const { living, lights, ground, pass, parts } = stand(0);
    living.begin();
    await pass(50);
    expect(lights.at(-1)?.dark).toBeGreaterThan(0.9);
    expect(ground.style.transform).not.toBe('');
    living.leave(false);
    await pass(0.5);
    expect(living.element.hidden).toBe(false);
    await pass(1);
    expect(lights.at(-1), 'the light of its own hour').toBe(undefined);
    // Just before that all was as it will be.
    const close = lights.at(-2);
    expect(close?.sunPower).toBeCloseTo(LIGHTS.day.sunPower, 1);
    expect([living.element.hidden, ground.style.transform, parts.lit]).toEqual([true, '', undefined]);
    expect(parts.scene.children).toHaveLength(0);
    expect(await pass(1)).toBe(0);

    living.begin();
    await pass(2);
    living.leave(true);
    expect([living.element.hidden, lights.at(-1)]).toEqual([true, undefined]);
  });

  it('leaves nothing of another season on the land, by lamplight too', async () => {
    for (const isAtOnce of [false, true]) {
      const { living, pass, palette, open } = stand(0);
      const off = (which: 'image' | 'byDay') => {
        const [has, wants] = [palette, open().palette].map((one) => one[which].image.data as Uint8Array);
        return Math.max(...(has as Uint8Array).map((value, i) => Math.abs(value - (wants?.[i] as number))));
      };
      living.begin();
      // Past nightfall, so that it is autumn.
      await pass(62);
      expect(off('byDay')).toBeGreaterThan(100);
      living.leave(isAtOnce);
      // Just before the end of a soft way all is nearly as it will be.
      if (!isAtOnce) await pass(1.05);
      expect(off('byDay'), `at once: ${isAtOnce}`).toBeLessThan(isAtOnce ? 1 : 4);
      if (!isAtOnce) await pass(0.5);
      expect([off('image'), off('byDay')], `at once: ${isAtOnce}`).toEqual([0, 0]);
    }
  });

  it('is gone at once also when it was leaving softly', async () => {
    const { living, lights, ground, pass } = stand(0);
    living.begin();
    await pass(8);
    living.leave(false);
    await pass(0.3);
    expect([living.element.hidden, ground.style.transform === '']).toEqual([false, false]);
    living.leave(true);
    expect([living.element.hidden, ground.style.transform, lights.at(-1)]).toEqual([true, '', undefined]);
  });

  it('goes on with its night when better models come, and no picture of another hour is between', async () => {
    const { living, play, pass, open } = stand(0);
    living.begin();
    await pass(50);
    play.scene = open();
    // The very next picture, however soon it comes.
    expect(living.step(8)).toBe(true);
    expect(play.scene.lights.at(-1)?.dark).toBeGreaterThan(0.9);
    await pass(4);
    for (const light of play.scene.lights) expect(light?.dark).toBeGreaterThan(0.9);
    expect(play.scene.parts.lit, 'and its lamps burn again').toBeDefined();
  });
});
