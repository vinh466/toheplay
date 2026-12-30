// What an enemy looks like whose model did not come: a round body in its paint, on two feet, with eyes that look ahead.
import type { BufferGeometry } from 'three';
import type { Paint } from '../paints.ts';
import { ball, builder } from '../shapes.ts';

/** How high it is, of its size. */
export const PLAIN_TOP = 1.9;

export function plain(paint: Paint): BufferGeometry {
  const to = builder({ round: true });
  to.add(ball(1, 16), paint, { y: 0.98, size: [1, 0.92, 0.95], smooth: true });
  for (const side of [-1, 1]) {
    to.add(ball(0.3, 8), paint, { x: side * 0.42, y: 0.16, z: 0.1, size: [1, 0.6, 1.3], smooth: true });
    to.add(ball(0.27, 10), 'white', { x: side * 0.37, y: 1.22, z: 0.76, glow: 'eye', smooth: true });
    to.add(ball(0.14, 8), 'black', { x: side * 0.34, y: 1.22, z: 0.98, smooth: true });
  }
  return to.build();
}
