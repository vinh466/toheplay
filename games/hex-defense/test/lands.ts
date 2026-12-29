// The sixteen lands of the trial as levels, with the waves of the first level: they have no waves of their own yet.

import first from '../content/levels/first.json' with { type: 'json' };
import { FIRST_LEVEL } from '../content/levels.ts';
import { type Level, type Look, readLevel } from '../rules/level.ts';
import type { DrawnMap } from './sketches.ts';

export function levelOn(map: DrawnMap, look: Look = FIRST_LEVEL.look): Level {
  const { level, faults } = readLevel({ ...first, play: { ...first.play, ...map, look } });
  if (!level) throw new Error(JSON.stringify(faults));
  return level;
}
