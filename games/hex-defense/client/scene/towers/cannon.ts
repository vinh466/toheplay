// The cannon: the pack's siege engine on our foot; its upper part turns to where it fires.
import { BoxGeometry, type BufferGeometry, Color } from 'three';
import type { ShooterLook, TowerForm } from '../look.ts';
import type { Pieces } from '../pieces.ts';
import { builder } from '../shapes.ts';
import { AMBER, BLAST, FOOT, foot, studs } from './parts.ts';

function base(pieces: Pieces, level: number): BufferGeometry {
  const to = builder();
  foot(to);
  to.put(pieces.get('catapult'), { y: FOOT, size: [0.98, 0.72, 0.98] });
  to.add(new BoxGeometry(0.14, 0.18, 0.05), 'gold', { y: 0.78, z: 0.5, glow: 'lantern' });
  studs(to, level);
  return to.build();
}

/** The pack's looks back along z. */
function gun(pieces: Pieces, level: number): BufferGeometry {
  const to = builder();
  to.put(pieces.get('catapult_gun'), { size: 1.25 + level * 0.18, turn: [0, Math.PI, 0] });
  return to.build();
}

const form = (level: number): TowerForm => ({
  stands: (pieces) => base(pieces, level),
  turns: { model: (pieces) => gun(pieces, level), at: 1.32 },
  top: 1.9,
  lampAt: 0.78,
});

export const cannon: ShooterLook = {
  forms: [form(0), form(1), form(2)],
  lamp: AMBER,
  kick: { back: 0.3, dip: 0.05 },
  shot: {
    shape: 'ball',
    size: 1.5,
    colour: new Color('#2a2f4a'),
    from: 1.4,
    arc: 1.1,
    halo: 1.3,
    burst: BLAST,
    chips: 9,
  },
  number: new Color('#ffb765'),
  chart: ['#c2410c', '#ff8a4a'],
};
