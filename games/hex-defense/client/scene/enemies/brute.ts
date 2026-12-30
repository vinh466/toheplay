// The brute: the largest, a horned demon with a club.
import type { EnemyLook } from '../look.ts';

export const brute: EnemyLook = {
  size: 0.58,
  paint: 'brute',
  file: new URL('../models/monsters/brute.glb', import.meta.url),
};
