// Counts what a page holds: on the graphics card at WebGL itself, of what was made less what was deleted, so it also sees
// what Three.js forgot; and who listens, on the page and on every element that is in it.

const COUNTED = ['Buffer', 'Texture', 'Framebuffer', 'Renderbuffer', 'Program', 'Shader', 'VertexArray'] as const;
export type Held = Record<(typeof COUNTED)[number], number>;

/** Counts from now on. */
export function count(gl: object): Held {
  const held = Object.fromEntries(COUNTED.map((name) => [name, 0])) as Held;
  const calls = gl as Record<string, (...args: unknown[]) => unknown>;
  for (const name of COUNTED) {
    const make = calls[`create${name}`]?.bind(gl);
    const remove = calls[`delete${name}`]?.bind(gl);
    if (!make || !remove) throw new Error(`no create${name}`);
    const living = new Set<unknown>();
    calls[`create${name}`] = (...args) => {
      const made = make(...args);
      living.add(made);
      held[name] = living.size;
      return made;
    };
    calls[`delete${name}`] = (it) => {
      living.delete(it);
      held[name] = living.size;
      return remove(it);
    };
  }
  return held;
}

/** Every context there will be on the page, each with its own count. Before the first one is asked for. */
export function countContexts(): readonly Held[] {
  const all: Held[] = [];
  const seen = new WeakSet<object>();
  const ask = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: unknown[]) {
    const context = (ask as (...args: unknown[]) => object | null).apply(this, args);
    if (context instanceof WebGL2RenderingContext && !seen.has(context)) {
      seen.add(context);
      all.push(count(context));
    }
    return context;
  } as typeof ask;
  return all;
}

/** How many listen now, by whom they listen to. An element that left the page takes its own with it. */
export function countListeners(): () => Readonly<Record<string, number>> {
  const all = new Map<EventTarget, Set<string>>();
  const names = new WeakMap<object, number>();
  let last = 0;
  // The browser itself counts one that is added twice only once.
  const keyOf = (type: string, listener: object, options: unknown) => {
    const isCapture =
      typeof options === 'object' && options !== null ? (options as { capture?: boolean }).capture : options;
    if (!names.has(listener)) names.set(listener, ++last);
    return `${type} ${isCapture === true} ${names.get(listener)}`;
  };
  const { addEventListener, removeEventListener } = EventTarget.prototype;
  EventTarget.prototype.addEventListener = function (this: EventTarget | undefined, type, listener, options) {
    const target = this ?? window;
    if (listener) {
      const own = all.get(target) ?? new Set();
      all.set(target, own.add(keyOf(type, listener, options)));
    }
    addEventListener.call(target, type, listener, options);
  };
  EventTarget.prototype.removeEventListener = function (this: EventTarget | undefined, type, listener, options) {
    const target = this ?? window;
    if (listener) all.get(target)?.delete(keyOf(type, listener, options));
    removeEventListener.call(target, type, listener, options);
  };
  return () => {
    const found: Record<string, number> = { document: 0, window: 0, canvas: 0, others: 0 };
    for (const [target, { size }] of all) {
      const isIn = target instanceof Node && target.isConnected;
      const name =
        target === document
          ? 'document'
          : target === window
            ? 'window'
            : target instanceof HTMLCanvasElement
              ? 'canvas'
              : 'others';
      if (name === 'document' || name === 'window' || isIn) found[name] = (found[name] ?? 0) + size;
    }
    return found;
  };
}
