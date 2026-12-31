// The frost tower: crystals on a stone foot, with a cold light of their own.
import { type BufferGeometry, Color, Euler, Vector3 } from 'three';
import { ICE } from '../colours.ts';
import type { ShooterLook, TowerForm } from '../look.ts';
import { builder, cone, cylinder, FLAT, ring } from '../shapes.ts';
import { foot, studs } from './parts.ts';

function crystals(level: number): BufferGeometry {
  const to = builder();
  foot(to);
  to.add(cylinder(0.42, 0.52, 0.3, 6), 'stone', { y: 0.48, glow: 'frostLit' });
  const big = 1.15 + level * 0.15;
  for (const [x, z, radius, height, leanX, leanZ] of [
    [0, 0, 0.26, big, 0, 0],
    [0.26, 0.1, 0.15, 0.75, 0, -0.35],
    [-0.25, 0.08, 0.16, 0.85, 0, 0.32],
    [0.02, -0.26, 0.14, 0.65, -0.35, 0],
    [0.05, 0.27, 0.13, 0.55, 0.38, 0],
  ] as const) {
    const turn = [leanX, 0, leanZ] as const;
    const tip = new Vector3(0, height * 0.3 + radius * 0.6, 0).applyEuler(new Euler(...turn));
    const y = 0.6 + height * 0.3;
    to.add(cylinder(radius, radius * 0.75, height * 0.6, 6), 'ice', { x, y, z, turn, glow: 'frost' });
    to.add(cone(radius, radius * 1.2, 6), 'ice', { x: x + tip.x, y: y + tip.y, z: z + tip.z, turn, glow: 'frost' });
  }
  if (level > 1) to.add(ring(0.56, 0.03, 24), 'ice', { y: 0.95, turn: [FLAT + 0.15, 0.1, 0], glow: 'frost' });
  studs(to, level);
  return to.build();
}

const form = (level: number): TowerForm => ({ stands: () => crystals(level), top: 1.75 + level * 0.15, lampAt: 1 });

export const frost: ShooterLook = {
  forms: [form(0), form(1), form(2)],
  lamp: new Color('#3fbdf5'),
  kick: { back: 0, dip: 0.06 },
  shot: { shape: 'ball', size: 1.1, colour: ICE, from: 1.3, arc: 0, halo: 1.3, burst: ICE, chips: 5 },
  number: new Color('#a5e6ff'),
  chart: ['#0e8fc7', '#6cc7f5'],
};
