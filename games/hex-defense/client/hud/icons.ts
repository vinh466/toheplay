// The HUD's pictures, on a square of 24: lines, or whole shapes.
export interface Drawing {
  readonly path: string;
  readonly isWhole?: true;
}

export const ICONS = {
  heart: {
    path: 'M12 20.5C5 15.5 2.8 12 2.8 8.6 2.8 5.9 4.9 4 7.3 4c1.9 0 3.6 1.1 4.7 2.9C13.1 5.1 14.8 4 16.7 4c2.4 0 4.5 1.9 4.5 4.6 0 3.4-2.2 6.9-9.2 11.9z',
    isWhole: true,
  },
  pause: { path: 'M7 5h3.6v14H7zM13.4 5H17v14h-3.6z', isWhole: true },
  play: { path: 'M7 4.5v15l12.5-7.5z', isWhole: true },
  nearer: { path: 'M12 5v14M5 12h14' },
  farther: { path: 'M5 12h14' },
  whole: { path: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5' },
  home: {
    path: 'M5 20V9.5L4 8V4.5h3V6h2.5V4.5h5V6H17V4.5h3V8l-1 1.5V20h-4.5v-3.5a2.5 2.5 0 0 0-5 0V20z',
    isWhole: true,
  },
  more: { path: 'M5 12h.01M12 12h.01M19 12h.01' },
  back: { path: 'M14.5 5l-7 7 7 7' },
  again: { path: 'M19 12a7 7 0 1 1-2.2-5.1M19.5 3.5v4.4h-4.4' },
  gear: { path: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5' },
  sound: { path: 'M4 9.5v5h3.6L12 19V5L7.6 9.5zM15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11' },
  mute: { path: 'M4 9.5v5h3.6L12 19V5L7.6 9.5zM16 9.5l5 5M21 9.5l-5 5' },
  door: { path: 'M5 20.5V9.5a7 7 0 0 1 14 0v11zM15 13.5h.01M3 20.5h18' },
  horn: {
    path: 'M3.5 6.5C4.5 13 8.5 17 15 18V7.5C10.5 9.8 6.5 9.5 3.5 6.5zM18.5 9.5l2-1M19 12.7h2.3M18.5 16l2 1',
  },
  arrow: { path: 'M4 12h15M13 6l6 6-6 6' },
} as const satisfies Readonly<Record<string, Drawing>>;

export type Icon = keyof typeof ICONS;
