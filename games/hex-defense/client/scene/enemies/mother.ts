// The mother of the slimes.
import type { EnemyLook } from '../look.ts';

export const mother: EnemyLook = {
  size: 0.9,
  paint: 'portal',
  file: new URL('../models/monsters/walker.glb', import.meta.url),
};
