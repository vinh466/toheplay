// The shell: a stone back that turns small hits away.
import { SphereGeometry } from 'three';
import type { EnemyLook } from '../look.ts';
import { cone } from '../shapes.ts';
import { body, ROUND } from './parts.ts';

export const shell: EnemyLook = {
  size: 0.38,
  model: () => {
    const to = body('shell', ROUND);
    const back = new SphereGeometry(1.14, 8, 4, 0, Math.PI * 2, 0, 1.3);
    to.add(back, 'stoneDark', { y: 1.02, z: -0.1, turn: [-0.25, 0, 0] });
    to.add(cone(0.2, 0.45, 5), 'gold', { y: 2.2, z: -0.38, turn: [-0.25, 0, 0] });
    return to.build();
  },
};
