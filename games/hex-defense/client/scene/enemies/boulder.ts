// The boulder: a grey ball of rock with teeth. It walks slowly, until half of its health is gone.
import type { EnemyLook } from '../look.ts';

export const boulder: EnemyLook = {
  size: 0.9,
  paint: 'boulder',
  file: new URL('../models/monsters/boulder.glb', import.meta.url),
};
