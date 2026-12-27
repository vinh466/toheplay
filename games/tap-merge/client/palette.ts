// The game's colours, from v1 (its src/palette.ts). The board follows the hub's theme; the blocks come in five presets
// the player picks from, the same in both themes. Every number keeps at least 4.5:1 on its block, and in every preset
// but the gradual Hoàng hôn two numbers in a row are clearly different colours (test/palette.test.ts). From 64K on, the
// preset's colours come round again with a gold ring (`blockStyle`). Spec: docs/product/games/tap-merge.md.
import type { Theme } from '@toheplay/game-sdk';

export interface BlockStyle {
  fill: string;
  /** Darker edge drawn under the block for a bit of depth. */
  edge: string;
  text: string;
  /** The gold ring of the blocks from 64K on. */
  outline?: string;
}

export type PaletteId = 'sunset' | 'bold' | 'pastel' | 'neon' | 'colorblind';
/** In the order the picker shows them. */
export const PALETTE_IDS: readonly PaletteId[] = ['sunset', 'bold', 'pastel', 'neon', 'colorblind'];
export const DEFAULT_PALETTE: PaletteId = 'sunset';
export const isPalette = (value: unknown): value is PaletteId => PALETTE_IDS.includes(value as PaletteId);

/** Blocks from [fill, text] pairs, with an edge 18% darker than the fill. */
function styles(rows: [fill: string, text: string][]): BlockStyle[] {
  const darker = (color: string) =>
    `#${[1, 3, 5]
      .map((at) => Math.round(Number.parseInt(color.slice(at, at + 2), 16) * 0.82))
      .map((channel) => channel.toString(16).padStart(2, '0'))
      .join('')}`;
  return rows.map(([fill, text]) => ({ fill, edge: darker(fill), text }));
}

// Hoàng hôn: warm and soft for small numbers, saturated and cool as they grow.
const SUNSET: BlockStyle[] = [
  { fill: '#fef3c7', edge: '#f5d98a', text: '#92400e' }, // 2
  { fill: '#fde68a', edge: '#f2c94c', text: '#92400e' }, // 4
  { fill: '#fdba74', edge: '#f59e5b', text: '#7c2d12' }, // 8
  { fill: '#fb923c', edge: '#e8772a', text: '#431407' }, // 16
  { fill: '#f97316', edge: '#dc5f0d', text: '#431407' }, // 32
  { fill: '#dc2626', edge: '#b91c1c', text: '#ffffff' }, // 64
  { fill: '#db2777', edge: '#be185d', text: '#ffffff' }, // 128
  { fill: '#9333ea', edge: '#7e22ce', text: '#ffffff' }, // 256
  { fill: '#4f46e5', edge: '#4338ca', text: '#ffffff' }, // 512
  { fill: '#2563eb', edge: '#1d4ed8', text: '#ffffff' }, // 1024
  { fill: '#06b6d4', edge: '#0891b2', text: '#083344' }, // 2048
  { fill: '#14b8a6', edge: '#0d9488', text: '#042f2e' }, // 4K
  { fill: '#22c55e', edge: '#16a34a', text: '#052e16' }, // 8K
  { fill: '#84cc16', edge: '#65a30d', text: '#1a2e05' }, // 16K
  { fill: '#eab308', edge: '#ca8a04', text: '#422006' }, // 32K
];

// Tương phản mạnh: two numbers in a row never share a hue; the second round takes other shades.
const BOLD = styles([
  ['#dc2626', '#ffffff'], // 2 red
  ['#2563eb', '#ffffff'], // 4 blue
  ['#facc15', '#422006'], // 8 yellow
  ['#15803d', '#ffffff'], // 16 green
  ['#9333ea', '#ffffff'], // 32 purple
  ['#f97316', '#431407'], // 64 orange
  ['#db2777', '#ffffff'], // 128 pink
  ['#2dd4bf', '#042f2e'], // 256 teal
  ['#1e3a8a', '#ffffff'], // 512 navy
  ['#a3e635', '#1a2e05'], // 1024 lime
  ['#9f1239', '#ffffff'], // 2048 crimson
  ['#38bdf8', '#082f49'], // 4K sky
  ['#92400e', '#ffffff'], // 8K brown
  ['#e879f9', '#4a044e'], // 16K orchid
  ['#047857', '#ffffff'], // 32K emerald
]);

// Kẹo pastel: light, soft colours, a different hue for each number, dark text.
const PASTEL = styles([
  ['#fbcfe8', '#831843'], // 2 pink
  ['#a7f3d0', '#064e3b'], // 4 mint
  ['#fef08a', '#713f12'], // 8 lemon
  ['#c4b5fd', '#3b0764'], // 16 lavender
  ['#bae6fd', '#0c4a6e'], // 32 sky
  ['#fed7aa', '#7c2d12'], // 64 peach
  ['#d9f99d', '#365314'], // 128 lime
  ['#fda4af', '#881337'], // 256 rose
  ['#99f6e4', '#134e4a'], // 512 aqua
  ['#c7d2fe', '#312e81'], // 1024 periwinkle
  ['#fcd34d', '#78350f'], // 2048 apricot
  ['#f5d0fe', '#701a75'], // 4K orchid
  ['#67e8f9', '#164e63'], // 8K cyan
  ['#86efac', '#14532d'], // 16K green
  ['#d8b4fe', '#581c87'], // 32K purple
]);

