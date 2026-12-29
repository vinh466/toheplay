// The arrow tower: a slim stone tower with a lantern under its roof.
import { Color } from 'three';
import type { TowerForm, TowerLook } from '../look.ts';
import { ball, builder, cone, cylinder, FLAT, flag, LANTERN, LIT, type Model, ring } from '../shapes.ts';
import { AMBER, BLAST, foot, studs } from './parts.ts';

const shaft = (level: number) => 0.7 + level * 0.24;

function tower(level: number): Model {
  const to = builder();
  const height = shaft(level);
  const eaves = 0.35 + height;
  foot(to);
  to.add(cylinder(0.32, 0.43, height, 8), 'stone', { y: 0.35 + height / 2, glow: LIT });
  to.add(cylinder(0.5, 0.36, 0.17, 8), 'wood', { y: eaves + 0.05 });
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4;
    to.add(cylinder(0.035, 0.035, 0.32, 4), 'wood', {
      x: Math.cos(angle) * 0.42,
      y: eaves + 0.26,
      z: Math.sin(angle) * 0.42,
    });
  }
  to.add(ball(0.2, 8), 'gold', { y: eaves + 0.25, glow: LANTERN, smooth: true });
  to.add(cone(0.66, 0.72, 8), 'roof', { y: eaves + 0.74 });
  if (level > 0) to.add(ring(0.62, 0.035, 8), 'gold', { y: eaves + 0.41, turn: [FLAT, 0, Math.PI / 8] });
  flag(to, 0, eaves + 1.02, 0, level > 1 ? 'gold' : 'roofBlue');
  studs(to, level);
  return to.build();
}

const form = (level: number): TowerForm => ({
  stands: () => tower(level),
  top: 1.4 + shaft(level),
  lampAt: 0.55 + shaft(level),
});

export const arrow: TowerLook = {
  forms: [form(0), form(1), form(2)],
  lamp: AMBER,
  shot: { shape: 'bolt', size: 1, colour: new Color('#ffe2a0'), from: 1.3, arc: 0, halo: 0.9, burst: BLAST },
};
