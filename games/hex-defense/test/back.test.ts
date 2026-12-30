// The way back of the device, walked from everywhere (ADR-0018, decision 7): at most three steps and the player is out.
import { describe, expect, it } from 'vitest';
import { type Standing, stepOut } from '../client/back.ts';
import type { Screen } from '../client/menus.ts';

const SCREENS: readonly Screen[] = ['play', 'pause', 'settings', 'title', 'islands', 'end'];
const EVERYWHERE: readonly Standing[] = SCREENS.flatMap((screen) =>
  // The settings have a button on the pause and on the title.
  (['pause', 'title'] as const).flatMap((settingsFrom) =>
    [false, true].map((isOpen) => ({ screen, settingsFrom, isOpen })),
  ),
);

/** Every screen on the way out, from the first step to `leave`. */
function wayOut(from: Standing): string[] {
  const way: string[] = [];
  let at = from;
  while (way.at(-1) !== 'leave') {
    const next = stepOut(at);
    way.push(next);
    if (next === 'close') at = { ...at, isOpen: false };
    // What was open on the land is closed for good once a screen lies over it.
    else if (next !== 'leave') at = { ...at, screen: next };
    if (way.length > 9) throw new Error(`no way out of ${JSON.stringify(from)}: ${way}`);
  }
  return way;
}

describe('the way back', () => {
  it('is out of the game after three steps at most, from everywhere', () => {
    for (const from of EVERYWHERE) {
      const way = wayOut(from);
      expect({ from, way, isShort: way.length <= 3 }).toEqual({ from, way, isShort: true });
    }
  });

  it('goes one step at a time', () => {
    const on = (screen: Screen, more: Partial<Standing> = {}) =>
      wayOut({ screen, settingsFrom: 'pause', isOpen: false, ...more }).join(', ');
    expect(on('play', { isOpen: true })).toBe('close, pause, leave');
    expect(on('play')).toBe('pause, leave');
    expect(on('settings')).toBe('pause, leave');
    expect(on('settings', { settingsFrom: 'title' })).toBe('title, leave');
    expect(on('islands')).toBe('title, leave');
    expect(on('end')).toBe('title, leave');
    expect(on('title')).toBe('leave');
  });
});
