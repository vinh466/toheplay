// What the nine last forms have in common: the stone their tower had at its highest level, a golden ring at its foot, and
// a window with a light of its own.
import { BoxGeometry, type BufferGeometry } from 'three';
import type { TowerForm } from '../../look.ts';
import type { Pieces } from '../../pieces.ts';
import { type Builder, builder, FLAT, ring } from '../../shapes.ts';
import { FOOT, foot } from '../parts.ts';

export const box = (x: number, y: number, z: number) => new BoxGeometry(x, y, z);

/** How high the pack's stone is, up to the top of its battlements, and to the floor behind them. */
const [STONE, FLOOR] = [1.5, 1.3];

/** The foot with its ring. All forms have it, so one sees from afar that a tower is finished. */
export function gilded(to: Builder): void {
  foot(to);
  to.add(ring(0.66, 0.055, 30), 'gold', { y: FOOT + 0.02, turn: [FLAT, 0, 0], glow: 'lit' });
}

/** The stone, `high` times as high as the pack made it. Gives the height of the floor on top of it. */
export function stone(to: Builder, pieces: Pieces, high: number, icy = false): number {
  gilded(to);
  to.put(pieces.get('catapult'), { y: FOOT, size: [1, high, 1] });
  // Its own windows are dark; somebody is at home in these three.
  for (const [side, at, far] of [
    [0, 0.72, 0.42],
    [-1, 0.95, 0.41],
    [1, 0.95, 0.41],
  ] as const) {
    const angle = side * (Math.PI / 3);
    to.add(box(0.14, 0.2, 0.06), icy ? 'ice' : 'window', {
      ...{ x: Math.sin(angle) * far, y: FOOT + at * high, z: Math.cos(angle) * far },
      ...{ turn: [0, angle, 0], glow: icy ? 'frost' : 'lit' },
    });
  }
  return FOOT + FLOOR * high;
}
/** Where the stone ends, for what is wider than it. */
export const brim = (high: number): number => FOOT + STONE * high;

const drawn = (draw: (to: Builder) => void): BufferGeometry => {
  const to = builder();
  draw(to);
  return to.build();
};
type Head = NonNullable<TowerForm['turns']>;
/** A look from what is drawn on the ground and what turns above it. */
export const shape = (
  { top, lampAt }: Pick<TowerForm, 'top' | 'lampAt'>,
  stands: (to: Builder, pieces: Pieces) => void,
  head?: Omit<Head, 'model'> & { readonly draw: (to: Builder) => void },
): TowerForm => ({
  ...{ top, lampAt },
  stands: (pieces) => drawn((to) => stands(to, pieces)),
  ...(head && { turns: { at: head.at, spins: head.spins, model: () => drawn(head.draw) } }),
});
