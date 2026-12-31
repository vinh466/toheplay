// The light by night, for all that shows it: land, sea and enemies read one picture of it, seen from above. What paints
// that picture (lighting.ts) is a file of its own, for most of a game is by day. Until it is here, and without it, the
// night is dark as it is, and the rules count on as they do.
import { type DataTexture, Vector4 } from 'three';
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
  /** Asks for what paints it, if that is not here and was not asked for. It never fails; it may be asked again. */
  load(): Promise<void>;
}

export function createLight(map: GameMap, bounds: Bounds): Light {
  const night = noNight();
  let painted: LightMap | undefined;
  let asked: Promise<void> | undefined;
  let isGone = false;
  /** A night was shown without it: then it comes slowly, as when a lamp is built. */
  let isLate = false;

  async function load(): Promise<void> {
    try {
      const { createLightMap } = await import('./lighting.ts');
      if (!isGone) painted = createLightMap(map, bounds, night, isLate);
    } catch (error) {
      console.warn('Thủ Thành shows no light by night:', error);
      asked = undefined;
    }
  }

  return {
    night,
    load: () => {
      asked ??= load();
      return asked;
    },
    show(towers, now) {
      isLate ||= !painted;
      painted?.show(towers, now);
    },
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

/** For a shader's text: declares it, and `litAt`, which tells how lit and how warm a place on the ground is. */
export const LIT_AT = `uniform sampler2D litMap;
uniform vec4 litArea;
uniform float dark;
uniform float litTurn;
vec2 litAt(vec2 spot) {
  vec4 seen = texture2D(litMap, (spot - litArea.xy) * litArea.zw);
  vec2 now = mix(seen.ga, seen.rb, litTurn);
  return vec2(smoothstep(0.15, 0.85, now.x), now.y);
}
`;
