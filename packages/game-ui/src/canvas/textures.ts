// Pictures that do not change, drawn once at device pixels and kept: a tile with its number, a button. Drawing a
// cached canvas is one image copy per frame instead of every path and text again (v1's lesson, its textures.ts).
// Put everything the picture depends on in its key: the value, the theme, the size.

export interface TextureCache {
  /** The picture for `key`, drawn by `draw` (in CSS pixels) the first time. */
  get(key: string, width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void): HTMLCanvasElement;
  /**
   * Draws the picture for `key` at (x, y), its size in CSS pixels; `paint` draws it first when it is not kept (the
   * first time, or after it was dropped), so a frame never misses a picture.
   */
  draw(
    ctx: CanvasRenderingContext2D,
    key: string,
    x: number,
    y: number,
    width: number,
    height: number,
    paint: (ctx: CanvasRenderingContext2D) => void,
  ): void;
  /** Forgets every picture: after a theme change or a new device pixel ratio. */
  clear(): void;
  readonly size: number;
}

export interface TextureOptions {
  readonly dpr: () => number;
  /** The most pictures kept; the oldest goes first `[A]`. */
  readonly limit?: number;
  readonly createCanvas?: () => HTMLCanvasElement;
}

export const DEFAULT_TEXTURE_LIMIT = 256;

/** Gives a dropped canvas's memory back at once: iOS Safari caps the memory of all canvases together. */
function release(canvas: HTMLCanvasElement | undefined): void {
  if (!canvas) return;
  canvas.width = 0;
  canvas.height = 0;
}

export function createTextureCache(options: TextureOptions): TextureCache {
  const limit = options.limit ?? DEFAULT_TEXTURE_LIMIT;
  const create = options.createCanvas ?? (() => document.createElement('canvas'));
  const pictures = new Map<string, HTMLCanvasElement>();
  const cache: TextureCache = {
    get(key, width, height, draw) {
      const found = pictures.get(key);
      if (found) {
        // Most recently used last, so the oldest is first to go.
        pictures.delete(key);
        pictures.set(key, found);
        return found;
      }
      const dpr = options.dpr();
      const canvas = create();
      canvas.width = Math.max(1, Math.ceil(width * dpr));
      canvas.height = Math.max(1, Math.ceil(height * dpr));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error(`game-ui: no 2D canvas for the picture "${key}"`);
      ctx.scale(dpr, dpr);
      draw(ctx);
      pictures.set(key, canvas);
      while (pictures.size > limit) {
        const oldest = pictures.keys().next().value as string;
        release(pictures.get(oldest));
        pictures.delete(oldest);
      }
      return canvas;
    },
    draw(ctx, key, x, y, width, height, paint) {
      ctx.drawImage(cache.get(key, width, height, paint), x, y, width, height);
    },
    clear() {
      for (const picture of pictures.values()) release(picture);
      pictures.clear();
    },
    get size() {
      return pictures.size;
    },
  };
  return cache;
}

/** Adds a rounded rectangle to the current path (`roundRect` is missing from older phone browsers). */
export function roundedRect(
  ctx: Pick<CanvasRenderingContext2D, 'moveTo' | 'arcTo' | 'closePath'>,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}
