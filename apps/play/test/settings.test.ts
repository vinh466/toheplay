import { describe, expect, it } from 'vitest';
import { wrongWayQuery } from '../src/host/orientation.ts';
import { fixedSettings, MUTED_KEY, pageSettings, sameSettings, withInsets } from '../src/host/settings.ts';

/** A window with what pageSettings uses: a media query, localStorage and events. */
function stubWindow(options: { dark?: boolean; storage?: Map<string, string> | 'refused' } = {}) {
  const mediaListeners = new Set<() => void>();
  const windowListeners = new Set<(event: { key: string | null }) => void>();
  const media = {
    matches: options.dark ?? false,
    addEventListener: (_: string, l: () => void) => mediaListeners.add(l),
  };
  const store = options.storage ?? new Map<string, string>();
  const refuse = () => {
    throw new DOMException('refused', 'SecurityError');
  };
  const localStorage =
    store === 'refused'
      ? { getItem: refuse, setItem: refuse, removeItem: refuse }
      : {
          getItem: (key: string) => store.get(key) ?? null,
          setItem: (key: string, value: string) => store.set(key, value),
          removeItem: (key: string) => store.delete(key),
        };
  const win = {
    matchMedia: () => media,
    localStorage,
    addEventListener: (_: string, l: (event: { key: string | null }) => void) => windowListeners.add(l),
  } as unknown as Window;
  return {
    win,
    store,
    setDark(dark: boolean) {
      media.matches = dark;
      for (const l of [...mediaListeners]) l();
    },
    storageEvent(key: string) {
      for (const l of [...windowListeners]) l({ key });
    },
  };
}

describe('the page settings (ADR-0013)', () => {
  it('starts from the device theme and the stored sound setting', () => {
    const stored = stubWindow({ dark: true, storage: new Map([[MUTED_KEY, '1']]) });
    expect(pageSettings(stored.win).current()).toEqual({ theme: 'dark', muted: true });
    expect(pageSettings(stubWindow().win).current()).toEqual({ theme: 'light', muted: false });
  });

  it('follows the device theme, and tells listeners once per change', () => {
    const s = stubWindow();
    const settings = pageSettings(s.win);
    let calls = 0;
    const stop = settings.onChange(() => calls++);
    s.setDark(true);
    s.setDark(true);
    expect(settings.current().theme).toBe('dark');
    stop();
    s.setDark(false);
    expect(calls).toBe(1);
  });

  it('keeps the sound setting on the device, and hears another tab change it', () => {
    const s = stubWindow();
    const settings = pageSettings(s.win);
    settings.setMuted(true);
    expect(s.store instanceof Map && s.store.get(MUTED_KEY)).toBe('1');
    settings.setMuted(false);
    expect(s.store instanceof Map && s.store.has(MUTED_KEY)).toBe(false);
    if (s.store instanceof Map) s.store.set(MUTED_KEY, '1');
    s.storageEvent('other');
    expect(settings.current().muted).toBe(false);
    s.storageEvent(MUTED_KEY);
    expect(settings.current().muted).toBe(true);
  });

  it('keeps the language on the device: English until the player chooses Vietnamese (ADR-0023)', () => {
    for (const storage of ['kept', 'refused'] as const) {
      const settings = pageSettings(stubWindow(storage === 'refused' ? { storage } : {}).win);
      expect(settings.locale()).toBe('en');
      settings.setLocale('vi');
      expect(settings.locale()).toBe('vi');
      settings.setLocale('en');
      expect(settings.locale()).toBe('en');
    }
  });

  it('holds the sound setting for the page when storage is refused', () => {
    const settings = pageSettings(stubWindow({ storage: 'refused' }).win);
    expect(settings.current().muted).toBe(false);
    settings.setMuted(true);
    expect(settings.current().muted).toBe(true);
  });
});

describe('the wrong way (ADR-0013)', () => {
  it('asks a phone, never a tablet or a computer, to turn', () => {
    expect(wrongWayQuery('any')).toBeUndefined();
    expect(wrongWayQuery('portrait')).toBe('(orientation: landscape) and (pointer: coarse) and (max-height: 500px)');
    expect(wrongWayQuery('landscape')).toBe('(orientation: portrait) and (pointer: coarse) and (max-width: 500px)');
  });
});

describe('the settings of a game that holds the whole screen (ADR-0018)', () => {
  it('carry the insets, and tell of a change of either', () => {
    const none = { top: 0, right: 0, bottom: 0, left: 0 };
    const upright = { ...none, top: 47, bottom: 34 };
    let insets = none;
    const turned = new Set<() => void>();
    const page = pageSettings(stubWindow().win);
    const source = withInsets(page, {
      current: () => insets,
      onChange: (listener) => {
        turned.add(listener);
        return () => turned.delete(listener);
      },
    });
    const heard: unknown[] = [];
    const stop = source.onChange(() => heard.push(source.current()));
    expect(source.current()).toEqual({ theme: 'light', muted: false, insets: none });
    insets = upright;
    for (const listener of turned) listener();
    source.setMuted(true);
    expect(heard).toEqual([
      { theme: 'light', muted: false, insets: upright },
      { theme: 'light', muted: true, insets: upright },
    ]);
    expect(page.current()).toEqual({ theme: 'light', muted: true });
    stop();
    source.setMuted(false);
    expect(turned.size).toBe(0);
    expect(heard).toHaveLength(2);
  });

  it('differ when one side does', () => {
    const settings = fixedSettings().current();
    const insets = { top: 47, right: 0, bottom: 34, left: 0 };
    expect(sameSettings({ ...settings, insets }, { ...settings, insets: { ...insets } })).toBe(true);
    expect(sameSettings({ ...settings, insets }, { ...settings, insets: { ...insets, bottom: 21 } })).toBe(false);
    expect(sameSettings({ ...settings, insets }, settings)).toBe(false);
  });
});
