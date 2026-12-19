// The settings a game follows during play (ADR-0013): the theme, from the device, and whether sound is off, from the
// top bar's button. The hub sends them in `init`, and in `settings` whenever one changes after `ready`.
import type { Theme } from '@toheplay/contract';

export interface GameSettings {
  readonly theme: Theme;
  readonly muted: boolean;
}

export interface SettingsSource {
  current(): GameSettings;
  /** Calls `listener` on every change; returns a function that stops it. */
  onChange(listener: () => void): () => void;
}

export const sameSettings = (a: GameSettings, b: GameSettings): boolean => a.theme === b.theme && a.muted === b.muted;

/** Settings that never change: the default for tests and for code with no page. */
export const fixedSettings = (settings: GameSettings = { theme: 'light', muted: false }): SettingsSource => ({
  current: () => settings,
  onChange: () => () => {},
});

/** The `localStorage` key of the sound setting, per device. */
export const MUTED_KEY = 'toheplay.muted';

/**
 * The page's settings: the theme follows `prefers-color-scheme` (the look §3), and `muted` is kept in `localStorage`.
 * One per page; `setMuted` is what the top bar's button calls.
 */
export function pageSettings(win: Window = window): SettingsSource & { setMuted(muted: boolean): void } {
  const media = win.matchMedia('(prefers-color-scheme: dark)');
  const listeners = new Set<() => void>();
  const readMuted = (): boolean => {
    try {
      return win.localStorage.getItem(MUTED_KEY) === '1';
    } catch {
      return false;
    }
  };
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
  };
}
