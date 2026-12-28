import { nextFloat, rngFromSeed } from '@toheplay/rules';
import { describe, expect, it } from 'vitest';
import {
  cellAt,
  cellOrigin,
  createLoop,
  createParticles,
  createShake,
  createStage,
  createTextureCache,
  createTweens,
  ease,
  effectsRandom,
  MAX_DPR,
  MAX_PARTICLES,
  MAX_STEP_S,
  onPointer,
  roundedRect,
  SHAKES,
} from '../src/canvas/index.ts';
import { manualFrames } from './support.ts';

/** A 2D context that records the calls the kit makes. */
function recorder(transform = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }) {
  const calls: string[] = [];
  const record =
    (name: string) =>
    (...args: unknown[]) => {
      calls.push(`${name}(${args.map((a) => (typeof a === 'number' ? Math.round(a * 100) / 100 : '…')).join(',')})`);
    };
  const ctx = new Proxy(
    { calls, fillStyle: '', globalAlpha: 1, getTransform: () => transform },
    {
      get(target, key) {
        if (key in target) return target[key as keyof typeof target];
        return record(String(key));
      },
      set(target, key, value) {
        (target as Record<string, unknown>)[String(key)] = value;
        return true;
      },
    },
  );
  return ctx as unknown as CanvasRenderingContext2D & { calls: string[] };
}

function fakeCanvas(width = 0, height = 0) {
  const ctx = recorder();
  return {
    width,
    height,
    ctx,
    box: { width: 200, height: 100 },
    getContext: () => ctx,
    getBoundingClientRect() {
      return { left: 0, top: 0, ...this.box };
    },
  };
}

describe('effectsRandom', () => {
  it('is deterministic per seed and stays in [0, 1)', () => {
    const a = effectsRandom(42);
    const b = effectsRandom(42);
    const c = effectsRandom(43);
    const first = Array.from({ length: 50 }, a);
    expect(Array.from({ length: 50 }, b)).toEqual(first);
    expect(c()).not.toBe(first[0]);
    for (const n of first) {
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThan(1);
    }
  });

  it("never draws the rules' numbers from the same seed (contract §9, §11)", () => {
    let state = rngFromSeed(42);
    const rules = Array.from({ length: 5 }, () => {
      const draw = nextFloat(state);
      state = draw.state;
      return draw.value;
    });
    expect(Array.from({ length: 5 }, effectsRandom(42))).not.toEqual(rules);
  });
});

describe('createLoop', () => {
  it('ticks once a frame with dt in seconds, from 0', () => {
    const frames = manualFrames();
    const ticks: number[] = [];
    const loop = createLoop((dt) => ticks.push(dt), frames);
    loop.start();
    frames.advance(16);
    frames.advance(16);
    expect(ticks[0]).toBe(0);
    expect(ticks[1]).toBeCloseTo(0.016);
    expect(loop.running).toBe(true);
  });

  it('caps a long gap, and restarts from 0 after a stop', () => {
    const frames = manualFrames();
    const ticks: number[] = [];
    const loop = createLoop((dt) => ticks.push(dt), frames);
    loop.start();
    frames.advance(16);
    frames.advance(5000);
    expect(ticks[1]).toBe(MAX_STEP_S);
    loop.stop();
    expect(loop.running).toBe(false);
    frames.advance(16);
    expect(ticks).toHaveLength(2);
    loop.start();
    loop.start();
    frames.advance(16);
    expect(ticks).toEqual([0, MAX_STEP_S, 0]);
  });

  it('keeps play time, which stands still while stopped', () => {
    const frames = manualFrames();
    const times: number[] = [];
    const loop = createLoop((_dt, time) => times.push(time), frames);
    loop.start();
    frames.advance(16);
    frames.advance(20);
    loop.stop();
    frames.advance(10_000);
    loop.start();
    frames.advance(16);
    frames.advance(16);
    expect(times.map(Math.round)).toEqual([0, 20, 20, 36]);
    expect(Math.round(loop.time)).toBe(36);
  });

  it('a tick may stop the loop', () => {
    const frames = manualFrames();
    let count = 0;
    const loop = createLoop(() => {
      count++;
      loop.stop();
    }, frames);
    loop.start();
    frames.advance(16);
    frames.advance(16);
    expect(count).toBe(1);
  });
});

