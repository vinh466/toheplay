// The three palettes of the HUD (Q-069): one set of shapes in three stuffs. A face runs from its first colour above to
// its second below. Words stand out from what they are on by 4.5 to 1, whatever land shows through (test/hud.test.ts).
import type { ValueOf } from '../settings/list.ts';

/** What a thing is made of: something to read, something to press, what to do next, taking away, and what is off. */
export type Tone = 'plate' | 'tile' | 'next' | 'away' | 'off';

export interface Stuff {
  readonly face: string;
  readonly low: string;
  /** How much of the land it covers. */
  readonly alpha: number;
  readonly ink: string;
  /** The light along its edge, and how round it looks, 0 to 1. */
  readonly edge: number;
  readonly puff: number;
  /** The colour of its shadow, where that is not everyone's. */
  readonly glow?: string;
}

export interface Skin {
  readonly stuffs: Readonly<Record<Tone, Stuff>>;
  /** On a plate: words beside, gold, too dear; the track of what is still to come. */
  readonly soft: string;
  readonly gold: string;
  readonly bad: string;
  /** More than before. */
  readonly good: string;
  readonly track: string;
  readonly shadow: string;
  readonly dark: number;
}

const NEXT: Stuff = {
  face: '#ffd166',
  low: '#ff9f43',
  alpha: 1,
  ink: '#4a2300',
  edge: 0.7,
  puff: 0.3,
  glow: '#ff8a2a',
};
const AWAY: Stuff = {
  face: '#ff8d9a',
  low: '#f0607c',
  alpha: 1,
  ink: '#3d0412',
  edge: 0.4,
  puff: 0.25,
  glow: '#d63a5e',
};

export const SKINS: Readonly<Record<ValueOf<'palette'>, Skin>> = {
  milk: {
    stuffs: {
      plate: { face: '#ffffff', low: '#f0edfb', alpha: 1, ink: '#2f2654', edge: 1, puff: 0 },
      tile: { face: '#ffffff', low: '#e6e0fa', alpha: 1, ink: '#4a3fa8', edge: 1, puff: 0.16 },
      next: NEXT,
      away: AWAY,
      off: { face: '#e4e0f1', low: '#dcd7ec', alpha: 0.95, ink: '#5a5180', edge: 0, puff: 0 },
    },
    soft: '#6a6190',
    gold: '#9a5600',
    bad: '#c22b4d',
    good: '#0f7a46',
    track: '#ddd7f0',
    shadow: '#2a1748',
    dark: 0.34,
  },
  night: {
    stuffs: {
      plate: { face: '#3a3068', low: '#251d49', alpha: 0.9, ink: '#ffffff', edge: 0.34, puff: 0 },
      tile: { face: '#64589f', low: '#443a7c', alpha: 0.92, ink: '#ffffff', edge: 0.4, puff: 0.12 },
      next: NEXT,
      away: AWAY,
      off: { face: '#453c70', low: '#3c3464', alpha: 0.9, ink: '#dcd7f5', edge: 0.1, puff: 0 },
    },
    soft: '#cfc8ee',
    gold: '#ffd98a',
    bad: '#ffabb8',
    good: '#86efb6',
    track: '#5a5088',
    shadow: '#120a28',
    dark: 0.4,
  },
  candy: {
    stuffs: {
      plate: { face: '#5546c8', low: '#4335ad', alpha: 1, ink: '#ffffff', edge: 0.4, puff: 0.06 },
      tile: { face: '#6e5dee', low: '#5643dc', alpha: 1, ink: '#ffffff', edge: 0.6, puff: 0.3 },
      next: NEXT,
      away: AWAY,
      off: { face: '#5d52ab', low: '#554aa0', alpha: 1, ink: '#e0dbff', edge: 0.1, puff: 0 },
    },
    soft: '#e6e1ff',
    gold: '#ffe08f',
    bad: '#ffd0d7',
    good: '#b6ffd3',
    track: '#3d2fa0',
    shadow: '#1c0f4a',
    dark: 0.38,
  },
};

/** What covers the land while a screen is open, and the words on it. */
export const VEIL = { colour: '#1d1240', alpha: 0.7, ink: '#ffffff', soft: '#e6e0fb' } as const;
/** A wave on the string: still to come, by its hour; done; and the ring around the one that counts now. */
export const BEADS = {
  day: '#7ccbf2',
  dusk: '#f59a7c',
  night: '#7f78ea',
  done: ['#ffd45e', '#f9a52c'],
  now: ['#ffffff', '#fff3d6'],
  ring: ['#ffb340', '#ff9f43'],
} as const;
/** How much a tower is good for: as it is, and what more there would be. Then the sign on a button that is ready. */
export const BARS = { now: ['#a49bf5', '#8279e6'], more: ['#4fd796', '#25b36f'] } as const;
export const READY = { face: '#27b06f', low: '#168a53', ink: '#ffffff' } as const;
export const HEART = '#ff5d78';
/** What is left of a boss. */
export const LEFT = ['#ff7f8d', '#e5395f'] as const;
export const COIN = [
  ['#ffd45e', '#f59a23'],
  ['#ffb52e', '#ffe08a'],
] as const;
