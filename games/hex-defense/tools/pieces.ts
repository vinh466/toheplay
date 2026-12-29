// Which pieces of the free pack the game uses, and how many of their triangles are kept: near, and from afar. Read by
// the step that bakes them (bake.ts).

export interface Piece {
  /** Its name in the game. */
  readonly name: string;
  /** Its file in the pack, without the ending. */
  readonly file: string;
  /** The share of its triangles that stays. */
  readonly near: number;
  /** The same for its far shape. Without one, the near shape serves for both. */
  readonly far?: number;
  /** Only the parts of the file whose name says so. */
  readonly only?: (part: string) => boolean;
  /** Put down by this much, so that what turns turns about its own middle. */
  readonly down?: number;
}

const short = (name: string) =>
  name
    .replace('hex_', '')
    .replace('_waterless', '')
    .replace('building_', '')
    .replace(/_(blue|yellow)$/, '');

const from = (folder: string, names: readonly string[], near = 1, far?: number): Piece[] =>
  names.map((name) => ({ name: short(name), file: `${folder}/${name}`, near, ...(far === undefined ? {} : { far }) }));

const letters = (before: string, all: string, after = '') => [...all].map((letter) => `${before}${letter}${after}`);
const isGun = (part: string) => part.startsWith('catapult_');

export const PIECES: readonly Piece[] = [
  ...from('tiles/base', ['hex_grass', 'hex_grass_bottom', 'hex_grass_sloped_low', 'hex_grass_sloped_high']),
  ...from('tiles/roads', [...letters('hex_road_', 'ABCDEFGHIJKLM'), 'hex_road_A_sloped_low', 'hex_road_A_sloped_high']),
  ...from('tiles/rivers/waterless', [
    ...letters('hex_river_', 'ABCDEFGHIJKL', '_waterless'),
    'hex_river_A_curvy_waterless',
    'hex_river_crossing_A_waterless',
    'hex_river_crossing_B_waterless',
  ]),
  ...from('tiles/coast/waterless', letters('hex_coast_', 'ABCD', '_waterless')),
  ...from('decoration/nature', ['trees_A_small', 'trees_A_medium'], 1, 0.34),
  ...from('decoration/nature', ['trees_A_large'], 0.8, 0.28),
  ...from('decoration/nature', ['trees_B_small', 'trees_B_medium'], 0.6, 0.2),
  ...from('decoration/nature', ['trees_B_large'], 0.5, 0.15),
  ...from('decoration/nature', letters('rock_single_', 'ABCDE')),
  ...from('decoration/nature', letters('hills_', 'ABC', '_trees'), 1, 0.4),
  ...from('decoration/nature', letters('mountain_', 'ABC', '_grass'), 1, 0.4),
  ...from('decoration/nature', letters('mountain_', 'ABC', '_grass_trees'), 1, 0.4),
  ...from('buildings/neutral', ['building_bridge_A', 'building_bridge_B'], 0.8, 0.3),
  ...from('buildings/blue', ['building_castle_blue'], 0.5, 0.14),
  ...from('buildings/blue', ['building_home_A_blue', 'building_home_B_blue'], 0.5, 0.16),
  ...from('buildings/yellow', ['building_windmill_yellow', 'building_well_yellow'], 0.45, 0.14),
  ...from('buildings/blue', ['building_tower_A_blue', 'building_tower_B_blue'], 0.5, 0.14),
  {
    name: 'catapult',
    file: 'buildings/blue/building_tower_catapult_blue',
    near: 0.5,
    far: 0.14,
    only: (part) => !isGun(part),
  },
  {
    name: 'catapult_gun',
    file: 'buildings/blue/building_tower_catapult_blue',
    near: 0.6,
    far: 0.2,
    only: isGun,
    down: 1.4,
  },
];
