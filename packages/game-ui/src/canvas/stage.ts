// A canvas sized to its box at the device pixel ratio, so drawing stays sharp: the game draws in CSS pixels on
// `ctx` (already scaled). `resize()` runs when the box changes size (a ResizeObserver). The canvas needs its size from
// CSS (for example `width: 100%; height: 100%` in a sized parent) and no border or padding: its pixel size follows its
// box, so a box that followed its pixel size would grow on every resize.

export interface Stage {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  /** The canvas's size in CSS pixels. */
  readonly width: number;
  readonly height: number;
  readonly dpr: number;
  /** Clears the whole canvas. */
  clear(): void;
  /** Measures the box again; called by the observer, and by a game that knows better. */
  resize(): void;
  /** Calls `listener` after each resize; returns a function that stops it. */
  onResize(listener: (stage: Stage) => void): () => void;
  destroy(): void;
}

export interface StageOptions {
  /** The device pixel ratio, capped at 3 `[A]`: more costs memory for no visible gain on a phone. */
  readonly dpr?: () => number;
  readonly observe?: boolean;
}

export const MAX_DPR = 3;

export function createStage(canvas: HTMLCanvasElement, options: StageOptions = {}): Stage {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('game-ui: this browser gives no 2D canvas');
  const ratio = options.dpr ?? (() => globalThis.devicePixelRatio || 1);
  const listeners = new Set<(stage: Stage) => void>();
  let width = 0;
  let height = 0;
  let dpr = 1;
  let observer: ResizeObserver | undefined;

  const stage: Stage = {
    canvas,
    ctx,
    get width() {
      return width;
    },
    get height() {
      return height;
    },
    get dpr() {
      return dpr;
    },
    clear() {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.restore();
    },
    resize() {
      const box = canvas.getBoundingClientRect();
      const nextDpr = Math.min(MAX_DPR, Math.max(1, ratio()));
      const nextWidth = Math.max(0, box.width);
      const nextHeight = Math.max(0, box.height);
      // The observer also fires for the write below; an unchanged size is no resize.
      if (nextWidth === width && nextHeight === height && nextDpr === dpr && canvas.width > 1) return;
      width = nextWidth;
      height = nextHeight;
      dpr = nextDpr;
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      for (const listener of [...listeners]) listener(stage);
    },
    onResize(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    destroy() {
      observer?.disconnect();
      listeners.clear();
    },
  };
  stage.resize();
  if ((options.observe ?? true) && typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(() => stage.resize());
    observer.observe(canvas);
  }
  return stage;
}
