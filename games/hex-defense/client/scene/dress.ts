// What stands on a cell nobody can build on: trees, rocks, a hill, a mountain, a house. The level's file says only wood
// or rock; the rest is chosen here, always the same for the same cell. Only for the picture.
import type { Cell, GameMap } from '../../rules/map.ts';
import { chance } from './shapes.ts';
import { besideOn } from './tiles.ts';

export interface Thing {
  readonly name: string;
  /** From the cell's middle. */
  readonly x: number;
  readonly z: number;
  readonly size: number;
  /** In radians. */
  readonly turn: number;
}

const SIDES = [0, 1, 2, 3, 4, 5] as const;
const letterOf = (letters: string, roll: number): string => letters[Math.floor(roll * letters.length)] ?? 'A';

export function dress(map: Pick<GameMap, 'byKey'>, cell: Cell): Thing[] {
  const { q, r, ground } = cell;
  const roll = (n: number) => chance(q, r, n);
  const turn = (Math.floor(roll(41) * 6) * Math.PI) / 3;
  const whole = (name: string, size = 1): Thing[] => [{ name, x: 0, z: 0, size: size * (0.95 + roll(42) * 0.1), turn }];
  const around = SIDES.map((direction) => besideOn(map, cell, direction)?.ground);
  /** Nothing is hidden behind it that a player needs. */
  const deep = around.every((ground) => ground === 'tree' || ground === 'rock' || ground === undefined);

  if (ground === 'rock') {
    if (deep) return whole(`mountain_${letterOf('ABC', roll(43))}_grass${roll(44) < 0.5 ? '_trees' : ''}`, 0.86);
    return [0, 1, 2, 3].map((i) => ({
      name: `rock_single_${letterOf('ABCDE', roll(50 + i))}`,
      x: (roll(60 + i) - 0.5) * 0.9,
      z: (roll(70 + i) - 0.5) * 0.9,
      size: 1 + roll(80 + i),
      turn: turn + i,
    }));
  }
  if (ground !== 'tree') return [];
  const kind = roll(45);
  if (deep && kind < 0.12) return whole(`mountain_${letterOf('ABC', roll(43))}_grass_trees`, 0.86);
  if (kind < 0.26) return whole(`hills_${letterOf('ABC', roll(43))}_trees`, 0.86);
  // A house looks at the player, and has a neighbour of trees.
  const byWood = around.includes('tree');
  if (byWood && kind > 0.95) {
    const name = roll(46) < 0.75 ? `home_${letterOf('AB', roll(43))}` : roll(46) < 0.9 ? 'windmill' : 'well';
    return [{ name, x: 0, z: 0, size: 0.95, turn: ((Math.floor(roll(41) * 3) - 1) * Math.PI) / 3 }];
  }
  const size = roll(47) < 0.3 ? 'small' : roll(47) < 0.7 ? 'medium' : 'large';
  // One kind of tree for a stretch of wood, not for a cell.
  const kindOfWood = chance(Math.floor(q / 4), Math.floor(r / 4), 48) < 0.5 ? 'A' : 'B';
  return whole(`trees_${kindOfWood}_${size}`, 0.9);
}
