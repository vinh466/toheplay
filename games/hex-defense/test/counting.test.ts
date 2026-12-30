// What counts comes later than the first picture (client/counting.ts), and may not come: the game goes on, and it is asked
// for again with the next wave. That a browser does fetch the file again is in the hub's end-to-end test.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type CountingOf, createCounting } from '../client/counting.ts';
import type { Thing } from '../client/hud/what.ts';
import type { LevelScene } from '../client/scene/scene.ts';
import { LEVELS } from '../content/levels.ts';
import { newGame } from '../rules/game.ts';
import type { Level } from '../rules/level.ts';

const network = { isGone: true, asked: 0 };
const counted = {
  ...{ load: vi.fn(async () => {}), join: vi.fn(), hear: vi.fn(), heed: vi.fn(), press: vi.fn() },
  with: (things: readonly Thing[]) => [...things, ...things],
};
vi.mock('../client/counted.ts', () => ({
  createCounted() {
    network.asked += 1;
    if (network.isGone) throw new Error('gone');
    return counted;
  },
}));

afterEach(() => vi.restoreAllMocks());

describe('what counts', () => {
  it('is asked for once more with each wave until it comes, and then knows the land that is shown', async () => {
    const warn = vi.spyOn(console, 'warn').mockReturnValue();
    const state = newGame(LEVELS[0] as Level);
    const changed = vi.fn();
    const counting = createCounting({ play: () => ({ state }), changed } as unknown as CountingOf);
    const steps = async () => {
      for (let i = 0; i < 40; i++) counting.hear([]);
      await vi.dynamicImportSettled();
    };
    const [scene, note] = [{} as LevelScene, [{ id: 'note' } as Thing]];
    counting.join(scene, state);
    await steps();
    expect(network.asked, 'not before the first picture').toBe(0);
    await counting.load();
    await steps();
    expect(network.asked).toBe(1);
    expect(counting.with(note)).toBe(note);
    state.wave += 1;
    await steps();
    expect(network.asked).toBe(2);
    expect(warn).toHaveBeenCalledTimes(2);

    network.isGone = false;
    state.wave += 1;
    await steps();
    expect(network.asked).toBe(3);
    expect(counted.join).toHaveBeenCalledExactlyOnceWith(scene, state);
    expect(changed).toHaveBeenCalledOnce();
    expect(counting.with(note)).toHaveLength(2);
    state.wave += 1;
    await steps();
    expect(network.asked).toBe(3);
    expect(counted.hear).toHaveBeenCalled();
  });
});
