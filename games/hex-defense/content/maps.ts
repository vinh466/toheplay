// The maps. Odd rows sit half a cell to the right. `S` the gate, `#` the road, `E` the keep, `t` a tree, `o` a rock.
import { type GameMap, parseMap } from '../rules/map.ts';

export const FIRST_MAP: GameMap = parseMap(
  'first',
  `
  . S . . t . .
   . # . . . . .
  . . # # # # .
   t . . . . # .
  . . . o . # .
   . # # # # . .
  . # . . . . t
   . # . . . . .
  . . # # # # .
   . . . . . # .
  o . . . . E .
  `,
);

export const MAPS: Readonly<Record<string, GameMap>> = { [FIRST_MAP.id]: FIRST_MAP };