describe('createTweens', () => {
  it('moves a value with an easing and resolves at the end', async () => {
    let now = 0;
    const tweens = createTweens(() => now);
    const seen: number[] = [];
    let done = false;
    void tweens.add({ from: 0, to: 100, duration: 100, onUpdate: (v) => seen.push(v) }).then((finished) => {
      done = finished;
    });
    for (now = 0; now <= 120; now += 25) tweens.update(now);
    await Promise.resolve();
    expect(seen).toEqual([0, 25, 50, 75, 100]);
    expect(done).toBe(true);
    expect(tweens.size).toBe(0);
  });

  it('waits for its delay, and a yoyo comes back', () => {
    const now = 0;
    const tweens = createTweens(() => now);
    const seen: number[] = [];
    void tweens.add({ from: 1, to: 2, duration: 50, delay: 100, yoyo: true, onUpdate: (v) => seen.push(v) });
    tweens.update(50);
    expect(seen).toEqual([]);
    for (const t of [100, 150, 175, 200]) tweens.update(t);
    expect(seen).toEqual([1, 2, 1.5, 1]);
  });

  it('a zero duration lands at once; cancelAll resolves the rest', async () => {
    const tweens = createTweens(() => 0);
    const seen: number[] = [];
    void tweens.add({ from: 0, to: 7, duration: 0, onUpdate: (v) => seen.push(v) });
    let cancelled: boolean | undefined;
    void tweens.add({ from: 0, to: 1, duration: 1000, onUpdate: () => {} }).then((finished) => {
      cancelled = !finished;
    });
    tweens.update(0);
    expect(seen).toEqual([7]);
    tweens.cancelAll();
    await Promise.resolve();
    expect(cancelled).toBe(true);
    expect(tweens.size).toBe(0);
  });

  it('a tween added during an update starts on the next one', () => {
    let now = 0;
    const tweens = createTweens(() => now);
    const seen: string[] = [];
    void tweens.add({
      from: 0,
      to: 1,
      duration: 0,
      onUpdate: () => {
        seen.push('first');
        void tweens.add({ from: 0, to: 1, duration: 0, onUpdate: () => seen.push('second') });
      },
    });
    tweens.update(0);
    expect(seen).toEqual(['first']);
    now = 16;
    tweens.update(16);
    expect(seen).toEqual(['first', 'second']);
  });

  it('a cancelled sequence stops instead of going on', async () => {
    let now = 0;
    const tweens = createTweens(() => now);
    const steps: string[] = [];
    const sequence = (async () => {
      if (!(await tweens.add({ from: 0, to: 1, duration: 100, onUpdate: () => {} }))) return;
      steps.push('pop');
      await tweens.add({ from: 0, to: 1, duration: 100, onUpdate: () => {} });
      steps.push('spawn');
    })();
    now = 50;
    tweens.update(now);
    tweens.cancelAll();
    await sequence;
    expect(steps).toEqual([]);
    expect(tweens.size).toBe(0);
  });

  it('a broken callback does not stop the other tweens, and is thrown after them', async () => {
    const tweens = createTweens(() => 0);
    const seen: number[] = [];
    void tweens.add({
      from: 0,
      to: 1,
      duration: 0,
      onUpdate: () => {
        throw new Error('broken view');
      },
    });
    const other = tweens.add({ from: 0, to: 5, duration: 0, onUpdate: (v) => seen.push(v) });
    expect(() => tweens.update(0)).toThrow('broken view');
    expect(seen).toEqual([5]);
    expect(await other).toBe(true);
    expect(tweens.size).toBe(0);
  });

  it('wait is a pause on the same clock', async () => {
    let now = 0;
    const tweens = createTweens(() => now);
    let over = false;
    void tweens.wait(200).then(() => {
      over = true;
    });
    now = 199;
    tweens.update(now);
    await Promise.resolve();
    expect(over).toBe(false);
    now = 200;
    tweens.update(now);
    await Promise.resolve();
    expect(over).toBe(true);
  });

  it.each(Object.entries(ease))('%s goes from 0 to 1', (_name, fn) => {
    expect(fn(0)).toBeCloseTo(0);
    expect(fn(1)).toBeCloseTo(1);
  });

  it('backOut overshoots', () => {
    expect(Math.max(...[0.6, 0.7, 0.8, 0.9].map(ease.backOut))).toBeGreaterThan(1);
  });
});

