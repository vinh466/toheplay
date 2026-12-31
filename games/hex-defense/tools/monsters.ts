// What is taken of the free pack of monsters: which one an enemy is, how it moves, and which of our paints its parts wear.
// tools/bake-monsters.ts makes a file of each.

import type { Paint } from '../client/scene/paints.ts';
import type { Glow } from '../client/scene/shapes.ts';
import type { EnemyKind } from '../content/units.ts';

export type Wear = Paint | { readonly paint: Paint; readonly glow: Glow };

export interface MonsterSource {
  readonly file: string;
  /** The clips' names in the pack. */
  readonly walk: string;
  readonly fall: string;
  /**
   * How far from its middle it reaches to a side, of its size on the road: 1 for a ball, more for one whose arms stand
   * out.
   */
  readonly reach: number;
  /** How far it gets with one round of its walk, of its size on the road: so its feet hold the ground. */
  readonly stride: number;
  /** Triangles seen from near and from afar. */
  readonly near: number;
  readonly far: number;
  /** By the material's name in the pack, or by `mesh/material` where one mesh wears it otherwise. */
  readonly wears: Readonly<Record<string, Wear>>;
}

const EYES = { Eye_White: { paint: 'white', glow: 'eye' }, Eye_Black: 'black' } as const;

/** Who has no line here wears another's file (client/scene/looks.ts). */
export const MONSTERS: Readonly<Partial<Record<EnemyKind, MonsterSource>>> = {
  walker: {
    file: 'pink-slime',
    walk: 'Walk',
    fall: 'Death',
    reach: 1,
    stride: 1.7,
    near: 620,
    far: 200,
    wears: { ...EYES, Pink_Main: 'walker', Pink_Secondary: 'iron' },
  },
  runner: {
    file: 'dino',
    walk: 'Run',
    fall: 'Death',
    reach: 1.35,
    stride: 3.4,
    near: 800,
    far: 260,
    wears: { ...EYES, Dino_Main: 'runner', Dino_Secondary: 'gold', Dino_Teeth: 'white', Dino_Tongue: 'brute' },
  },
  brute: {
    file: 'blue-demon',
    walk: 'Walk',
    fall: 'Death',
    reach: 1.3,
    stride: 3.6,
    near: 900,
    far: 300,
    wears: { ...EYES, BlueDemon_Main: 'brute', BlueDemon_Secondary: 'gold', Wood: 'wood', Straps: 'stone' },
  },
  shell: {
    file: 'green-spiky-blob',
    walk: 'Walk',
    fall: 'Death',
    reach: 1.1,
    stride: 1.7,
    near: 800,
    far: 280,
    wears: { ...EYES, Green_Main: 'shell', 'GreenSpiky_Blob/Eye_White': 'stone' },
  },
  // The same family as the walker, but a heap and no drop: with arms, and a mouth.
  mother: {
    file: 'green-blob',
    walk: 'Walk',
    fall: 'Death',
    reach: 1.05,
    stride: 1.7,
    near: 1000,
    far: 320,
    wears: { ...EYES, Green_Main: 'mother' },
  },
  boulder: {
    file: 'yeti-blob',
    walk: 'Walk',
    fall: 'Death',
    reach: 1.05,
    stride: 1.7,
    near: 1000,
    far: 320,
    wears: { ...EYES, Yeti_Main: 'boulder', Yeti_Secondary: 'boulderLight', Teeth: 'white', Tongue: 'brute' },
  },
};
