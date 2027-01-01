// What each sound of the game is made of: pieces of Kenney's recordings (assets/source/kenney-*), faster or slower, one
// over another. tools/bake-sounds.ts makes the file that client/sound/effects.ts plays.
import type { EffectName } from '../client/sound/effects.ts';

export interface Layer {
  /** The file's name within assets/source. `#` stands for the take: 1, 2, 3. */
  readonly file: string;
  /** How loud, against the other layers. */
  readonly gain?: number;
  /** 2 is twice as fast and an octave higher. */
  readonly rate?: number;
  /** When it begins, in seconds. */
  readonly at?: number;
}

export interface Recipe {
  readonly layers: readonly Layer[];
  /** In seconds; the end fades out. */
  readonly lasts: number;
  /** What is heard again and again has three, or it would sound like a machine. */
  readonly takes?: 3;
}

const impact = (name: string): string => `kenney-impact/impact_${name}_00#.ogg`;
const rpg = (name: string): string => `kenney-rpg/${name}.ogg`;
/** A few notes on one bell, by how much higher each is than the first, and how far apart. */
const bells = (rate: number, notes: readonly number[], apart: number): readonly Layer[] =>
  notes.map((note, i) => ({ file: 'kenney-impact/impact_bell_heavy_001.ogg', rate: rate * note, at: i * apart }));

