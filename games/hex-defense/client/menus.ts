// What can lie over the land: the pause and the settings. It says what is on them and what their buttons do; while one is
// open, time stands.
import type { Session } from '@toheplay/game-sdk';
import { SURE_MS } from './hud/double.ts';
import type { Hud } from './hud/hud.ts';
import { pause, type Thing } from './hud/what.ts';
import { SETTING_IDS } from './settings/list.ts';
import type { Scope, Settings } from './settings/store.ts';
import type { Copy } from './ui/copy.ts';

/** What the player has open: the land, or something over it. */
export type Screen = 'play' | 'pause' | 'settings';

export interface Menus {
  readonly screen: Screen;
  /** The player let time stand and looks at the land; one may build. */
  readonly isStill: boolean;
  turnTo(screen: Screen): void;
  /** A game begins: nothing lies over the land, and time goes on. */
  begin(): void;
  /** One step towards the land; false when nothing lies over it. */
  back(): boolean;
  /** What is on the open screen; nothing while the land is open. */
  things(): Thing[] | undefined;
  /** What each button does, by its id. */
  readonly presses: Readonly<Record<string, () => void>>;
  /** Lets go of a question that was not answered. */
  forget(): void;
  /** Asks for what is not needed for the first picture. */
  load(): Promise<void>;
}

export interface MenusOf {
  readonly copy: Copy;
  readonly session: Pick<Session, 'muted' | 'setMuted'>;
  readonly settings: Settings;
  readonly hud: Pick<Hud, 'focus'>;
  /** Of the game under way. `isWorth`: a new one would lose something. */
  now(): {
    readonly wave: number;
    readonly waves: number;
    readonly isOver: boolean;
    readonly isWorth: boolean;
    /** Pictures a second in the last wave. */
    readonly pace: number | undefined;
  };
  restart(): void;
  /** Another screen is open. */
  turned(from: Screen): void;
  /** The player set something. */
  adjusted(): void;
  changed(): void;
  say(text: string): void;
}

export function createMenus(needs: MenusOf): Menus {
  const { copy, session, settings, hud, now, restart, turned, adjusted, changed, say } = needs;
  let screen: Screen = 'play';
  let isStill = false;
  /** When the player asked for a new game and was asked back. */
  let askedAt: number | undefined;
  /** The settings did not come. */
  let trouble: string | undefined;
  let scope: Scope = 'all';
  let screens: typeof import('./hud/screens.ts') | undefined;

  async function load(): Promise<void> {
    if (screens) return;
    try {
      screens = await import('./hud/screens.ts');
    } catch (error) {
      console.warn('Thủ Thành has no settings yet:', error);
    }
    if (screen !== 'settings') return;
    if (screens) turnTo('settings');
    else {
      turnTo('pause');
      trouble = copy.settings.missing;
      say(trouble);
      changed();
    }
  }

  function turnTo(next: Screen): void {
    const from = screen;
    screen = next;
    [askedAt, trouble] = [undefined, undefined];
    if (next === 'settings') void load();
    turned(from);
    // The keys go on where the eye does.
    if (next === 'pause') hud.focus(from === 'settings' ? 'settings' : 'on');
    else if (next === 'settings') hud.focus('back');
    else if (from !== 'play') hud.focus(isStill ? 'on' : 'pause');
  }

  function things(): Thing[] | undefined {
    if (screen === 'play') return undefined;
    const { wave, waves, pace } = now();
    if (screens && screen === 'settings') return screens.settings(settings, scope, copy, pace);
    return pause({ wave, waves, isMuted: session.muted, isSure: askedAt !== undefined, trouble }, copy);
  }

  const presses: Menus['presses'] = {
    pause: () => turnTo('pause'),
    on: () => {
      isStill = false;
      turnTo('play');
    },
    aside: () => {
      // After the end there is nothing to build and nothing to go on with.
      isStill = !now().isOver;
      turnTo('play');
    },
    again: () => {
      // What was built and won so far is worth a second touch, and a double tap is not one.
      const { isWorth } = now();
      if (isWorth && askedAt === undefined) {
        askedAt = performance.now();
        say(copy.pause.sure);
        changed();
      } else if (!isWorth || performance.now() - (askedAt ?? 0) > SURE_MS) restart();
    },
    settings: () => turnTo('settings'),
    back: () => turnTo('pause'),
    sound: () => {
      askedAt = undefined;
      session.setMuted(!session.muted);
    },
    scope: () => {
      scope = scope === 'all' ? 'map' : 'all';
      changed();
    },
    reset: () => {
      settings.reset();
      adjusted();
    },
    ...Object.fromEntries(
      SETTING_IDS.map((id) => [
        `set-${id}`,
        () => {
          if (screens) settings.choose(id, screens.nextOf(settings, id), scope);
          adjusted();
          say(things()?.find((thing) => thing.id === `set-${id}`)?.says ?? '');
        },
      ]),
    ),
  };

  return {
    get screen() {
      return screen;
    },
    get isStill() {
      return isStill;
    },
    turnTo,
    begin() {
      isStill = false;
      turnTo('play');
    },
    back() {
      if (screen === 'play') return false;
      turnTo(screen === 'settings' ? 'pause' : 'play');
      return true;
    },
    things,
    presses,
    forget() {
      askedAt = undefined;
    },
    load,
  };
}
