import { contrastRatio } from '@toheplay/ui/contrast';
import { describe, expect, it } from 'vitest';
import { blend, freshLight, HOURS, hourOf, LIGHTS } from '../client/scene/hours.ts';
import { FIRST_LEVEL } from '../content/levels.ts';

const WAVES = FIRST_LEVEL.waves.length;

describe('the hours', () => {
  it('go from day through dusk to night in one game, and never back', () => {
    const seen = Array.from({ length: WAVES + 1 }, (_, wave) => HOURS.indexOf(hourOf('light', wave)));
    expect(new Set(seen)).toEqual(new Set([0, 1, 2]));
    expect([...seen].sort()).toEqual(seen);
  });

  it('are all night in the dark theme', () => {
    for (let wave = 0; wave <= WAVES; wave++) expect(hourOf('dark', wave)).toBe('night');
  });

  it('keep white words readable on the sky, while the light turns too', () => {
    const between = freshLight();
    for (const [from, to] of [
      ['day', 'dusk'],
      ['dusk', 'night'],
    ] as const)
      for (let part = 0; part <= 1; part += 0.1) {
        blend(between, LIGHTS[from], LIGHTS[to], part);
        expect(contrastRatio('#ffffff', `#${between.sky.getHexString()}`)).toBeGreaterThanOrEqual(4.5);
      }
  });
});