/** Who has none here sounds like another (`like` in effects.ts). */
export const RECIPES: Readonly<Partial<Record<EffectName, Recipe>>> = {
  // A string lets go, and something light is away.
  'shot-arrow': {
    layers: [
      { file: impact('wood_light'), rate: 1.35, gain: 0.7 },
      { file: rpg('cloth_#'), rate: 2.4, gain: 0.9 },
    ],
    lasts: 0.2,
    takes: 3,
  },
  // Wood that strikes a stop, over a dull thud.
  'shot-cannon': {
    layers: [
      { file: impact('soft_heavy'), rate: 0.9 },
      { file: impact('wood_heavy'), rate: 0.85, gain: 0.7 },
    ],
    lasts: 0.4,
    takes: 3,
  },
  'shot-frost': {
    layers: [
      { file: impact('glass_light'), rate: 1.5, gain: 0.5 },
      { file: rpg('cloth_#'), rate: 2.8, gain: 0.7 },
    ],
    lasts: 0.24,
    takes: 3,
  },
  'lands-arrow': {
    layers: [{ file: impact('generic_light') }, { file: impact('soft_medium'), gain: 0.6 }],
    lasts: 0.13,
    takes: 3,
  },
  // Stones that burst, and the ground under them.
  'lands-cannon': {
    layers: [
      { file: impact('mining'), rate: 0.8 },
      { file: impact('punch_heavy'), rate: 0.7, gain: 0.9 },
    ],
    lasts: 0.7,
    takes: 3,
  },
  'lands-frost': { layers: [{ file: impact('glass_medium'), rate: 1.25 }], lasts: 0.4, takes: 3 },
  'breaks-ice': {
    layers: [
      { file: impact('glass_heavy'), rate: 1.1 },
      { file: impact('glass_light'), rate: 1.3, gain: 0.6, at: 0.05 },
    ],
    lasts: 0.4,
    takes: 3,
  },
  'off-armour': { layers: [{ file: impact('metal_light'), rate: 0.85 }], lasts: 0.25, takes: 3 },
  falls: {
    layers: [
      { file: impact('punch_medium'), rate: 0.85, gain: 0.8 },
      { file: impact('soft_medium'), rate: 0.8, at: 0.13 },
    ],
    lasts: 0.45,
    takes: 3,
  },
  'gets-through': { layers: bells(0.5, [1], 0), lasts: 1.6 },
  // Two heavy steps far down, and a bell under them.
  'boss-comes': {
    layers: [
      { file: 'kenney-impact/impact_punch_heavy_001.ogg', rate: 0.5 },
      { file: 'kenney-impact/impact_soft_heavy_001.ogg', rate: 0.5, gain: 0.8 },
      { file: 'kenney-impact/impact_punch_heavy_002.ogg', rate: 0.45, at: 0.55 },
      { file: 'kenney-impact/impact_soft_heavy_002.ogg', rate: 0.45, gain: 0.8, at: 0.55 },
      { file: 'kenney-impact/impact_bell_heavy_001.ogg', rate: 0.4, gain: 0.35, at: 0.55 },
    ],
    lasts: 1.9,
  },
  // Something large tears, and drops of it fall.
  'boss-acts': {
    layers: [
      { file: 'kenney-impact/impact_soft_heavy_003.ogg', rate: 0.6 },
      { file: 'kenney-rpg/cloth_2.ogg', rate: 0.8, gain: 0.9 },
      { file: 'kenney-impact/impact_soft_medium_001.ogg', rate: 1.2, gain: 0.6, at: 0.16 },
      { file: 'kenney-impact/impact_soft_medium_002.ogg', rate: 1.35, gain: 0.5, at: 0.25 },
      { file: 'kenney-impact/impact_soft_medium_003.ogg', rate: 1.5, gain: 0.4, at: 0.33 },
    ],
    lasts: 0.7,
  },
  'boss-falls': {
    layers: [
      { file: 'kenney-impact/impact_soft_heavy_001.ogg', rate: 0.55 },
      { file: 'kenney-impact/impact_punch_heavy_003.ogg', rate: 0.5, gain: 0.9, at: 0.12 },
      { file: 'kenney-impact/impact_mining_002.ogg', rate: 0.55, gain: 0.7, at: 0.3 },
      { file: 'kenney-impact/impact_bell_heavy_001.ogg', rate: 1, gain: 0.3, at: 0.45 },
      { file: 'kenney-impact/impact_bell_heavy_001.ogg', rate: 1.5, gain: 0.3, at: 0.6 },
    ],
    lasts: 1.7,
  },
  build: {
    layers: [
      { file: impact('plank_medium') },
      { file: impact('mining'), rate: 0.95, gain: 0.7, at: 0.09 },
      { file: impact('wood_heavy'), gain: 0.8, at: 0.22 },
    ],
    lasts: 0.75,
  },
  raise: {
    layers: [
      { file: impact('wood_medium') },
      { file: impact('wood_medium'), rate: 1.2, at: 0.1 },
      { file: impact('bell_heavy'), rate: 1.6, gain: 0.35, at: 0.2 },
    ],
    lasts: 0.8,
  },
  sell: { layers: [{ file: rpg('handle_coins') }, { file: impact('wood_heavy'), gain: 0.5 }], lasts: 0.6 },
  // Under a finger: soft and short, for one hears them all the time.
  press: {
    layers: [
      { file: impact('soft_medium'), rate: 1.7 },
      { file: impact('wood_light'), rate: 0.9, gain: 0.25 },
    ],
    lasts: 0.14,
    takes: 3,
  },
  // Grass and earth that give way.
  tile: {
    layers: [
      { file: 'kenney-impact/footstep_grass_00#.ogg', rate: 1.1 },
      { file: impact('soft_medium'), rate: 1.1, gain: 0.6 },
    ],
    lasts: 0.28,
    takes: 3,
  },
  refused: {
    layers: [
      { file: impact('wood_light'), rate: 0.7 },
      { file: impact('wood_light'), rate: 0.6, at: 0.11 },
    ],
    lasts: 0.3,
  },
  wave: { layers: bells(0.8, [1, 1], 0.38), lasts: 1.5 },
  cleared: { layers: bells(1, [1, 5 / 4, 3 / 2], 0.14), lasts: 1.2 },
  nightfall: { layers: bells(0.67, [3 / 2, 1], 0.5), lasts: 2 },
  won: { layers: bells(1, [1, 5 / 4, 3 / 2, 2], 0.17), lasts: 1.5 },
  lost: { layers: bells(0.8, [1, 5 / 6, 2 / 3], 0.34), lasts: 2.2 },
  // A puff through a hollow reed, and a drop that falls on something soft.
  'shot-poison': {
    layers: [
      { file: rpg('cloth_#'), rate: 1.9 },
      { file: impact('soft_medium'), rate: 1.9, gain: 0.5 },
    ],
    lasts: 0.22,
    takes: 3,
  },
  'lands-poison': {
    layers: [
      { file: impact('soft_medium'), rate: 1.5 },
      { file: impact('soft_medium'), rate: 2.1, gain: 0.6, at: 0.07 },
    ],
    lasts: 0.24,
    takes: 3,
  },
};
