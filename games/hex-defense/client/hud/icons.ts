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
  friend: {
    path: 'M3 20v-1.5a5.5 5.5 0 0 1 11 0V20M8.5 10.5a3.25 3.25 0 1 0 0-6.5 3.25 3.25 0 0 0 0 6.5M18.5 8v6M15.5 11h6',
  },
  horn: {
    path: 'M3.5 6.5C4.5 13 8.5 17 15 18V7.5C10.5 9.8 6.5 9.5 3.5 6.5zM18.5 9.5l2-1M19 12.7h2.3M18.5 16l2 1',
  },
  raise: { path: 'M12 19.5V6M6 11.5L12 5.5l6 6' },
  sell: {
    path: 'M9.2 7.5h5.6c3.4 2.4 5.2 5.6 5.2 8.4 0 3-2.4 4.6-8 4.6s-8-1.6-8-4.6c0-2.8 1.8-6 5.2-8.4zM8 3.5h8l-1.6 2.7H9.6z',
    isWhole: true,
  },
  facts: { path: 'M5 19.5v-6M12 19.5v-15M19 19.5v-9.5' },
  form: { path: 'M4.6 16.4L3 7.6l5 3.6 4-6.4 4 6.4 5-3.6-1.6 8.8zM4.8 18.2h14.4v2.2H4.8z', isWhole: true },
  aim: { path: 'M12 5.5a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13zM12 2.5v5M12 16.5v5M2.5 12h5M16.5 12h5' },
  close: { path: 'M6 6l12 12M18 6L6 18' },
  check: { path: 'M5.5 12.5l4.3 4.5L18.5 7.5' },
  lock: {
    path: 'M7 10.5V8a5 5 0 0 1 10 0v2.5h1.2v9.7H5.8v-9.7zm2.6 0h4.8V8a2.4 2.4 0 0 0-4.8 0z',
    isWhole: true,
  },
  arrow: { path: 'M4 12h15M13 6l6 6-6 6' },
  // The way through the game: two islands, a lamp that burns, the next one, and what there is to know.
  islands: { path: 'M3.5 13.5h9l-1.8-5H5.6zM8 8.5V5M12.5 20h8l-1.6-4.5h-4.8zM3 17.5c1.5-1 3-1 4.5 0' },
  lamp: {
    path: 'M12 2.5c2.6 3.2 4.6 5.4 4.6 8.2a4.6 4.6 0 0 1-9.2 0c0-1.7.8-3 1.9-4.1.2 1.2.8 1.9 1.6 2.1C10.6 6.5 10.9 4.5 12 2.5zM7 17.5h10v1.8H7zM9 20.7h6v1.8H9z',
    isWhole: true,
  },
  next: { path: 'M9.5 5l7 7-7 7' },
  about: { path: 'M12 11.5v5M12 7.8h.01M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17z' },
  sword: { path: 'M19.5 4.5l-10 10M6.5 11.5l6 6M8.8 15.2l-4 4' },
  fold: { path: 'M5.5 9l6.5 6.5L18.5 9' },
} as const satisfies Readonly<Record<string, Drawing>>;

export type Icon = keyof typeof ICONS;
