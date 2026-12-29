// The brute: the largest, with wide horns, teeth and a belt.
import type { EnemyLook } from '../look.ts';
import { cone, FLAT, ring } from '../shapes.ts';
import { body, ROUND } from './parts.ts';

export const brute: EnemyLook = {
  size: 0.54,
  model: () => {
    const to = body('brute', ROUND, (on, side) => {
      on.add(cone(0.2, 0.8, 6), 'stone', { x: side * 0.72, y: 1.7, z: 0.2, turn: [0.2, 0, -side * 0.8] });
      on.add(cone(0.1, 0.36, 5), 'white', { x: side * 0.3, y: 0.86, z: 0.95 });
    });
    to.add(ring(0.98, 0.1, 18), 'gold', { y: 0.72, turn: [FLAT, 0, 0] });
    return to.build();
  },
};