describe('createStage', () => {
  it('sizes the canvas at the device pixel ratio and scales the context', () => {
    const canvas = fakeCanvas();
    const stage = createStage(canvas as unknown as HTMLCanvasElement, { dpr: () => 2, observe: false });
    expect([stage.width, stage.height, stage.dpr]).toEqual([200, 100, 2]);
    expect([canvas.width, canvas.height]).toEqual([400, 200]);
    expect(canvas.ctx.calls).toContain('setTransform(2,0,0,2,0,0)');
  });

  it('caps the ratio, and tells listeners after a resize', () => {
    const canvas = fakeCanvas();
    const stage = createStage(canvas as unknown as HTMLCanvasElement, { dpr: () => 4.5, observe: false });
    expect(stage.dpr).toBe(MAX_DPR);
    const sizes: number[] = [];
    const off = stage.onResize((s) => sizes.push(s.width));
    canvas.box = { width: 300, height: 100 };
    stage.resize();
    off();
    stage.resize();
    expect(sizes).toEqual([300]);
    expect(canvas.width).toBe(900);
  });

  it("does nothing when the size has not changed: the observer also fires for the stage's own write", () => {
    const canvas = fakeCanvas();
    const stage = createStage(canvas as unknown as HTMLCanvasElement, { dpr: () => 2, observe: false });
    let resized = 0;
    stage.onResize(() => resized++);
    stage.resize();
    expect(resized).toBe(0);
    expect(canvas.width).toBe(400);
  });
});

describe('createTextureCache', () => {
  const cache = (limit?: number) => {
    let made = 0;
    const textures = createTextureCache({
      dpr: () => 2,
      ...(limit === undefined ? {} : { limit }),
      createCanvas: () => {
        made++;
        return fakeCanvas() as unknown as HTMLCanvasElement;
      },
    });
    return { textures, made: () => made };
  };

  it('draws a picture once, at device pixels, and reuses it', () => {
    const { textures, made } = cache();
    let draws = 0;
    const a = textures.get('tile:2:light', 40, 30, () => draws++);
    const b = textures.get('tile:2:light', 40, 30, () => draws++);
    expect(a).toBe(b);
    expect(draws).toBe(1);
    expect(made()).toBe(1);
    expect([a.width, a.height]).toEqual([80, 60]);
  });

  it('forgets the least recently used past its limit, and everything on clear', () => {
    const { textures } = cache(2);
    textures.get('a', 1, 1, () => {});
    textures.get('b', 1, 1, () => {});
    textures.get('a', 1, 1, () => {});
    textures.get('c', 1, 1, () => {});
    let redrawn = 0;
    textures.get('a', 1, 1, () => redrawn++);
    expect(redrawn).toBe(0);
    textures.get('b', 1, 1, () => redrawn++);
    expect(redrawn).toBe(1);
    textures.clear();
    expect(textures.size).toBe(0);
  });

  it('draw copies the picture at its CSS size, painting it when it is not kept', () => {
    const { textures, made } = cache(1);
    const ctx = recorder();
    let painted = 0;
    const paint = () => painted++;
    textures.draw(ctx, 'x', 5, 6, 10, 10, paint);
    textures.draw(ctx, 'x', 5, 6, 10, 10, paint);
    expect(painted).toBe(1);
    textures.get('y', 1, 1, () => {});
    textures.draw(ctx, 'x', 5, 6, 10, 10, paint);
    expect(painted).toBe(2);
    expect(made()).toBe(3);
    expect(ctx.calls).toEqual(Array(3).fill('drawImage(…,5,6,10,10)'));
  });

  it('draw puts a picture that is only moved on whole device pixels, and scales or turns it otherwise', () => {
    const { textures } = cache();
    const drawn = (transform: { a: number; b: number; c: number; d: number; e: number; f: number }) => {
      const ctx = recorder(transform);
      textures.draw(ctx, 'x', 5.3, 6, 10, 10, () => {});
      return ctx.calls;
    };
    const moved = { a: 2, b: 0, c: 0, d: 2, e: 100.3, f: 7.5 };
    expect(drawn(moved)).toEqual(['save()', 'setTransform(1,0,0,1,0,0)', 'drawImage(…,111,20)', 'restore()']);
    expect(drawn({ ...moved, a: 2.4, d: 2.4 })).toEqual(['drawImage(…,5.3,6,10,10)']);
    expect(drawn({ ...moved, a: 0, b: 2, c: -2, d: 0 })).toEqual(['drawImage(…,5.3,6,10,10)']);
  });

  it('gives a dropped picture its memory back at once (iOS caps canvas memory)', () => {
    const { textures } = cache(1);
    const first = textures.get('a', 10, 10, () => {});
    textures.get('b', 10, 10, () => {});
    expect([first.width, first.height]).toEqual([0, 0]);
    const second = textures.get('c', 10, 10, () => {});
    textures.clear();
    expect(second.width).toBe(0);
  });

  it('roundedRect never asks for a radius past half a side', () => {
    const ctx = recorder();
    roundedRect(ctx, 0, 0, 10, 4, 20);
    expect(ctx.calls[0]).toBe('moveTo(2,0)');
    expect(ctx.calls.at(-1)).toBe('closePath()');
  });
});

