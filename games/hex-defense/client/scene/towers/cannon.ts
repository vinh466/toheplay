// The cannon: a round bastion, and on it a gun that turns to where it fires.
import { Color } from 'three';
import type { TowerForm, TowerLook } from '../look.ts';
import { ball, builder, cylinder, FLAT, LIT, type Model, ring } from '../shapes.ts';
import { AMBER, BLAST, foot, studs } from './parts.ts';

function bastion(level: number): Model {
  const to = builder();
  foot(to);
  to.add(cylinder(0.54, 0.6, 0.42, 10), 'stone', { y: 0.54, glow: LIT });
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4;
    to.add(cylinder(0.13, 0.13, 0.18, 4), 'stoneDark', {
      x: Math.cos(angle) * 0.48,
      y: 0.82,
      z: Math.sin(angle) * 0.48,
      turn: [0, -angle, 0],
    });
  }
  studs(to, level);
  return to.build();
}

/** Points along z from its middle. */
function gun(level: number): Model {
  const to = builder();
  const length = 0.85 + level * 0.12;
  const thick = 1 + level * 0.1;
  to.add(ball(0.29, 14), 'iron', { smooth: true, size: thick });
  to.add(cylinder(0.17, 0.2, length, 12), 'iron', {
    y: 0.14,
    z: length / 2,
    turn: [FLAT - 0.28, 0, 0],
    size: [thick, 1, thick],
    smooth: true,
  });
  to.add(ring(0.19 * thick, 0.05, 12), 'gold', {
    y: 0.14 + length * 0.138,
    z: length - 0.03,
    turn: [-0.28, 0, 0],
    smooth: true,
  });
  for (const side of [-0.33, 0.33])
    to.add(cylinder(0.24, 0.24, 0.09, 12), 'wood', { x: side, y: -0.03, turn: [0, 0, FLAT] });
  return to.build();
}

const form = (level: number): TowerForm => ({
  stands: () => bastion(level),
  turns: { model: () => gun(level), at: 0.95 },
  top: 1.3,
  lampAt: 0.6,
});

export const cannon: TowerLook = {
  forms: [form(0), form(1), form(2)],
  lamp: AMBER,
  shot: { shape: 'ball', size: 1.5, colour: new Color('#2a2f4a'), from: 1.15, arc: 1.1, halo: 1.3, burst: BLAST },
};
