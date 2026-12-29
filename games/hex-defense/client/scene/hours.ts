// The hours of the day. The style is one, whatever the hour: lamps, deep colours, long shadows (owner, 2026-12-28). An
// hour is two lights, a sky and the strength of the lamps; what it makes of each colour is in paints.ts.
import { Color } from 'three';
import type { Hour, Look } from '../../rules/level.ts';

export interface Light {
  /** The sky, and the sea far out. */
  readonly sky: Color;
  readonly shallow: Color;
  readonly foam: Color;
  readonly sun: Color;
  readonly above: Color;
  readonly below: Color;
  sunPower: number;
  fillPower: number;
  /** How strongly the lamps show, 0 to 1. */
  lamps: number;
}

const light = (
  [sky, shallow, foam]: readonly [string, string, string],
  [sun, above, below]: readonly [string, string, string],
  [sunPower, fillPower, lamps]: readonly [number, number, number],
): Light => ({
  sky: new Color(sky),
  shallow: new Color(shallow),
  foam: new Color(foam),
  sun: new Color(sun),
  above: new Color(above),
  below: new Color(below),
  sunPower,
  fillPower,
  lamps,
});

/** The skies are dark enough for white words on them (4.5 to 1): the numbers above the map stand on the sky. */
export const LIGHTS: Readonly<Record<Hour, Light>> = {
  day: light(['#1f6f8c', '#6fd0cf', '#eafaf4'], ['#ffe6c4', '#cfe0ff', '#8a7090'], [2.7, 1.3, 0.35]),
  dusk: light(['#35608f', '#8fa9b8', '#ffe2c2'], ['#ffbd94', '#d0b4ec', '#7c5478'], [2.3, 1.5, 0.7]),
  night: light(['#12234a', '#2c5480', '#7fa6cc'], ['#bccbff', '#8e9fdc', '#5a4f80'], [2.1, 1.6, 1]),
};

/** A light of its own to blend into. */
export const freshLight = (): Light => light(['#000', '#000', '#000'], ['#000', '#000', '#000'], [0, 0, 0]);

/** Puts `out` between two hours. */
export function blend(out: Light, from: Light, to: Light, part: number): void {
  for (const name of ['sky', 'shallow', 'foam', 'sun', 'above', 'below'] as const)
    out[name].lerpColors(from[name], to[name], part);
  for (const name of ['sunPower', 'fillPower', 'lamps'] as const)
    out[name] = from[name] + (to[name] - from[name]) * part;
}

/** The hour of a wave: the level says it, whatever the hub's theme. */
export const hourOf = ({ hours }: Look, wave: number): Hour =>
  hours.findLast(({ from }) => from <= wave)?.hour ?? 'day';
