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
  function element(): HTMLElement {
    const children: HTMLElement[] = [];
    const style = { setProperty: () => {}, transform: '' };
    const own = { style, children, hidden: false, setAttribute: () => {}, getContext: () => null };
    return Object.assign(own, {
      append: (...more: HTMLElement[]) => void children.push(...more),
    }) as unknown as HTMLElement;
  }
  beforeEach(() => vi.stubGlobal('document', { createElement: element }));
  afterEach(() => vi.unstubAllGlobals());

  function stand(index: number) {
    const level = LEVELS[index];
    if (!level) throw new Error('no level');
    const lights: (Light | undefined)[] = [];
    const palette = createPalette();
    const parts = {
      ...{ scene: new Scene(), camera: new PerspectiveCamera(), palette },
      sky: { wear: (light?: Light) => void lights.push(light) },
      light: { night: noNight(), show: vi.fn() },
      lit: undefined as unknown,
    };
    const draws = vi.fn();
    const renderer = { compile: () => {}, render: draws, info: { programs: [] } };
    const ground = element();
    const hour = level.look.hours[0]?.hour ?? 'day';
    const play = { level, state: { towers: [] }, hour, scene: { parts, loadLight: () => Promise.resolve() } };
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
    return { living, parts, lights, ground, pass, palette };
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
    const { living, lights, ground, pass, parts, palette } = stand(0);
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
    const own = createPalette();
    own.paint('day', 'day', 1, 'green');
    const [has, wants] = [palette, own].map(({ image }) => image.image.data as Uint8Array) as [Uint8Array, Uint8Array];
    expect(Math.max(...has.map((value, i) => Math.abs(value - (wants[i] as number))))).toBeLessThan(4);
    expect([living.element.hidden, ground.style.transform, parts.lit]).toEqual([true, '', undefined]);
    expect(parts.scene.children).toHaveLength(0);
    expect(await pass(1)).toBe(0);

    living.begin();
    await pass(2);
    living.leave(true);
    expect([living.element.hidden, lights.at(-1)]).toEqual([true, undefined]);
  });
});
