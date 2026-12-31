// One game on one level (client/play.ts), as far as it needs no page: what it asks for, and when.
import { describe, expect, it, vi } from 'vitest';
import { createPlay, type PlayOf } from '../client/play.ts';
import { standIns } from '../client/scene/pieces.ts';
import { FIRST_LEVEL, LEVELS } from '../content/levels.ts';
import { newGame } from '../rules/game.ts';
import type { Level } from '../rules/level.ts';

const loadLight = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('../client/scene/scene.ts', () => ({
  createScene: () => ({ loadLight, setQuality: () => {}, setHour: () => {}, answer: () => {} }),
}));
vi.mock('../client/ui/smallmap.ts', () => ({ createSmallMap: () => ({}) }));

const open = (level: Level) =>
  createPlay({
    ...{ level, me: 0, state: newGame(level), pieces: standIns(), calm: true, isAwake: () => true },
    ...{ settings: { get: () => 'fine' }, isOnLand: () => false, changed: () => {} },
  } as unknown as PlayOf);

describe('what shows a night', () => {
  it('is asked for when its land is opened and with every wave, for a network that was gone for a moment', () => {
    const night = LEVELS.find(({ look: { hours } }) => hours.some(({ hour }) => hour === 'night')) as Level;
    const play = open(night);
    expect(loadLight).toHaveBeenCalledTimes(1);
    const { q, r } = night.map.cells.find(({ ground }) => ground === 'grass') as { q: number; r: number };
    expect(play.give({ type: 'build', player: 0, q, r, kind: 'arrow' })).toBe(true);
    expect(loadLight).toHaveBeenCalledTimes(1);
    expect(play.give({ type: 'wave', player: 0 })).toBe(true);
    expect(loadLight).toHaveBeenCalledTimes(2);
    expect(play.give({ type: 'wave', player: 0 }), 'one is under way').toBe(false);
    expect(loadLight).toHaveBeenCalledTimes(2);
  });

  it('is never asked for by a land without one', () => {
    loadLight.mockClear();
    expect(open(FIRST_LEVEL).give({ type: 'wave', player: 0 })).toBe(true);
    expect(loadLight).not.toHaveBeenCalled();
  });
});
