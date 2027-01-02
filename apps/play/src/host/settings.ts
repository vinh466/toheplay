// The settings a game follows during play (ADR-0013): the theme, from the device, and whether sound is off, from the
// top bar's button or the game's own (ADR-0018); for a game that holds the whole screen also what the notch takes of it.
// The hub sends them in `init`, and in `settings` whenever one changes after `ready`.
import type { Insets, Locale, Theme } from '@toheplay/contract';
import type { InsetsSource } from './insets.ts';

export interface GameSettings {
  readonly theme: Theme;
  readonly muted: boolean;
  /** Only for a game with `screen: "whole"` (ADR-0018). */
  readonly insets?: Insets;
}

export interface SettingsSource {
  current(): GameSettings;
  /** Calls `listener` on every change; returns a function that stops it. */
  onChange(listener: () => void): () => void;
  /** Keeps the sound setting, for every game. */
  setMuted(muted: boolean): void;
  /** The language games are opened in (ADR-0023); a running game does not follow it, it is opened again. */
  locale(): Locale;
  /** Keeps the language, for every game. */
  setLocale(locale: Locale): void;
}

export const sameSettings = (a: GameSettings, b: GameSettings): boolean =>
  a.theme === b.theme &&
  a.muted === b.muted &&
  a.insets?.top === b.insets?.top &&
  a.insets?.right === b.insets?.right &&
  a.insets?.bottom === b.insets?.bottom &&
  a.insets?.left === b.insets?.left;

/** Settings that never change: the default for tests and for code with no page. */
export const fixedSettings = (settings: GameSettings = { theme: 'light', muted: false }): SettingsSource => ({
  current: () => settings,
  onChange: () => () => {},
  setMuted: () => {},
  locale: () => 'en',
  setLocale: () => {},
});

/** The settings of a game that holds the whole screen: the page's, and the insets. */
export const withInsets = (source: SettingsSource, insets: InsetsSource): SettingsSource => ({
  current: () => ({ ...source.current(), insets: insets.current() }),
  onChange(listener) {
    const stops = [source.onChange(listener), insets.onChange(listener)];
    return () => {
      for (const stop of stops) stop();
    };
  },
  setMuted: (muted) => source.setMuted(muted),
  locale: () => source.locale(),
  setLocale: (locale) => source.setLocale(locale),
});

/** The `localStorage` key of the sound setting, per device. */
export const MUTED_KEY = 'toheplay.muted';
/** The `localStorage` key of the language, per device. Without it: English. */
export const LOCALE_KEY = 'toheplay.locale';

/**
 * The page's settings: the theme follows `prefers-color-scheme` (the look §3), and `muted` is kept in `localStorage`.
 * One per page; the top bar's button and a game's `sound` call `setMuted`.
 */
export function pageSettings(win: Window = window): SettingsSource {
  const media = win.matchMedia('(prefers-color-scheme: dark)');
  const listeners = new Set<() => void>();
  const readMuted = (): boolean => {
    try {
      return win.localStorage.getItem(MUTED_KEY) === '1';
    } catch {
      return false;
    }
  };
  // Read at each opening of a game, so another tab's choice holds without being told. The page's own is kept beside it
  // for a browser that refuses storage.
  let chosen: Locale = 'en';
  let settings: GameSettings = { theme: media.matches ? 'dark' : 'light', muted: readMuted() };
  const update = (next: GameSettings) => {
    if (sameSettings(next, settings)) return;
    settings = next;
    for (const listener of [...listeners]) listener();
  };
  media.addEventListener('change', () => update({ ...settings, theme: media.matches ? 'dark' : 'light' }));
  // Another tab changed the sound setting.
  win.addEventListener('storage', (event) => {
    if (event.key === MUTED_KEY) update({ ...settings, muted: readMuted() });
  });
  return {
    current: () => settings,
    onChange(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setMuted(muted) {
      try {
        if (muted) win.localStorage.setItem(MUTED_KEY, '1');
        else win.localStorage.removeItem(MUTED_KEY);
      } catch {
        // Storage refused: the setting holds for this page only.
      }
      update({ ...settings, muted });
    },
    locale() {
      try {
        return win.localStorage.getItem(LOCALE_KEY) === 'vi' ? 'vi' : 'en';
      } catch {
        return chosen;
      }
    },
    setLocale(locale) {
      chosen = locale;
      try {
        win.localStorage.setItem(LOCALE_KEY, locale);
      } catch {
        // Storage refused: the language holds for this page only.
      }
    },
  };
}
