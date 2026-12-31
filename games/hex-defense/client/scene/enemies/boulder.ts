// The boulder: slow, and then not.
import type { EnemyLook } from '../look.ts';

export const boulder: EnemyLook = {
  size: 0.9,
  paint: 'stoneDark',
  file: new URL('../models/monsters/walker.glb', import.meta.url),
};