// Neon: bright, saturated colours with dark text.
const NEON = styles([
  ['#ff4fd8', '#3b0030'], // 2 pink
  ['#22d3ee', '#083344'], // 4 cyan
  ['#d9f945', '#1a2e05'], // 8 lime
  ['#c084fc', '#2e1065'], // 16 violet
  ['#fb923c', '#431407'], // 32 orange
  ['#4ade80', '#052e16'], // 64 green
  ['#f43f5e', '#1f0610'], // 128 red
  ['#38bdf8', '#082f49'], // 256 sky
  ['#facc15', '#422006'], // 512 yellow
  ['#f472b6', '#500724'], // 1024 rose
  ['#2dd4bf', '#042f2e'], // 2048 teal
  ['#818cf8', '#1e1b4b'], // 4K indigo
  ['#a3e635', '#1a2e05'], // 8K lime
  ['#e879f9', '#4a044e'], // 16K fuchsia
  ['#fde047', '#422006'], // 32K yellow
]);

// Dễ phân biệt: the Okabe–Ito palette, told apart with red–green colour blindness; from 512 on, its hues darker.
const COLORBLIND = styles([
  ['#e69f00', '#1f1300'], // 2 orange
  ['#56b4e9', '#04263a'], // 4 sky blue
  ['#009e73', '#00140e'], // 8 bluish green
  ['#f0e442', '#2e2a00'], // 16 yellow
  ['#0072b2', '#ffffff'], // 32 blue
  ['#d55e00', '#1a0b00'], // 64 vermillion
  ['#cc79a7', '#2a0a1c'], // 128 reddish purple
  ['#3d3d3d', '#ffffff'], // 256 black, softened
  ['#8a5d00', '#ffffff'], // 512 dark orange
  ['#1f6f9e', '#ffffff'], // 1024 dark sky blue
  ['#006048', '#ffffff'], // 2048 dark bluish green
  ['#a69b1c', '#1c1a00'], // 4K dark yellow
  ['#003d61', '#ffffff'], // 8K dark blue
  ['#8f3f00', '#ffffff'], // 16K dark vermillion
  ['#8c4673', '#ffffff'], // 32K dark reddish purple
]);

/** Each preset's blocks, 2 to 32K; index 0 is the block `2`. */
export const PALETTES: Record<PaletteId, readonly BlockStyle[]> = {
  sunset: SUNSET,
  bold: BOLD,
  pastel: PASTEL,
  neon: NEON,
  colorblind: COLORBLIND,
};

/** The ring of the blocks from 64K on: deep gold on the cream board, light gold on the dark one. */
export const GOLD: Record<Theme, string> = { light: '#b45309', dark: '#fcd34d' };

const rings = new Map<string, BlockStyle>();

/**
 * A block's colours. From 64K on, the preset's colours come round again (64K like 2, 128K like 4, …) with a gold
 * ring: the rising floor has retired those small numbers long before (2s at 4K, 4s at 16K, …), and in the rare
 * game where one is still there, the ring and the number tell them apart.
 */
export function blockStyle(exp: number, theme: Theme = 'light', palette: PaletteId = DEFAULT_PALETTE): BlockStyle {
  const preset = PALETTES[palette];
  const style = preset[(exp - 1) % preset.length] as BlockStyle;
  if (exp <= preset.length) return style;
  const key = `${palette}:${theme}:${exp}`;
  let ringed = rings.get(key);
  if (!ringed) {
    ringed = { ...style, outline: GOLD[theme] };
    rings.set(key, ringed);
  }
  return ringed;
}

/** What the canvas draws around the blocks. The page, the HUD and the sheets use the look's tokens in CSS. */
export interface BoardStyle {
  readonly board: string;
  /** An empty cell, seen while blocks fall. */
  readonly cell: string;
  /** The ring around the pressed block and the ones it would absorb. */
  readonly press: string;
  /** The page's colour, laid over the board when the game is over. */
  readonly dim: string;
  readonly dimAlpha: number;
  /** "+128", and its outline. */
  readonly score: string;
  readonly outline: string;
  /** "Gom 7!", and the biggest moments. */
  readonly cheer: string;
  readonly bigCheer: string;
}

/** The board is the look's `soft` and `line`, the texts its `ink` and v1's warm reds (look §2). */
export const BOARD: Record<Theme, BoardStyle> = {
  light: {
    board: '#f1e3ce',
    cell: '#e4d5c3',
    press: '#7a4a2e',
    dim: '#f6efe3',
    dimAlpha: 0.55,
    score: '#201a16',
    outline: '#fffdf8',
    cheer: '#c2410c',
    bigCheer: '#be185d',
  },
  dark: {
    board: '#332820',
    cell: '#3a2e26',
    press: '#f7ebdd',
    dim: '#171310',
    dimAlpha: 0.6,
    score: '#f7ebdd',
    outline: '#171310',
    cheer: '#fb923c',
    bigCheer: '#f472b6',
  },
};
