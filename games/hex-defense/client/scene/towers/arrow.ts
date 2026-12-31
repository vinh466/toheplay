// The arrow tower: the pack's slim watchtower on our foot, with a lantern under its roof; the last level is a larger one.
import { BoxGeometry, type BufferGeometry, Color } from 'three';
import type { ShooterLook, TowerForm } from '../look.ts';
import type { Pieces } from '../pieces.ts';
import { ball, builder, flag } from '../shapes.ts';
import { AMBER, BLAST, FOOT, foot, studs } from './parts.ts';

const SIZES = [0.86, 0.98, 1.08] as const;

function tower(pieces: Pieces, level: number, size: number): BufferGeometry {
  const to = builder();
  foot(to);
  to.put(pieces.get(level > 1 ? 'tower_B' : 'tower_A'), { y: FOOT, size });
  to.add(ball(0.2, 7), 'gold', { y: FOOT + 1.62 * size, glow: 'lantern' });
  to.add(new BoxGeometry(0.12, 0.2, 0.04), 'window', { y: FOOT + 1.02 * size, z: 0.42 * size, glow: 'lit' });
  if (level > 0) flag(to, 0, FOOT + 2.2 * size, 0, level > 1 ? 'gold' : 'roof');
  studs(to, level);
  return to.build();
}

const form = (size: number, level: number): TowerForm => ({
  stands: (pieces) => tower(pieces, level, size),
  top: FOOT + 2.2 * size,
  lampAt: FOOT + 1.62 * size,
});

export const arrow: ShooterLook = {
  forms: SIZES.map(form),
  lamp: AMBER,
  kick: { back: 0, dip: 0.05 },
  shot: { shape: 'bolt', size: 1, colour: new Color('#ffe2a0'), from: 1.7, arc: 0, halo: 0.9, burst: BLAST, chips: 2 },
  number: new Color('#ffeeb8'),
  chart: ['#d99a00', '#ffd45e'],
};
