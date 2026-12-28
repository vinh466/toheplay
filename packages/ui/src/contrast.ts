// The look's colours and every pair of them the screens use, with the WCAG 2.2 AA target each must meet (look §2).
// tokens.css holds the same values for the browser; test/tokens.test.ts keeps the two equal, and
// test/contrast.test.ts fails a pair under its target. The e2e suite uses `contrastRatio` on rendered pages.

export type Theme = 'light' | 'dark';

export const TOKENS = {
  light: {
    page: '#ffffff',
    surface: '#ffffff',
    soft: '#eceef1',
    line: '#dfe2e7',
    'line-ink': '#747b88',
    ink: '#0e1116',
    'ink-soft': '#59606c',
    accent: '#0e1116',
    brand: '#0e1116',
    'brand-strong': '#2b313b',
    'on-brand': '#ffffff',
    danger: '#b91c1c',
    notice: '#0e1116',
    'notice-ink': '#ffffff',
    focus: '#0e1116',
  },
  dark: {
    page: '#0a0c0f',
    surface: '#15181d',
    soft: '#21262d',
    line: '#2a3038',
    'line-ink': '#8b93a1',
    ink: '#f5f7f9',
    'ink-soft': '#a7afbb',
    accent: '#f5f7f9',
    brand: '#f5f7f9',
    'brand-strong': '#cfd5dd',
    'on-brand': '#0a0c0f',
    danger: '#fca5a5',
    notice: '#f5f7f9',
    'notice-ink': '#0a0c0f',
    focus: '#f5f7f9',
  },
} as const satisfies Record<Theme, Record<string, string>>;

export type Token = keyof (typeof TOKENS)['light'];

/** The stage under a game's picture, one set for both themes, and the least dark its words ever stand on (look §5). */
export const STAGE = { stage: '#0a0c0f', 'on-stage': '#ffffff', leastShade: 0.6 } as const;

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
  { fg: 'ink', bg: 'soft', target: TEXT, use: 'the letter of a game without a picture' },
  { fg: 'accent', bg: 'soft', target: TEXT, use: 'a quiet button' },
  { fg: 'accent', bg: 'page', target: TEXT, use: 'a link on the page' },
  { fg: 'accent', bg: 'surface', target: TEXT, use: 'a link on a card' },
  { fg: 'on-brand', bg: 'brand', target: TEXT, use: 'the action to take' },
  { fg: 'on-brand', bg: 'brand-strong', target: TEXT, use: 'the action to take, pressed' },
  { fg: 'danger', bg: 'surface', target: TEXT, use: 'an error on a card or a sheet' },
  { fg: 'danger', bg: 'soft', target: TEXT, use: 'a quiet button that deletes' },
  { fg: 'danger', bg: 'page', target: TEXT, use: 'an error on the page' },
  { fg: 'notice-ink', bg: 'notice', target: TEXT, use: 'a status pill' },
  { fg: 'brand', bg: 'page', target: LARGE, use: "a brand button's edge" },
  { fg: 'focus', bg: 'page', target: LARGE, use: 'the focus ring' },
  { fg: 'line-ink', bg: 'surface', target: LARGE, use: "an input's border" },
  { fg: 'line-ink', bg: 'page', target: LARGE, use: "an input's border on the page" },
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
