// Which monsters a level loads, and what there is when one does not come. How they move is in scene.test.ts, what is in
// their files in models.test.ts.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { enemiesOf, loadMonsters } from '../client/scene/monsters.ts';
import { loadPieces } from '../client/scene/pieces.ts';
import { LEVELS } from '../content/levels.ts';
import { LINE_IDS, LINES } from '../rules/worth.ts';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the monsters of a level', () => {
  it('are those who come, each once, and those the card of a tower counts', () => {
    for (const level of LEVELS) {
      const enemies = enemiesOf(level);
      expect(new Set(enemies).size).toBe(enemies.length);
      for (const { groups } of level.waves) for (const { enemy } of groups) expect(enemies).toContain(enemy);
      for (const line of LINE_IDS) expect(enemies).toContain(LINES[line].enemy);
    }
    const alone = { waves: [{ groups: [{ enemy: 'runner', count: 1, gap: 1, after: 0, from: 0 }] }] } as never;
    expect(enemiesOf(alone)[0]).toBe('runner');
  });

  it('come each by itself: one that is missing or broken takes nobody with it', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', async (url: URL) => {
      if (url.pathname.endsWith('brute.glb')) return new Response(null, { status: 404 });
      if (url.pathname.endsWith('shell.glb')) return new Response('not a model');
      return new Response(readFileSync(url));
    });
    const monsters = await loadMonsters(['walker', 'brute', 'shell']);
    expect(Object.keys(monsters)).toEqual(['walker']);
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it('do not hold up the land: one that never answers is left behind', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    vi.stubGlobal('fetch', async (url: URL, { signal }: { signal?: AbortSignal } = {}) => {
      if (!url.pathname.endsWith('brute.glb')) return new Response(readFileSync(url));
      return new Promise((_, reject) => signal?.addEventListener('abort', () => reject(signal.reason)));
    });
    const waiting = loadPieces(['walker', 'brute']);
    await vi.waitFor(() => expect(vi.getTimerCount()).toBe(1), { timeout: 20_000 });
    vi.runAllTimers();
    const pieces = await waiting;
    expect(pieces.real).toBe(true);
    expect(Object.keys(pieces.monsters)).toEqual(['walker']);
  });
});
