// What would stand on the chosen cell: the tower itself, pale and without a shadow, for it is not there yet.
import { Mesh, type Scene } from 'three';
import { type Drawn, lookOf } from './formed.ts';
import type { Materials } from './materials.ts';
import type { Pieces } from './pieces.ts';

/** A tower at one of its levels, from 0, or with a last form. */
export type Ghost = Drawn;

export function createGhost(scene: Scene, pieces: Pieces, material: Materials['pale']) {
  let shown = '';
  let parts: Mesh[] = [];
  function clear(): void {
    scene.remove(...parts);
    for (const { geometry } of parts) geometry.dispose();
    parts = [];
    shown = '';
  }
  return {
    /** Shows it with its foot at a place, or none. */
    show(ghost: Ghost | undefined, x = 0, y = 0, z = 0): void {
      const next = ghost ? `${ghost.kind}${ghost.level}${ghost.form ?? ''}` : '';
      if (next !== shown) {
        clear();
        shown = next;
        const form = ghost && lookOf(ghost);
        if (form) {
          parts = [new Mesh(form.stands(pieces), material)];
          if (form.turns) {
            const turns = new Mesh(form.turns.model(pieces), material);
            turns.userData.at = form.turns.at;
            parts.push(turns);
          }
          scene.add(...parts);
        }
      }
      for (const part of parts) part.position.set(x, y + (part.userData.at ?? 0), z);
    },
    /** What turns of it, if anything does. */
    get head(): Mesh | undefined {
      return parts[1];
    },
    dispose: clear,
  };
}