describe('cellAt', () => {
  const grid = { x: 10, y: 20, cell: 30, gap: 2, columns: 4, rows: 3 };

  it('finds the cell under a point', () => {
    expect(cellAt(grid, { x: 10, y: 20 })).toEqual({ column: 0, row: 0 });
    expect(cellAt(grid, { x: 10 + 32 * 3 + 29, y: 20 + 32 * 2 + 29 })).toEqual({ column: 3, row: 2 });
  });

  it('is undefined outside the grid and in a gap', () => {
    expect(cellAt(grid, { x: 9, y: 25 })).toBeUndefined();
    expect(cellAt(grid, { x: 10 + 32 * 4, y: 25 })).toBeUndefined();
    expect(cellAt(grid, { x: 10 + 31, y: 25 })).toBeUndefined();
  });

  it('round-trips with cellOrigin', () => {
    for (let column = 0; column < grid.columns; column++)
      for (let row = 0; row < grid.rows; row++)
        expect(cellAt(grid, cellOrigin(grid, column, row))).toEqual({ column, row });
  });
});

describe('createParticles', () => {
  it('bursts, moves, fades and ends', () => {
    const particles = createParticles({ random: effectsRandom(1) });
    particles.burst(50, 50, '#c8402a', { count: 10 });
    expect(particles.size).toBe(10);
    particles.update(0.1);
    const ctx = recorder();
    particles.draw(ctx);
    expect(ctx.calls.filter((c) => c.startsWith('arc('))).toHaveLength(10);
    particles.update(1);
    expect(particles.size).toBe(0);
  });

  it('confetti falls from above in the given colours', () => {
    const particles = createParticles({ random: effectsRandom(2) });
    particles.confetti(300, ['#c8402a', '#2f7d4f'], 20);
    expect(particles.size).toBe(20);
    particles.update(2.3);
    expect(particles.size).toBe(0);
  });

  it('is the same for the same seed', () => {
    const run = () => {
      const particles = createParticles({ random: effectsRandom(9) });
      particles.burst(0, 0, '#000', { count: 3 });
      particles.update(0.05);
      const ctx = recorder();
      particles.draw(ctx);
      return ctx.calls;
    };
    expect(run()).toEqual(run());
  });

  it('emits nothing for reduced motion, and keeps under its cap', () => {
    const still = createParticles({ random: effectsRandom(3), reducedMotion: true });
    still.burst(0, 0, '#000');
    expect(still.size).toBe(0);
    const busy = createParticles({ random: effectsRandom(4) });
    for (let i = 0; i < 50; i++) busy.burst(0, 0, '#000', { count: 20 });
    expect(busy.size).toBe(MAX_PARTICLES);
    busy.clear();
    expect(busy.size).toBe(0);
  });
});

