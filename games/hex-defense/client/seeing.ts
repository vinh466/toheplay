// What of the land is on the glass: where a cell stands on it, which one is in its middle, whether the keep is in danger
// out of sight. It moves the view only when asked to.
import type { State } from '../rules/game.ts';
import type { Hex } from '../rules/hex.ts';
import type { Level } from '../rules/level.ts';
import { isPressed } from './hud/what.ts';
import type { Box } from './hud/where.ts';
import { type Block, surfaceAt, toWorld } from './scene/place.ts';
import type { LevelScene } from './scene/scene.ts';

/** A finger may be on its way to press again what leads to the whole land, so it goes only this long after one is there. */
const SETTLES_MS = 1000;

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Seeing {
  /** In the picture's points. It may lie outside. */
  placeOf(hex: Hex): Point;
  /** The keep, in the same points. `isAdrift`: the land is being moved, and what keeps off the keep waits for its rest. */
  keepAt(isAdrift: boolean): Block;
  isSeen(hex: Hex): boolean;
  /** The free cell nearest to the middle of what is not covered. */
  middle(): Hex | undefined;
  /** Brings a cell well into sight. */
  reveal(hex: Hex): void;
  /** What the buttons of the view need to know. Asking also notes since when the whole land is shown. */
  view(): {
    readonly isWhole: boolean;
    readonly isNearest: boolean;
    readonly hasHome: boolean;
    readonly isSettled: boolean;
  };
  /** The whole land is on the glass, or the player brought it there; coming down from the title is not that. */
  readonly hasSeenAll: boolean;
  /** `isSettled` would be another now than when it was last asked for. */
  readonly isUnsettled: boolean;
  /** The keep, if enemies are near it and it is out of sight, or under `cover`. */
  danger(state: State, lowest: number, cover: Box | undefined): Point | undefined;
}

export interface SeeingOf {
  readonly level: Level;
  /** Another one when the models have come. */
  scene(): LevelScene;
  /** The keep is in danger and not seen: told once for each wave. */
  warn(): void;
}

const isWithin = ({ x, y }: Point, box: Box): boolean =>
  x > box.x && x < box.x + box.w && y > box.y && y < box.y + box.h;

export function createSeeing({ level, scene, warn }: SeeingOf): Seeing {
  const { map } = level;
  /** The view has shown the whole land since then. */
  let wholeSince = Number.NEGATIVE_INFINITY;
  const isSettled = () => {
    const isOnIt = ['farther', 'whole'].includes(document.activeElement?.id ?? '');
    const isByKeys = isOnIt && document.activeElement?.matches(':focus-visible');
    return !isByKeys && performance.now() - wholeSince > SETTLES_MS;
  };
  let wasSettled = true;
  let wentWhole = false;
  /** The wave whose danger has been told. */
  let warned = 0;
  let keep: Block | undefined;

  const placeOf = ({ q, r }: Hex): Point => {
    const { x, z } = toWorld(q, r);
    return scene().onScreen(x, z, surfaceAt(map, { q, r }));
  };
  return {
    placeOf,
    keepAt(isAdrift) {
      if (!keep || !isAdrift) keep = scene().blockAt(map.keep, []);
      return keep;
    },
    isSeen(hex) {
      const { x, y } = placeOf(hex);
      const { width, height } = scene().view;
      return x >= 0 && x <= width && y >= 0 && y <= height;
    },
    middle() {
      const { width, height, room } = scene().view;
      const off = (hex: Hex) => {
        const { x, y } = placeOf(hex);
        return Math.hypot(x - (width + room.left - room.right) / 2, y - (height + room.top - room.bottom) / 2);
      };
      const free = map.cells.filter(({ ground }) => ground === 'grass').map((hex) => ({ hex, off: off(hex) }));
      return free.toSorted((a, b) => a.off - b.off)[0]?.hex;
    },
    reveal({ q, r }) {
      const { x, z } = toWorld(q, r);
      scene().view.reveal(x, z, surfaceAt(map, { q, r }));
    },
    view() {
      const { isWhole, isNearest, hasHome } = scene().view;
      if (!isWhole) wholeSince = Number.POSITIVE_INFINITY;
      else if (wholeSince === Number.POSITIVE_INFINITY) {
        wholeSince = performance.now();
        wentWhole = true;
      }
      wasSettled = isSettled();
      return { isWhole, isNearest, hasHome, isSettled: wasSettled };
    },
    get hasSeenAll() {
      return wentWhole || scene().view.isWhole;
    },
    get isUnsettled() {
      return wasSettled !== isSettled();
    },
    danger(state, lowest, cover) {
      if (state.wave < warned) warned = 0;
      if (!isPressed(state, level)) return undefined;
      const at = placeOf(map.keep);
      const { width } = scene().view;
      const isUnder = cover !== undefined && isWithin(at, cover);
      if (!isUnder && at.x >= 0 && at.x <= width && at.y >= 0 && at.y <= lowest) return undefined;
      if (warned !== state.wave) warn();
      warned = state.wave;
      return at;
    },
  };
}
