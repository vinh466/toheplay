// The little slime: a walker, but small. It comes out of its mother by the five, so it is known by where it comes from,
// and needs no file of its own.
import type { EnemyLook } from '../look.ts';

export const slime: EnemyLook = {
  size: 0.24,
  paint: 'walker',
  file: new URL('../models/monsters/walker.glb', import.meta.url),
};
