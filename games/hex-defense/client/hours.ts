// The hours of the day. The style is one, whatever the hour: lamps, deep colours, long shadows (owner, 2026-12-28). An
// hour is a set of colours and two lights; the shapes (models.ts) name a paint, never a colour. A new variant, such as
// snow, is one more value in each paint, and a line in HOURS and LIGHTS.
import { Color } from 'three';

const PAINTS = {
  grass0: ['#5fa06a', '#6a9276', '#2c5a5e'],
  grass1: ['#549463', '#5e866d', '#27505a'],
  grass2: ['#6bac6c', '#779f7a', '#336766'],
  grass3: ['#4c8a62', '#557b6b', '#244a57'],
  earth: ['#6b4a52', '#51344f', '#2a2740'],
  road: ['#d9b8a6', '#dba491', '#8a7aa2'],
  pebble: ['#b48c8c', '#ae7480', '#4a4266'],
  foam: ['#7cc3cf', '#8d6a94', '#23456b'],
  stone: ['#f0e6e6', '#f3dcd2', '#a3abcc'],
  stoneDark: ['#b9aec4', '#b592ae', '#646c94'],
  wood: ['#75485a', '#63394f', '#4a3a4f'],
  roof: ['#c23a5e', '#bb3059', '#a03a5e'],
  roofBlue: ['#3d5bd0', '#4d55cc', '#4356b8'],
  leaf0: ['#2f7f68', '#3c7268', '#1f5a5c'],
  leaf1: ['#3b9270', '#4d8270', '#2a6f68'],
  leaf2: ['#276e60', '#316062', '#1a4a52'],
  petal: ['#ffd9e2', '#ffc2b4', '#a9a3d6'],
  iron: ['#333a5e', '#362d55', '#2a2f4a'],
  gold: ['#ffc04a', '#ffc04a', '#ffc565'],
  ice: ['#5fd0f5', '#74d6fa', '#7fdcf5'],
  gate: ['#574a80', '#5a4378', '#4a3f6b'],
  portal: ['#a06cf0', '#a765f0', '#8a4df0'],
  walker: ['#7a4fd6', '#7446d6', '#6b45c4'],
  runner: ['#f5812e', '#ff8a2e', '#e0702a'],
  brute: ['#bf2553', '#c4224e', '#b0214f'],
  shell: ['#54789a', '#5c6f9c', '#4c6a86'],
  white: ['#ffffff', '#ffffff', '#ffffff'],
  black: ['#151a2c', '#151a2c', '#151a2c'],
} as const;

export type Paint = keyof typeof PAINTS;
export const HOURS = ['day', 'dusk', 'night'] as const;
export type Hour = (typeof HOURS)[number];

export interface Light {
  readonly paints: Record<Paint, Color>;
  readonly sky: Color;
  readonly sun: Color;
  readonly above: Color;
  readonly below: Color;
  sunPower: number;
  fillPower: number;
  /** How strongly the lamps show, 0 to 1. */
  lamps: number;
}

const paintsOf = (index: number) =>
  Object.fromEntries(Object.entries(PAINTS).map(([name, colours]) => [name, new Color(colours[index])])) as Record<
    Paint,
    Color
  >;
const light = (
  index: number,
  [sky, sun, above, below]: readonly [string, string, string, string],
  [sunPower, fillPower, lamps]: readonly [number, number, number],
): Light => ({
  paints: paintsOf(index),
  sky: new Color(sky),
  sun: new Color(sun),
  above: new Color(above),
  below: new Color(below),
  sunPower,
  fillPower,
  lamps,
});

/** The skies are dark enough for white words on them (4.5 to 1): the numbers above the map stand on the sky. */
export const LIGHTS: Readonly<Record<Hour, Light>> = {
  day: light(0, ['#1f6f8c', '#ffe6c4', '#cfe0ff', '#8a7090'], [2.7, 1.3, 0.35]),
  dusk: light(1, ['#5c4272', '#ffbd94', '#d0b4ec', '#7c5478'], [2.3, 1.5, 0.7]),
  night: light(2, ['#0c1830', '#bccbff', '#8e9fdc', '#5a4f80'], [2.1, 1.6, 1]),
};

/** A light of its own to blend into. */
export const freshLight = (): Light => light(0, ['#000', '#000', '#000', '#000'], [0, 0, 0]);

/** Puts `out` between two hours. */
export function blend(out: Light, from: Light, to: Light, part: number): void {
  for (const name of Object.keys(PAINTS) as Paint[])
    out.paints[name].lerpColors(from.paints[name], to.paints[name], part);
  for (const name of ['sky', 'sun', 'above', 'below'] as const) out[name].lerpColors(from[name], to[name], part);
  for (const name of ['sunPower', 'fillPower', 'lamps'] as const)
    out[name] = from[name] + (to[name] - from[name]) * part;
}

/** A game begins by day and ends by night, so the last waves come in the dark. The dark theme is night all along. */
export function hourOf(theme: 'light' | 'dark', wave: number): Hour {
  if (theme === 'dark' || wave >= 8) return 'night';
  return wave >= 5 ? 'dusk' : 'day';
}
