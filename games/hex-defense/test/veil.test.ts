// The cloud between two pictures, without a browser: what is done when, and that nothing of it stays.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Crossing, createVeil } from '../client/veil.ts';
import { element, page, withoutBrowser } from './elements.ts';

beforeEach(withoutBrowser);
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function hang(calm = false) {
  const told: string[] = [];
  const picture = element();
  const veil = createVeil({ calm, picture, hud: element(), late: (isLate) => told.push(isLate ? 'late' : 'there') });
  const way = (name: string, more: Partial<Crossing> = {}): Crossing => ({
    ...{ way: 'down', hour: 'night', make: () => told.push(`${name} made`), change: () => told.push(name) },
    ...more,
  });
  /** Pictures for so long, one every 16 ms. */
  const pictures = (long: number) => {
    for (const end = page.now + long; page.now < end; ) {
      page.now += 16;
      veil.step(page.now);
    }
  };
  return { veil, picture, told, way, pictures };
}

describe('the veil between two pictures', () => {
  it('has the work done once it moves, changes the picture when it is closed, and goes', () => {
    const { veil, told, way, pictures } = hang();
    veil.cross(way('land'));
    expect(veil.element.hidden).toBe(false);
    pictures(16);
    expect(told, 'its first picture must not wait').toEqual([]);
    pictures(16);
    expect(told).toEqual(['land made']);
    pictures(160);
    expect(told).toEqual(['land made']);
    expect([veil.isShut, veil.isClosing]).toEqual([true, true]);
    pictures(160);
    expect(told).toEqual(['land made', 'land']);
    expect([veil.isShut, veil.isClosing, veil.isOn]).toEqual([false, false, true]);
    pictures(700);
    expect(veil.isOn).toBe(false);
    expect(veil.element.hidden).toBe(true);
    expect(page.held.size, 'nothing still moves').toBe(0);
  });

  it('puts there early what draws nothing, once the old words are gone, and puts away at the end', () => {
    const { veil, told, way, pictures } = hang();
    veil.cross(way('islands', { way: 'up', isQuiet: true, shut: () => told.push('shut') }));
    pictures(32);
    expect(told).toEqual(['islands made', 'islands']);
    expect([veil.isClosing, veil.isShut]).toEqual([false, true]);
    pictures(170);
    expect(told).toEqual(['islands made', 'islands', 'shut']);

    // Also when nobody waits for it.
    veil.cross(way('title', { isQuiet: true, shut: () => told.push('shut again') }));
    veil.finish();
    expect(told.slice(3)).toEqual(['title made', 'title', 'shut again']);
  });

  it('paints one picture at a time ahead, and each once', () => {
    const { veil } = hang();
    expect([1, 2, 3, 4, 5, 6, 7].map(() => veil.prepare())).toEqual([true, true, true, true, true, true, false]);
    expect(hang(true).veil.prepare(), 'without motion there is no cloud').toBe(false);
  });

  it('waits a moment for what would change the picture again, and says once that it does', async () => {
    let come = () => {};
    const wait = new Promise<void>((resolve) => {
      come = resolve;
    });
    const { veil, told, way, pictures } = hang();
    veil.cross(way('land', { wait }));
    pictures(600);
    expect(veil.isShut).toBe(true);
    expect(told).toEqual(['land made', 'land']);
    pictures(200);
    expect(told).toEqual(['land made', 'land', 'late']);
    come();
    await wait;
    await Promise.resolve();
    pictures(32);
    expect(veil.isShut).toBe(false);
    expect(told, 'and that it is there').toEqual(['land made', 'land', 'late', 'there']);

    // Also to who did not wait for the end, or went on from there.
    const hasty = [hang(), hang()] as const;
    for (const { veil: one, way: to, pictures: pass } of hasty) {
      one.cross(to('land', { wait: new Promise(() => {}) }));
      pass(800);
    }
    hasty[0].veil.finish();
    hasty[1].veil.cross(hasty[1].way('title'));
    for (const { told: lines } of hasty) expect(lines).toEqual(['land made', 'land', 'late', 'there']);

    // And no longer than a moment.
    const other = hang();
    other.veil.cross(other.way('land', { wait: new Promise(() => {}) }));
    other.pictures(2000);
    expect(other.veil.isShut).toBe(false);
  });

  it('is at its end at once when something else is wanted', () => {
    const { veil, told, way, pictures } = hang();
    veil.cross(way('islands'));
    veil.finish();
    expect(told).toEqual(['islands made', 'islands']);
    expect([veil.isOn, veil.element.hidden, page.held.size]).toEqual([false, true, 0]);
    veil.finish();
    expect(told).toHaveLength(2);

    // A way that begins before another one was at its end: nothing of the first is lost, or done twice.
    veil.cross(way('islands'));
    pictures(16);
    veil.cross(way('title'));
    expect(told.slice(2)).toEqual(['islands made', 'islands']);
    pictures(1200);
    expect(told.slice(4)).toEqual(['title made', 'title']);
    expect(veil.isOn).toBe(false);
  });

  it('takes the finger only until it opens', () => {
    const { veil, way, pictures } = hang();
    const takes = () => veil.element.style.pointerEvents;
    veil.cross(way('land'));
    expect(takes()).toBe('auto');
    pictures(208);
    expect([veil.isShut, takes()]).toEqual([true, 'auto']);
    pictures(64);
    expect([veil.isOn, veil.isShut, takes()]).toEqual([true, false, 'none']);
  });

  it('is shorter for who wants no motion, and nothing scales or drifts', () => {
    const { veil, picture, told, way, pictures } = hang(true);
    for (const to of ['down', 'up', 'over'] as const) {
      veil.cross(way('land', { way: to }));
      pictures(180);
      expect(told.splice(0)).toEqual(['land made', 'land']);
      pictures(320);
      expect(veil.isOn).toBe(false);
    }
    expect(page.moved.length).toBeGreaterThan(0);
    expect(page.moved.filter(({ on }) => on === picture)).toEqual([]);
    for (const { frames } of page.moved) for (const frame of frames) expect(frame).not.toHaveProperty('transform');
  });
});
