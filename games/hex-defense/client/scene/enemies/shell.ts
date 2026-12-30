// The shell: a round body under spikes of stone, which turn small hits away.
import type { EnemyLook } from '../look.ts';

export const shell: EnemyLook = {
  size: 0.38,
  paint: 'shell',
  file: new URL('../models/monsters/shell.glb', import.meta.url),
};
