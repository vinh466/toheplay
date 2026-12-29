// The walker: the plain one, with two small horns.
import type { EnemyLook } from '../look.ts';
import { cone } from '../shapes.ts';
import { body, ROUND } from './parts.ts';

export const walker: EnemyLook = {
  size: 0.34,
  model: () =>
    body('walker', ROUND, (to, side) =>
      to.add(cone(0.17, 0.5, 6), 'stone', { x: side * 0.5, y: 1.9, z: 0.1, turn: [0, 0, -side * 0.35] }),
    ).build(),
};
