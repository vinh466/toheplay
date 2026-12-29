// What every tower of stone has.
import { Color } from 'three';
import { type Builder, ball, cylinder } from '../shapes.ts';

export const AMBER = new Color('#ff9a3c');
export const BLAST = new Color('#ffb45a');

/** How high a foot is. */
export const FOOT = 0.3;

export function foot(to: Builder): void {
  to.add(cylinder(0.68, 0.76, 0.2, 6), 'stoneDark', { y: 0.1 });
  to.add(cylinder(0.6, 0.66, 0.16, 6), 'stone', { y: 0.27 });
}

/** One brass stud for each level, in front. */
export function studs(to: Builder, level: number): void {
  for (let i = 0; i <= level; i++)
    to.add(ball(0.08, 6), 'gold', { x: (i - level / 2) * 0.24, y: 0.24, z: 0.63, glow: 'lit' });
}
