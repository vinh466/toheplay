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
/** How far an arm reaches, and how far below it the middle of its lantern hangs. */
const [ARM, HANGS] = [0.44, 0.34];

/** A lantern of silk: round, with two lids, and a tassel that hangs from it. */
function lantern(to: Builder, x: number, y: number, z: number): void {
  // Dark by itself, so that its light keeps its own colour.
  to.add(ball(0.23, 9), 'wood', { x, y, z, size: [1, 0.92, 1], glow: 'silk' });
  for (const side of [1, -1]) to.add(cylinder(0.12, 0.12, 0.06, 8), 'roof', { x, y: y + side * 0.21, z, glow: 'lit' });
  to.add(cylinder(0.012, 0.012, 0.1, 4), 'gold', { x, y: y + 0.28, z });
  to.add(cone(0.05, 0.18, 6), 'roof', { x, y: y - 0.31, z, turn: [2 * FLAT, 0, 0], glow: 'lit' });
}

function post(level: number): BufferGeometry {
  const { high, arms } = LEVELS[level] as (typeof LEVELS)[number];
  const to = builder();
  foot(to);
  to.add(cylinder(0.2, 0.3, 0.2, 6), 'stone', { y: FOOT + 0.13 });
  to.add(cylinder(0.055, 0.085, high, 7), 'wood', { y: FOOT + high / 2 });
  to.add(cylinder(0.1, 0.1, 0.05, 7), 'gold', { y: FOOT + 0.3 });
  to.add(ball(0.09, 7), 'gold', { y: FOOT + high + 0.06, glow: 'lit' });
  for (const [i, arm] of arms.entries()) {
    const angle = arm * 2 * Math.PI;
    const [x, z] = [Math.cos(angle), Math.sin(angle)];
    const y = FOOT + high - 0.1 - i * 0.24;
    to.add(cylinder(0.03, 0.045, ARM, 5), 'wood', {
      ...{ x: (x * ARM) / 2, y, z: (z * ARM) / 2, turn: [0, -angle, -FLAT] },
    });
    to.add(ball(0.045, 6), 'gold', { x: x * ARM, y, z: z * ARM });
    lantern(to, x * ARM, y - HANGS, z * ARM);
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
