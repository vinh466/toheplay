// Small pieces that fly off where something is struck, lands, falls or is built, and come down again. Where each is
// follows from when it was thrown, so nothing is moved from picture to picture, and one can be thrown for later.
import { BoxGeometry, type Color, Color as Colour, type Material, type Scene } from 'three';
import { createCrowd } from './crowd.ts';
import { chance } from './shapes.ts';

/** The most in one picture; past it the first to fly are gone. */
export const MOST_SPARKS = 180;
/** How long one flies. */
export const SPARK_MS = 460;
/** On a weak device this part of them flies. */
const FEW = 1 / 3;
/** How fast they are drawn down, in units a second, each second. */
const FALLS = 9;

export interface Throw {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly colour: Color;
  readonly count: number;
  /** How far from the middle they begin. */
  readonly rim?: number;
  /** How far they get from there, about. */
  readonly wide: number;
  readonly size?: number;
  /** When they fly off; it may lie ahead. */
  readonly at: number;
}

interface Spark {
  readonly from: Throw;
  /** Which way, how fast across and up, and how large, each by chance. */
  readonly turn: number;
  readonly across: number;
  readonly up: number;
  readonly size: number;
}

export interface Sparks {
  throw(what: Throw): void;
  draw(now: number, sees: (x: number, z: number) => boolean): void;
  /** For weak devices. */
  setFew(isFew: boolean): void;
  readonly busy: boolean;
  clear(): void;
  dispose(): void;
}

export function createSparks(scene: Scene, material: Material): Sparks {
  const crowd = createCrowd(scene, new BoxGeometry(1, 1, 1), material, MOST_SPARKS);
  const tint = new Colour();
  let flying: Spark[] = [];
  let few = false;
  let thrown = 0;
  return {
    throw(from) {
      const count = Math.ceil(from.count * (few ? FEW : 1));
      const more = Array.from({ length: count }, (_, i): Spark => {
        thrown = (thrown + 1) % 9973;
        return {
          from,
          turn: ((i + chance(thrown, 1)) / count) * 2 * Math.PI,
          across: (from.wide / SPARK_MS) * 1000 * (0.5 + 0.5 * chance(thrown, 2)),
          up: 1.2 + 1.3 * chance(thrown, 3),
          size: (from.size ?? 0.09) * (0.6 + 0.6 * chance(thrown, 4)),
        };
      });
      flying = [...flying, ...more].slice(-MOST_SPARKS);
    },
    draw(now, sees) {
      crowd.clear();
      flying = flying.filter(({ from }) => now - from.at < SPARK_MS);
      for (const { from, turn, across, up, size } of flying) {
        const seconds = (now - from.at) / 1000;
        if (seconds < 0 || !sees(from.x, from.z)) continue;
        const share = (seconds * 1000) / SPARK_MS;
        const out = (from.rim ?? 0) + across * seconds;
        const [x, z] = [from.x + Math.sin(turn) * out, from.z + Math.cos(turn) * out];
        const y = from.y + Math.max(0, up * seconds - (FALLS / 2) * seconds * seconds);
        // Some are darker, or they would be one spot.
        tint.copy(from.colour).multiplyScalar(0.7 + 0.4 * chance(turn, size));
        crowd.add(x, y + 0.05, z, tint, size * (1 - share * share), undefined, turn + seconds * 9);
      }
      crowd.commit();
    },
    setFew(isFew) {
      few = isFew;
    },
    get busy() {
      return flying.length > 0;
    },
    clear() {
      flying = [];
    },
    dispose: crowd.dispose,
  };
}
