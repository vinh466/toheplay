// What a night has beyond a day: where it is light, as one picture that land, sea and enemies read, and what makes a night
// of their shaders. All of that is a file of its own (lighting.ts), for most of a game is by day. Until it is here, and
// without it, a night is dark and blue, the same all over; the lamps glow, and the rules count on as they do.
import { type DataTexture, Vector4 } from 'three';
import { isShooterKind } from '../../content/units.ts';
import type { Level } from '../../rules/level.ts';
import type { GameMap } from '../../rules/map.ts';
import type { Bounds } from './camera.ts';
import type { LightMap } from './lighting.ts';

/** What a shader needs to read it. */
export interface Night {
  /** How dark it is where nothing lights: 0 by day and at dusk, 1 by night. */
  readonly dark: { value: number };
  /** Red: lit now; green: lit before the last change; blue and alpha: how warm, now and before. */
  readonly litMap: { value: DataTexture | null };
  /** Its upper left corner, and how much of it one unit of length is. */
  readonly litArea: { value: Vector4 };
  /** How far the last change has come, 0 to 1. */
  readonly litTurn: { value: number };
}
/** For a picture without a night. */
export const noNight = (): Night => ({
  ...{ dark: { value: 0 }, litMap: { value: null }, litArea: { value: new Vector4() }, litTurn: { value: 1 } },
});

export interface Light extends LightMap {
  readonly night: Night;
  /** Asks for that file, unless it is here. It never fails; it may be asked again. */
  load(): Promise<void>;
}

type File = typeof import('./lighting.ts');
/** It is asked for once in the life of a page. */
let file: File | undefined;

/** It is dark here at some time, or one can build a light, and see beforehand what it would light. */
export const needsLight = ({ look, towers }: Pick<Level, 'look' | 'towers'>): boolean =>
  look.hours.some(({ hour }) => hour === 'night') || !towers.every(isShooterKind);

/** Asks for it before such a land is opened: that has it from its first picture on then, and no shader is made twice. */
export async function seekLight(): Promise<void> {
  // The land asks again, and says so if it does not come.
  file ??= await import('./lighting.ts').catch(() => undefined);
}

/** `shows` is told what makes a night of the shaders: at once by `load` where the file is here already. */
export function createLight(map: GameMap, bounds: Bounds, shows: (file: File) => void): Light {
  const night = noNight();
  let painted: LightMap | undefined;
  let isGone = false;

  return {
    night,
    async load() {
      try {
        file ??= await import('./lighting.ts');
        if (isGone || painted) return;
        painted = file.createLightMap(map, bounds, night);
        shows(file);
      } catch (error) {
        console.warn('Hex Defense shows no light by night:', error);
      }
    },
    show: (towers, now) => painted?.show(towers, now),
    turn: (now) => painted?.turn(now),
    get turning() {
      return painted?.turning ?? false;
    },
    dispose() {
      isGone = true;
      painted?.dispose();
    },
  };
}
