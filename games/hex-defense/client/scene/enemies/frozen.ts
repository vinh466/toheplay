// What a slowed enemy wears, whoever it is: crystals of ice about its feet and knees, for one of radius 1.
import type { BufferGeometry } from 'three';
import { builder, cone } from '../shapes.ts';

/** Where around it, how far out, how thick and how high. In front they are low, so its face shows. */
const CRYSTALS = [
  [0.4, 1.12, 0.3, 0.8],
  [1.35, 1.08, 0.36, 1.5],
  [2.4, 1, 0.38, 2],
  [3.75, 1, 0.4, 1.8],
  [4.85, 1.08, 0.34, 1.6],
  [5.85, 1.14, 0.28, 0.75],
] as const;

export function frozen(): BufferGeometry {
  const to = builder();
  for (const [turn, out, thick, high] of CRYSTALS) {
    const [x, z] = [Math.sin(turn) * out, Math.cos(turn) * out];
    // They lean outwards.
    to.add(cone(thick, high, 5), 'ice', { x, y: high * 0.42, z, turn: [z * 0.3, turn, -x * 0.3], glow: 'frost' });
  }
  return to.build();
}
