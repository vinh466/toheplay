// The runner: small and long, its ears laid back.
import type { EnemyLook } from '../look.ts';
import { cone } from '../shapes.ts';
import { body } from './parts.ts';

export const runner: EnemyLook = {
  size: 0.27,
  model: () =>
    body('runner', [0.85, 0.85, 1.1], (to, side) =>
      to.add(cone(0.2, 0.95, 6), 'runner', { x: side * 0.4, y: 1.9, z: -0.25, turn: [-0.5, 0, -side * 0.2] }),
    ).build(),
};
