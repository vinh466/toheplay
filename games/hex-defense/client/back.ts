// The way back of the device: a phone's gesture or button. One step out at a time, and from anywhere at most three until
// the player is out of the game (ADR-0018, decision 7): so who wants to leave never has to go through more than that. Pure,
// and walked through from every state by a test.
import type { Screen } from './menus.ts';

export interface Standing {
  readonly screen: Screen;
  /** Where the settings were opened from. */
  readonly settingsFrom: Screen;
  /** Something is open on the land: a chosen cell with all that belongs to it, or the coming wave told in full. */
  readonly isOpen: boolean;
}

/** `leave`: out of the game; `close`: what is open on the land; else the screen to go to. */
export function stepOut({ screen, settingsFrom, isOpen }: Standing): 'leave' | 'close' | Screen {
  switch (screen) {
    case 'title':
    case 'pause':
      return 'leave';
    case 'settings':
      return settingsFrom;
    case 'islands':
    case 'end':
      return 'title';
    case 'play':
      return isOpen ? 'close' : 'pause';
  }
}
