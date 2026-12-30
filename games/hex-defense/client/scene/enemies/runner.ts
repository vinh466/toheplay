// The runner: a small dinosaur on quick feet.
import type { EnemyLook } from '../look.ts';

export const runner: EnemyLook = {
  size: 0.33,
  paint: 'runner',
  file: new URL('../models/monsters/runner.glb', import.meta.url),
};
