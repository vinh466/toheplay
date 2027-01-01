// The cloud between two pictures, without a browser: what is done when, and that nothing of it stays.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Crossing, createVeil } from '../client/veil.ts';

/** The browser's own movements, on a clock of the test's. */
let now = 0;
const under = new Set<object>();
function element(): HTMLElement {
  const children: HTMLElement[] = [];
  const own = {
    ...{ style: {}, children, hidden: false, setAttribute: () => {}, getContext: () => null },
    append: (...more: HTMLElement[]) => void children.push(...more),
    replaceChildren: (...all: HTMLElement[]) => void children.splice(0, children.length, ...all),
    animate(_: Keyframe[], { duration, delay = 0 }: { duration: number; delay?: number }) {
      let from = now;
      const one = {
        get currentTime() {
          return now - from;
        },
        set currentTime(time: number) {
          from = now - time;
        },
        effect: { getTiming: () => ({ duration }) },
        get playState() {
          return now - from - delay >= duration ? 'finished' : 'running';
        },
        cancel: () => under.delete(one),
      };
      under.add(one);
      return one;
    },
  };
  return own as unknown as HTMLElement;
}
beforeEach(() => {
  now = 0;
  under.clear();
  vi.stubGlobal('document', { createElement: element });
  vi.spyOn(performance, 'now').mockImplementation(() => now);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function hang(calm = false) {
  const told: string[] = [];
  const veil = createVeil({ calm, picture: element(), hud: element(), late: () => told.push('late') });
  const way = (name: string, more: Partial<Crossing> = {}): Crossing => ({
    ...{ way: 'down', hour: 'night', make: () => told.push(`${name} made`), change: () => told.push(name) },
    ...more,
  });
  /** Pictures for so long, one every 16 ms. */
  const pictures = (long: number) => {
    for (const end = now + long; now < end; ) {
      now += 16;
      veil.step(now);
    }
  };
  return { veil, told, way, pictures };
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
    expect(under.size, 'nothing still moves').toBe(0);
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
    expect([veil.isOn, veil.element.hidden, under.size]).toEqual([false, true, 0]);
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

  it('is shorter for who wants no motion', () => {
    const { veil, told, way, pictures } = hang(true);
    veil.cross(way('land'));
    pictures(180);
    expect(told).toEqual(['land made', 'land']);
    pictures(320);
    expect(veil.isOn).toBe(false);
  });
});
