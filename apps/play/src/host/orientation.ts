// When a game is held the wrong way (ADR-0013; v1 PRD §5.4): the hub never locks the screen; on a phone held the other
// way it covers the game with a line to turn it, and pauses it. A phone is a coarse pointer with a short side under
// 500 px `[A]`, so a tablet or a computer is never asked to turn.
import type { Orientation } from '@toheplay/contract';

/** The media query that holds while the game must be turned, or `undefined` for `any`. */
export function wrongWayQuery(orientation: Orientation): string | undefined {
  switch (orientation) {
    case 'portrait':
      return '(orientation: landscape) and (pointer: coarse) and (max-height: 500px)';
    case 'landscape':
      return '(orientation: portrait) and (pointer: coarse) and (max-width: 500px)';
    case 'any':
      return undefined;
  }
}

/** The line over the game while it is held the wrong way (look §5, the master's `[A]`, v1's words for portrait). */
export function turnLine(orientation: Exclude<Orientation, 'any'>): string {
  return orientation === 'portrait' ? 'Turn your phone upright to play.' : 'Turn your phone sideways to play.';
}