describe('createShake', () => {
  it('offsets within its strength for its duration, then rests', () => {
    let now = 0;
    const shake = createShake({ now: () => now, random: effectsRandom(5) });
    shake.start('large');
    const [duration, intensity] = SHAKES.large;
    const reach = intensity * 400;
    for (now = 0; now < duration; now += 20) {
      const { x, y } = shake.offset(now, 400);
      expect(Math.abs(x)).toBeLessThanOrEqual(reach);
      expect(Math.abs(y)).toBeLessThanOrEqual(reach);
    }
    now = duration;
    expect(shake.offset(duration, 400)).toEqual({ x: 0, y: 0 });
    expect(shake.active).toBe(false);
  });

  it('the same at any frame rate: the offset follows the time', () => {
    const now = 0;
    const a = createShake({ now: () => now, random: effectsRandom(7) });
    const b = createShake({ now: () => now, random: effectsRandom(7) });
    a.start('medium');
    b.start('medium');
    for (let t = 0; t < 60; t += 4) a.offset(t, 400);
    expect(a.offset(60, 400)).toEqual(b.offset(60, 400));
  });

  it('a new shake after one ended starts at its own strength', () => {
    let now = 0;
    const shake = createShake({ now: () => now, random: effectsRandom(8) });
    shake.start('large');
    now = 1000;
    shake.start('small');
    const reach = SHAKES.small[1] * 400;
    for (now = 1000; now < 1000 + SHAKES.small[0]; now += 10) {
      const { x, y } = shake.offset(now, 400);
      expect(Math.abs(x)).toBeLessThanOrEqual(reach);
      expect(Math.abs(y)).toBeLessThanOrEqual(reach);
    }
  });

  it('a bigger shake is stronger and longer', () => {
    expect(SHAKES.large[0]).toBeGreaterThan(SHAKES.small[0]);
    expect(SHAKES.large[1]).toBeGreaterThan(SHAKES.small[1]);
  });

  it('stays still for reduced motion', () => {
    const shake = createShake({ now: () => 0, random: effectsRandom(6), reducedMotion: true });
    shake.start('large');
    expect(shake.offset(10, 400)).toEqual({ x: 0, y: 0 });
    expect(shake.active).toBe(false);
  });
});

describe('reduced motion from the system', () => {
  it('particles and shake read prefers-reduced-motion when not told', () => {
    const saved = globalThis.matchMedia;
    globalThis.matchMedia = ((query: string) => ({ matches: query.includes('reduce') })) as typeof matchMedia;
    try {
      const particles = createParticles({ random: effectsRandom(1) });
      particles.burst(0, 0, '#000');
      expect(particles.size).toBe(0);
      const shake = createShake({ now: () => 0, random: effectsRandom(1) });
      shake.start('large');
      expect(shake.active).toBe(false);
    } finally {
      globalThis.matchMedia = saved;
    }
  });
});

describe('onPointer', () => {
  function target() {
    const handlers = new Map<string, (event: PointerEvent) => void>();
    const element = {
      handlers,
      getBoundingClientRect: () => ({ left: 10, top: 20 }),
      setPointerCapture() {},
      addEventListener: (type: string, handler: (event: PointerEvent) => void) => handlers.set(type, handler),
      removeEventListener: (type: string) => handlers.delete(type),
      fire: (type: string, pointerId: number, clientX = 0, clientY = 0) =>
        handlers.get(type)?.({ type, pointerId, clientX, clientY } as PointerEvent),
    };
    return element;
  }

  it('follows one pointer, in canvas pixels', () => {
    const element = target();
    const seen: string[] = [];
    onPointer(element as unknown as HTMLElement, {
      down: (p) => seen.push(`down ${p.x},${p.y}`),
      move: (p) => seen.push(`move ${p.x},${p.y}`),
      up: (p, cancelled) => seen.push(`up ${p.x},${p.y} ${cancelled}`),
    });
    element.fire('pointerdown', 1, 15, 25);
    element.fire('pointerdown', 2, 99, 99);
    element.fire('pointermove', 2, 99, 99);
    element.fire('pointermove', 1, 20, 30);
    element.fire('pointerup', 1, 20, 30);
    expect(seen).toEqual(['down 5,5', 'move 10,10', 'up 10,10 false']);
  });

  it('a lost capture ends the pointer as cancelled, so the next touch works', () => {
    const element = target();
    const seen: string[] = [];
    const off = onPointer(element as unknown as HTMLElement, {
      down: () => seen.push('down'),
      up: (_p, cancelled) => seen.push(`up ${cancelled}`),
    });
    element.fire('pointerdown', 1);
    element.fire('lostpointercapture', 1);
    element.fire('pointerdown', 2);
    expect(seen).toEqual(['down', 'up true', 'down']);
    off();
    expect(element.handlers.size).toBe(0);
  });
});
