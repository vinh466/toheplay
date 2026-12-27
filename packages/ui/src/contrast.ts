// The look's colours and every pair of them the screens use, with the WCAG 2.2 AA target each must meet (look §2).
// tokens.css holds the same values for the browser; test/tokens.test.ts keeps the two equal, and
// test/contrast.test.ts fails a pair under its target. The e2e suite uses `contrastRatio` on rendered pages.

export type Theme = 'light' | 'dark';

export const TOKENS = {
  light: {
    page: '#f6efe3',
    surface: '#fffdf8',
    soft: '#f1e3ce',
    line: '#e4d5c3',
    'line-ink': '#201a16',
    ink: '#201a16',
    'ink-soft': '#6b5a4e',
    accent: '#7a4a2e',
    brand: '#c8402a',
    'brand-strong': '#a62f1f',
    'on-brand': '#ffffff',
    danger: '#b91c1c',
    notice: '#fef3c7',
    'notice-ink': '#78350f',
    focus: '#c8402a',
  },
  dark: {
    page: '#171310',
    surface: '#221c18',
    soft: '#332820',
    line: '#3a2e26',
    'line-ink': '#e9d9c6',
    ink: '#f7ebdd',
    'ink-soft': '#cdb6a1',
    accent: '#f0b38f',
    brand: '#c8402a',
    'brand-strong': '#a62f1f',
    'on-brand': '#ffffff',
    danger: '#fca5a5',
    notice: '#3a2e12',
    'notice-ink': '#fcd34d',
    focus: '#f08a6a',
  },
} as const satisfies Record<Theme, Record<string, string>>;

export type Token = keyof (typeof TOKENS)['light'];

/** The cards' bands and the letter on them: one set for both themes (look §5). */
export const BANDS = {
  clay: '#f3c9b8',
  turmeric: '#f5dba0',
  leaf: '#cfe0cf',
  indigo: '#c9d8ea',
} as const;
export const BAND_INK = '#201a16';

/** Text needs 4.5:1; large text (24 px, or 18.66 px bold) and the parts of a control need 3:1. */
export const TEXT = 4.5;
export const LARGE = 3;

export interface Pair {
  readonly fg: Token;
  readonly bg: Token;
  readonly target: number;
  readonly use: string;
}

/** Every pair the screens use. A screen that adds one adds it here (look §7, item 1). */
export const PAIRS: readonly Pair[] = [
  { fg: 'ink', bg: 'page', target: TEXT, use: 'text on the page' },
  { fg: 'ink', bg: 'surface', target: TEXT, use: 'text on a card, an input or a sheet' },
  { fg: 'ink-soft', bg: 'page', target: TEXT, use: 'secondary text on the page' },
  { fg: 'ink-soft', bg: 'surface', target: TEXT, use: 'secondary text on a card or a sheet' },
  { fg: 'ink-soft', bg: 'soft', target: TEXT, use: 'secondary text on a quiet button or box' },
  { fg: 'accent', bg: 'soft', target: TEXT, use: 'a quiet button' },
  { fg: 'accent', bg: 'page', target: TEXT, use: 'a link on the page' },
  { fg: 'accent', bg: 'surface', target: TEXT, use: 'a link on a card' },
  { fg: 'on-brand', bg: 'brand', target: TEXT, use: 'the action to take' },
  { fg: 'on-brand', bg: 'brand-strong', target: TEXT, use: 'the action to take, pressed' },
  { fg: 'danger', bg: 'surface', target: TEXT, use: 'an error on a card or a sheet' },
  { fg: 'danger', bg: 'page', target: TEXT, use: 'an error on the page' },
  { fg: 'notice-ink', bg: 'notice', target: TEXT, use: 'a status pill' },
  { fg: 'notice-ink', bg: 'page', target: LARGE, use: 'stars on the page' },
  { fg: 'notice-ink', bg: 'surface', target: LARGE, use: 'stars on a card or a sheet' },
  { fg: 'notice-ink', bg: 'soft', target: LARGE, use: 'stars on a quiet button' },
  { fg: 'brand', bg: 'page', target: LARGE, use: "the wordmark, and a brand button's edge" },
  { fg: 'focus', bg: 'page', target: LARGE, use: 'the focus ring' },
  { fg: 'line-ink', bg: 'surface', target: LARGE, use: "a card's or a button's border" },
  { fg: 'line-ink', bg: 'page', target: LARGE, use: "a card's border on the page" },
];

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** The relative luminance of an sRGB colour given as `#rrggbb` or `[r, g, b]` (WCAG 2.2, "relative luminance"). */
export function luminance(color: string | readonly [number, number, number]): number {
  const [r, g, b] = typeof color === 'string' ? hexToRgb(color) : color;
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function hexToRgb(hex: string): [number, number, number] {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!match) throw new TypeError(`not a #rrggbb colour: ${hex}`);
  return [
    Number.parseInt(match[1] as string, 16),
    Number.parseInt(match[2] as string, 16),
    Number.parseInt(match[3] as string, 16),
  ];
}

/** The contrast ratio of two colours, from 1 to 21. */
export function contrastRatio(
  a: string | readonly [number, number, number],
  b: string | readonly [number, number, number],
): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
