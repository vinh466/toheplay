// The towers in the picture: what stands, what turns on it to where it aims, and the light around both. How one moves is
// in stir.ts. The crowds of light are not only theirs, so they are given with each picture.
import { type BufferGeometry, Color, type Material, MathUtils } from 'three';
import type { FormId } from '../../content/forms.ts';
import type { TowerKind } from '../../content/units.ts';
import type { State } from '../../rules/game.ts';
import { type Hex, hexKey, sameHex } from '../../rules/hex.ts';
import type { GameMap } from '../../rules/map.ts';
import type { Eye } from './actors.ts';
import type { Crowd } from './crowd.ts';
import { type Drawn, lookOf } from './formed.ts';
import type { Night } from './lightmap.ts';
import type { TowerForm } from './look.ts';
import { TOWER_LOOKS } from './looks.ts';
import type { Pieces } from './pieces.ts';
import { surfaceAt, toWorld } from './place.ts';
import type { Stir } from './stir.ts';

const WHITE = new Color('#ffffff');
const STILL = { back: 0, dip: 0 };
/** How wide the pool of light under a tower is; by night no wider than its own cell, for beyond that it is dark. */
const [POOL, POOL_BY_NIGHT] = [4.4, 2.3];

export interface Stage {
  readonly map: GameMap;
  readonly pieces: Pieces;
  readonly material: Material;
  readonly stir: Stir;
  readonly night: Night;
  /** Makes room for the most towers there can be of one shape. */
  readonly crowdOf: (shape: BufferGeometry, material: Material) => Crowd;
  /** Where a point in the rules' fixed point is. */
  readonly at: (point: Hex) => { readonly x: number; readonly z: number };
  /** A colour at a part of its power, as strong as the lamps burn now. */
  readonly dim: (colour: Color, power: number) => Color;
}

export function createStands({ map, pieces, material, stir, night, crowdOf, at, dim }: Stage) {
  const made = (look: TowerForm) => {
    const { stands, turns } = look;
    const crowds = {
      look,
      stands: crowdOf(stands(pieces), material),
      turns: turns && crowdOf(turns.model(pieces), material),
    };
    // Shadows are kept from picture to picture (sky.ts), so what turns throws none. That a tower dips is not seen in one.
    crowds.stands.mesh.castShadow = true;
    return crowds;
  };
  type Made = ReturnType<typeof made>;
  const towers = Object.fromEntries(
    Object.entries(TOWER_LOOKS).map(([kind, { forms }]) => [kind, forms.map(made)]),
  ) as Record<TowerKind, Made[]>;
  /** A last form is made when the first of it stands: there are nine, and a game has a few. */
  const formed = new Map<FormId, Made>();
  function madeFor(tower: Drawn): Made | undefined {
    const { kind, level, form } = tower;
    const own = form && formed.get(form);
    if (own) return own;
    const plain = towers[kind][level];
    const look = lookOf(tower);
    if (!form || !look || look === plain?.look) return plain;
    const first = made(look);
    formed.set(form, first);
    return first;
  }
  /** Where each tower last aimed, by cell. */
  const aims = new Map<string, number>();

  return {
    draw(
      state: State,
      /** The steps of the game so far with the part of the next, for what circles; 0 for nothing does. */
      time: number,
      now: number,
      { liftOf, sees, without }: Eye,
      { pools, halos }: Readonly<Record<'pools' | 'halos', Crowd>>,
    ): void {
      for (const shot of state.shots) {
        const from = toWorld(shot.from.q, shot.from.r);
        const to = at(shot.at);
        aims.set(hexKey(shot.from), Math.atan2(to.x - from.x, to.z - from.z));
      }
      for (const tower of state.towers) {
        const look = TOWER_LOOKS[tower.kind];
        const crowd = without && sameHex(tower, without) ? undefined : madeFor(tower);
        if (!crowd) continue;
        const { turns, lampAt } = crowd.look;
        const { x, z } = toWorld(tower.q, tower.r);
        const y = surfaceAt(map, tower) + liftOf(tower);
        const { kick, tall } = stir.stanceOf(tower, now);
        // One that never shoots is never kicked.
        const { back, dip } = 'kick' in look ? look.kick : STILL;
        const high = tall * (1 - dip * kick);
        // Out of sight too: its shadow is kept for when the view gets there.
        crowd.stands.add(x, y, z, WHITE, 1, high);
        if (!sees(x, z)) continue;
        if (turns) {
          const aim = turns.spins ? time * turns.spins * 2 * Math.PI : (aims.get(hexKey(tower)) ?? 0);
          const [atX, atZ] = [x - Math.sin(aim) * back * kick, z - Math.cos(aim) * back * kick];
          crowd.turns?.add(atX, y + turns.at * high, atZ, WHITE, 1, tall, aim);
        }
        pools.add(x, y + 0.03, z + 0.15, dim(look.lamp, 0.17), MathUtils.lerp(POOL, POOL_BY_NIGHT, night.dark.value));
        const glow = look.glow ?? 1;
        halos.add(x, y + lampAt, z + 0.5, dim(look.lamp, 0.2 * glow), (2.2 + tower.level * 0.3) * glow);
      }
    },
    clear: () => aims.clear(),
  };
}
