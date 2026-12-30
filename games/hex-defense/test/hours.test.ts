import { contrastRatio } from '@toheplay/ui/contrast';
import { describe, expect, it } from 'vitest';
import { blend, freshLight, hourOf, LIGHTS } from '../client/scene/hours.ts';
import { FIRST_LEVEL, LEVELS } from '../content/levels.ts';
import { isShooterKind } from '../content/units.ts';
import { HOURS } from '../rules/level.ts';

describe('the hours', () => {
  it('never go back in one game, and bring the night only where one can build a light', () => {
    for (const { id, look, waves, towers } of LEVELS) {
      const seen = Array.from({ length: waves.length + 1 }, (_, wave) => HOURS.indexOf(hourOf(look, wave)));
      expect(seen, id).toEqual(seen.toSorted());
      if (seen.includes(HOURS.indexOf('night')))
        expect(
          towers.some((kind) => !isShooterKind(kind)),
          id,
        ).toBe(true);
    }
  });

  it('leave the first level in the light: the dark is a rule of its own, and comes when shooting is known', () => {
    const seen = FIRST_LEVEL.waves.map((_, i) => hourOf(FIRST_LEVEL.look, i + 1));
    expect(new Set(seen)).toEqual(new Set(['day', 'dusk']));
  });

  it('turn at the waves the level names, whatever comes before and after', () => {
    const look = {
      season: 'green',
      hours: [
        { from: 0, hour: 'night' },
        { from: 3, hour: 'day' },
      ],
    } as const;
    expect([0, 2, 3, 99].map((wave) => hourOf(look, wave))).toEqual(['night', 'night', 'day', 'day']);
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
