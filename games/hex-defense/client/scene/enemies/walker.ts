// The walker: the plain one, a round slime that hops along.
import type { EnemyLook } from '../look.ts';

export const walker: EnemyLook = {
  size: 0.34,
  paint: 'walker',
  file: new URL('../models/monsters/walker.glb', import.meta.url),
};
