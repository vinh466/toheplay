// The chosen cell: its whole block comes out of the land, lit and with a bright rim, and what stands on it comes too. Its
// colour says what one can do there, never whose it is.
import { BackSide, type BufferGeometry, Color, CylinderGeometry, Mesh, MeshBasicMaterial, type Scene } from 'three';
import type { Hex } from '../../rules/hex.ts';
import { hexKey } from '../../rules/hex.ts';
import type { GameMap } from '../../rules/map.ts';
import type { Ground } from './materials.ts';
import { surfaceAt, toWorld } from './place.ts';

/** `can`: one can build here; `dear`: not yet, for want of gold; `mine`: a tower of one's own. */
export type Chosen = 'can' | 'dear' | 'mine';
const INKS: Readonly<Record<Chosen, Color>> = {
  can: new Color('#ffd35c'),
  dear: new Color('#8fa3cf'),
  mine: new Color('#ffffff'),
};
/** How far it comes out: about a quarter of a cell's width. */
export const LIFT = 0.46;
const RISE_MS = 190;

export interface Block {
  /** Shows a cell's block, or none. Without a time it is up at once. */
  show(hex: Hex | undefined, as: Chosen, cellWidth: number, now: number): void;
  /** How far a cell is out of the land now. */
  liftOf(hex: Hex): number;
  readonly rising: boolean;
  dispose(): void;
}

/** `changed`: what stands has moved, so the shadows are old. */
export function createBlock(
  scene: Scene,
  map: GameMap,
  ground: Ground,
  build: (hex: Hex) => BufferGeometry,
  changed: () => void,
): Block {
  // A wall around it seen from the inside, so that only what is wider than the block is seen of it.
  const wall = new CylinderGeometry(1, 1, 1, 6, 1, true);
  const rim = new Mesh(wall, new MeshBasicMaterial({ side: BackSide, toneMapped: false }));
  rim.visible = false;
  scene.add(rim);
  let block: Mesh | undefined;
  let key = '';
  let since: number | undefined;
  let up = 0;

  function clear(): void {
    if (block) {
      scene.remove(block);
      block.geometry.dispose();
    }
    block = undefined;
    rim.visible = false;
    key = '';
    since = undefined;
    up = 0;
    ground.lift.w = 0;
  }

  return {
    show(hex, as, cellWidth, now) {
      const next = hex ? hexKey(hex) : '';
      if (next !== key) {
        clear();
        changed();
        if (hex) {
          block = new Mesh(build(hex), ground.material);
          block.castShadow = block.receiveShadow = true;
          scene.add(block);
          since = now > 0 ? now : undefined;
        }
        key = next;
      }
      if (!block || !hex) return;
      const share = since === undefined || now === 0 ? 1 : Math.min(1, (now - since) / RISE_MS);
      // A little too far, and back.
      const eased = 1 + 2.2 * (share - 1) ** 3 + 1.2 * (share - 1) ** 2;
      if (share === 1 && since !== undefined) {
        since = undefined;
        changed();
      }
      up = LIFT * eased;
      const { x, z } = toWorld(hex.q, hex.r);
      const top = surfaceAt(map, hex);
      block.position.y = up;
      const ink = INKS[as];
      ground.lift.set(x, top + up, z, 1);
      ground.ink.copy(ink);
      const wide = 1.03 + 1.3 / cellWidth;
      const high = up + 0.05;
      rim.visible = true;
      rim.position.set(x, top + high / 2, z);
      rim.scale.set(wide, high, wide);
      rim.material.color.copy(ink);
    },
    liftOf: (hex) => (hexKey(hex) === key ? up : 0),
    get rising() {
      return since !== undefined;
    },
    dispose() {
      clear();
      scene.remove(rim);
      rim.geometry.dispose();
      rim.material.dispose();
    },
  };
}
