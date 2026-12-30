// How a tower moves: it is thrown back by its shot, and grows when it is built or raised. Both go by the clock on the
// wall, are short, and are only of the picture: a tower shoots from its first step, however small it still looks.
import { type Hex, hexKey } from '../../rules/hex.ts';

/** How long a tower takes to come back from its shot, and to grow. */
export const KICK_MS = 240;
export const GROW_MS = 380;

/** How high one begins, of its full height, when it is new and when it was there before. */
const BEGINS = { build: 0.1, upgrade: 0.78 } as const;

export interface Stance {
  /** How far it is thrown back: 1 at the shot, 0 at rest. */
  readonly kick: number;
  /** How high it is, of its full height. */
  readonly tall: number;
}
const AT_REST: Stance = { kick: 0, tall: 1 };

export interface Stir {
  fired(tower: Hex, now: number): void;
  grows(tower: Hex, by: keyof typeof BEGINS, now: number): void;
  stanceOf(tower: Hex, now: number): Stance;
  /** It is not as high yet as it will be. */
  isLow(tower: Hex, now: number): boolean;
  /** Lets go of what is over. */
  rest(now: number): void;
  readonly isGrowing: boolean;
  readonly busy: boolean;
  clear(): void;
}

export function createStir(): Stir {
  const kicks = new Map<string, number>();
  const growths = new Map<string, { from: number; at: number }>();
  /** A tap may be a little ahead of the picture that shows it. */
  const partOf = (at: number, now: number, lasts: number) => Math.min(1, Math.max(0, (now - at) / lasts));
  return {
    fired(tower, now) {
      kicks.set(hexKey(tower), now);
    },
    grows(tower, by, now) {
      growths.set(hexKey(tower), { from: BEGINS[by], at: now });
    },
    stanceOf(tower, now) {
      if (kicks.size === 0 && growths.size === 0) return AT_REST;
      const [fired, growth] = [kicks.get(hexKey(tower)), growths.get(hexKey(tower))];
      const kick = fired === undefined ? 0 : (1 - partOf(fired, now, KICK_MS)) ** 2;
      if (!growth) return { kick, tall: 1 };
      const left = partOf(growth.at, now, GROW_MS) - 1;
      // A little too high, and back.
      return { kick, tall: growth.from + (1 - growth.from) * (1 + 2.2 * left ** 3 + 1.2 * left ** 2) };
    },
    isLow(tower, now) {
      const growth = growths.get(hexKey(tower));
      return growth !== undefined && now - growth.at < GROW_MS;
    },
    rest(now) {
      for (const [key, at] of kicks) if (now - at >= KICK_MS) kicks.delete(key);
      for (const [key, { at }] of growths) if (now - at >= GROW_MS) growths.delete(key);
    },
    get isGrowing() {
      return growths.size > 0;
    },
    get busy() {
      return kicks.size > 0 || growths.size > 0;
    },
    clear() {
      kicks.clear();
      growths.clear();
    },
  };
}
