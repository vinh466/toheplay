// The mother of the slimes: a purple heap, as wide as her road and more.
import type { EnemyLook } from '../look.ts';

export const mother: EnemyLook = {
  size: 0.9,
  paint: 'mother',
  file: new URL('../models/monsters/mother.glb', import.meta.url),
};
