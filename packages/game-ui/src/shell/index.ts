// Everything about a small game that is not the game: it talks with the hub, holds the whole screen (ADR-0018), keeps
// clear of the notch, follows the theme and the sound switch, stands still while it should, saves, pauses, shows how it
// is played, ends a round and lets the player leave. A game gives its manifest, a few words and `play`; it needs
// '@toheplay/game-ui/soft.css' with it. A game that wants more of its own, as Hex Defense does, goes without.
import { connect, GameSdkError, type Locale, type Session } from '@toheplay/game-sdk';
import { createHaptics, type Haptics } from '../haptics.ts';
import { prefersReducedMotion } from '../motion.ts';
import { createSound, type Sound } from '../sound.ts';
import { applyTheme } from '../theme.ts';
import { button, el } from './dom.ts';
import { createMenu } from './menu.ts';
import { SHELL_WORDS } from './words.ts';

export { button, el } from './dom.ts';

/** What `session.save` takes: numbers, strings, booleans, `null`, and lists and objects of them. */
export type SaveData = Parameters<Session['save']>[0];

/** The card at the end of a round. The board stays in sight above it. */
export interface Finish {
  readonly title: string;
  readonly text?: string;
  /** What its button says, such as "Bàn tiếp theo". */
  readonly next: string;
  onNext(): void;
}

export interface Shell {
  readonly session: Session;
  readonly locale: Locale;
  /** The game draws in here. It takes the room between the top line and the bottom line. */
  readonly stage: HTMLElement;
  readonly sound: Sound;
  readonly haptics: Haptics;
  /** A few words at the top: where the player is, such as "Bàn 3". */
  setPlace(text: string): void;
  /** One line under the stage, which a screen reader reads too. */
  say(text: string): void;
  /** Keeps `data` for the next time. Call it after every move. It never throws: a failure is said to the player. */
  save(data: SaveData): void;
  finish(card: Finish): void;
  /** Another board comes: the old one goes softly, `draw` puts the new one there, and it comes softly. */
  turn(draw: () => void): void;
}

/** What the shell asks of a game under way. */
export interface Playing {
  /** "Start over" was chosen in the menu. */
  again(): void;
  /** The game stands still: stop clocks and loops. Touches do not reach the stage until `resume`. */
  pause?(): void;
  resume?(): void;
}

export interface ShellOptions {
  /** The game's own game.json, with `"screen": "whole"`. */
  readonly manifest: Record<string, unknown> & { readonly title: Readonly<Record<Locale, string>> };
  /** How it is played: one to three short lines, in each language. */
  readonly how: Readonly<Record<Locale, readonly string[]>>;
  play(shell: Shell): Playing;
}

const SIDES = ['top', 'right', 'bottom', 'left'] as const;
const TURN = { duration: 160, easing: 'ease-in-out', fill: 'both' } as const;

export function startGame(options: ShellOptions): void {
  connect({ manifest: options.manifest }).then(
    (session) => open(session, options),
    (error: unknown) => {
      // No session, so no locale: the players' language.
      const words = SHELL_WORDS.vi;
      const code = error instanceof GameSdkError ? error.code : undefined;
      const text = code === 'no-hub' ? words.noHub : code === 'handshake-timeout' ? words.timeout : words.broken;
      const line = el('p', 'tohe-failed', text);
      line.setAttribute('role', 'alert');
      document.body.replaceChildren(line);
    },
  );
}

function open(session: Session, { manifest, how, play }: ShellOptions): void {
  const words = SHELL_WORDS[session.locale];
  const title = manifest.title[session.locale];
  const root = document.documentElement;
  root.lang = session.locale;
  document.title = title;

  const sound = createSound({ muted: session.muted });
  const haptics = createHaptics({ enabled: !session.muted });
  const follow = () => {
    applyTheme(session.theme);
    sound.setMuted(session.muted);
    haptics.setEnabled(!session.muted);
    for (const side of SIDES) root.style.setProperty(`--${side}`, `${session.insets[side]}px`);
  };
  follow();
  session.onSettings(follow);

  const place = el('h1', 'tohe-place', title);
  const line = el('p', 'tohe-line');
  line.setAttribute('role', 'status');
  const stage = el('main', 'tohe-stage');
  const pauseButton = button('', () => menu.show());
  pauseButton.id = 'pause';
  pauseButton.className = 'tohe-pause';
  pauseButton.setAttribute('aria-label', words.menu);
  document.body.replaceChildren(el('header', 'tohe-top', pauseButton, place), stage, line);

  let hubPaused = false;
  let playing: Playing | undefined;
  let still = false;
  /** Still while the hub says so or the menu is open. */
  const settle = () => {
    const next = hubPaused || menu.open;
    if (next === still) return;
    still = next;
    stage.inert = still;
    sound.setPaused(still);
    if (still) playing?.pause?.();
    else playing?.resume?.();
  };
  // Registered before anything waits, so no pause is missed.
  session.onPause(() => {
    hubPaused = true;
    settle();
  });
  session.onResume(() => {
    hubPaused = false;
    settle();
  });

  let card: HTMLElement | undefined;
  const clearCard = () => {
    card?.remove();
    card = undefined;
  };
  const menu = createMenu(document.body, session, {
    title,
    how: how[session.locale],
    onOpen: settle,
    onClose: settle,
    onAgain: () => {
      clearCard();
      playing?.again();
    },
  });
  // The first "back" pauses; with the menu open it leaves, as in every game of ours that holds the screen.
  session.onBack(() => {
    if (menu.open) return false;
    menu.show();
    return true;
  });

  const say = (text: string) => {
    line.textContent = text;
  };
  const turn = async (draw: () => void) => {
    if (prefersReducedMotion()) return draw();
    await stage.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(0.97)' }], TURN).finished;
    draw();
    const coming = stage.animate([{ opacity: 0, transform: 'scale(1.03)' }, { opacity: 1 }], TURN);
    await coming.finished;
    for (const done of stage.getAnimations()) done.cancel();
  };

  playing = play({
    session,
    locale: session.locale,
    stage,
    sound,
    haptics,
    setPlace: (text) => {
      place.textContent = text;
    },
    say,
    save: (data) => {
      session.save(data).catch(() => say(words.notSaved));
    },
    finish: ({ title: heading, text, next, onNext }) => {
      clearCard();
      const go = button(
        next,
        () => {
          clearCard();
          onNext();
        },
        'main',
      );
      go.id = 'next';
      card = el('section', 'tohe-finish', el('h2', '', heading), ...(text ? [el('p', '', text)] : []), go);
      document.body.append(card);
      go.focus({ preventScroll: true });
    },
    turn: (draw) => void turn(draw),
  });
}
