// "Back" while a game holds the whole screen (ADR-0018, decision 5): the phone's button or gesture, and the browser's
// arrow. The hub hears it only when going back stays on its page, so it keeps one spare entry in the history, the same
// address once more. Going back uses the spare up; it is put back at once, so the next "back" is heard too, and the
// hub decides, never the history.
//
// A browser may pass over an entry that was made without a touch since the last one. Then "back" leaves without asking:
// the game is saved, and nothing is lost. The same when the player left and then went forward into the game again: the
// spare entry is there, but behind it is the shelf.

/** The parts of `window` this uses. */
export interface BackWindow {
  readonly history: Pick<History, 'state' | 'pushState' | 'back'>;
  readonly location: Pick<Location, 'pathname'>;
  addEventListener(type: 'popstate', listener: () => void): void;
  removeEventListener(type: 'popstate', listener: () => void): void;
}

/** Marks the spare entry in `history.state`, next to what the router keeps there. */
const SPARE = 'toheSpare';

export class BackKeeper {
  private readonly win: BackWindow;
  private readonly onBack: () => void;
  private readonly path: string;
  private leaving: (() => void) | undefined;

  /** Listens from now on. `onBack` is called on each "back" that the spare entry took. */
  constructor(win: BackWindow, onBack: () => void) {
    this.win = win;
    this.onBack = onBack;
    this.path = win.location.pathname;
    win.addEventListener('popstate', this.onPop);
  }

  /** Puts the spare entry there, unless it is there already. */
  keep(): void {
    if (!this.onSpare()) this.win.history.pushState({ ...this.win.history.state, [SPARE]: true }, '');
  }

  /**
   * Steps off the spare entry, then calls `then` on the game's own entry, which it can replace with the shelf. So the
   * way back from the shelf never leads into the game again.
   */
  leave(then: () => void): void {
    if (!this.onSpare()) {
      then();
      return;
    }
    this.leaving = then;
    this.win.history.back();
  }

  stop(): void {
    this.win.removeEventListener('popstate', this.onPop);
    this.leaving = undefined;
  }

  private onSpare(): boolean {
    return this.win.history.state?.[SPARE] === true;
  }

  private readonly onPop = (): void => {
    // Another page of the hub: the router shows it.
    if (this.win.location.pathname !== this.path) return;
    // Forward, onto the spare entry.
    if (this.onSpare()) return;
    const then = this.leaving;
    this.leaving = undefined;
    if (then) {
      then();
      return;
    }
    this.keep();
    this.onBack();
  };
}
