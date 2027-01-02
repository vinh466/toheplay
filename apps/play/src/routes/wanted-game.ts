// The game a link led to (ADR-0022), kept while its player signs in: in the history's state up to the sign-in, and in the
// tab's `sessionStorage` while the browser is at the provider. Only a game of this build is ever taken, so nothing else
// can steer where a sign-in ends.
import { findGame } from '../config.ts';

const KEY = 'tohe.signin.game';

export interface WantedState {
  readonly game?: string;
}

const known = (id: unknown): string | undefined => (typeof id === 'string' ? findGame(id)?.id : undefined);

/** The game at a path of the hub, `/<id>`. */
export const gameAt = (pathname: string): string | undefined => known(pathname.slice(1));

export const wantedIn = (state: unknown): string | undefined => known((state as WantedState | null)?.game);

/** Before the browser leaves for the provider. */
export function keepWanted(game: string | undefined): void {
  if (game === undefined) sessionStorage.removeItem(KEY);
  else sessionStorage.setItem(KEY, game);
}

/** On the way back, once. */
export function takeWanted(): string | undefined {
  const game = known(sessionStorage.getItem(KEY));
  sessionStorage.removeItem(KEY);
  return game;
}
