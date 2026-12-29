// What every enemy has: a round body on two feet, with eyes that look ahead.
import type { Paint } from '../hours.ts';
import { type Builder, ball, builder, lamp } from '../shapes.ts';

/** `each` adds what the enemy has on both sides: -1 is one, 1 the other. */
export function body(
  paint: Paint,
  size: readonly [number, number, number],
  each: (to: Builder, side: number) => void = () => {},
): Builder {
  const to = builder();
  to.add(ball(1, 16), paint, { y: 0.98, size, smooth: true });
  for (const side of [-1, 1]) {
    to.add(ball(0.3, 8), paint, { x: side * 0.42, y: 0.16, z: 0.1, size: [1, 0.6, 1.3], smooth: true });
    to.add(ball(0.27, 10), 'white', { x: side * 0.37, y: 1.22, z: 0.76, glow: lamp('#fff2c0', 0.4), smooth: true });
    to.add(ball(0.14, 8), 'black', { x: side * 0.34, y: 1.22, z: 0.98, smooth: true });
    each(to, side);
  }
  return to;
}

/** The usual build; only what is made for speed is longer. */
export const ROUND = [1, 0.92, 0.95] as const;
