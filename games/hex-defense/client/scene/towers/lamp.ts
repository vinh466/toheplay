// The lamp: a wooden post on a small stone foot, with a lantern on an arm for each of its levels.
import { type BufferGeometry, Color } from 'three';
import type { TowerForm, TowerLook } from '../look.ts';
import { type Builder, ball, builder, cone, cylinder, FLAT } from '../shapes.ts';
import { FOOT, foot, studs } from './parts.ts';

/** For each level: how high the post is, and which way its arms look, in turns of a circle. */
const LEVELS = [
  { high: 1.55, arms: [0.02] },
  { high: 1.8, arms: [0.02, 0.52] },
  { high: 2.05, arms: [-0.03, 0.3, 0.63] },
] as const;
/** How far an arm reaches, and how far below it its lantern hangs. */
const [ARM, HANGS] = [0.42, 0.27];

/** A round lantern of paper between two small lids. */
function lantern(to: Builder, x: number, y: number, z: number, size: number): void {
  to.add(ball(0.2 * size, 10), 'gold', { x, y, z, size: [1, 1.12, 1], glow: 'lantern' });
  to.add(cone(0.17 * size, 0.12 * size, 8), 'roof', { x, y: y + 0.24 * size, z });
  to.add(cylinder(0.07 * size, 0.05 * size, 0.06 * size, 8), 'roof', { x, y: y - 0.23 * size, z });
}

function post(level: number): BufferGeometry {
  const { high, arms } = LEVELS[level] as (typeof LEVELS)[number];
  const to = builder();
  foot(to);
  to.add(cylinder(0.2, 0.3, 0.22, 6), 'stone', { y: FOOT + 0.14, glow: 'lit' });
  to.add(cylinder(0.055, 0.085, high, 7), 'wood', { y: FOOT + high / 2, glow: 'lit' });
  to.add(ball(0.09, 7), 'gold', { y: FOOT + high + 0.06, glow: 'lit' });
  for (const [i, arm] of arms.entries()) {
    const angle = arm * 2 * Math.PI;
    const [x, z] = [Math.cos(angle), Math.sin(angle)];
    const y = FOOT + high - 0.12 - i * 0.2;
    to.add(cylinder(0.03, 0.04, ARM, 5), 'wood', {
      ...{ x: (x * ARM) / 2, y, z: (z * ARM) / 2, turn: [0, -angle, -FLAT] },
    });
    lantern(to, x * ARM, y - HANGS, z * ARM, 1);
  }
  studs(to, level);
  return to.build();
}

const form = (level: number): TowerForm => ({
  stands: () => post(level),
  top: FOOT + (LEVELS[level]?.high ?? 0) + 0.15,
  lampAt: FOOT + (LEVELS[level]?.high ?? 0) - 0.4,
});

export const lamp: TowerLook = { forms: [form(0), form(1), form(2)], lamp: new Color('#ffb45e'), glow: 1.7 };
