// Elements for tests without a browser: they keep what they are told, and what moves by itself goes by a clock of the
// test's own.
import { vi } from 'vitest';

export interface Moves {
  readonly on: HTMLElement;
  readonly frames: readonly Keyframe[];
}
export const page = {
  now: 0,
  /** What moves, or holds the place it came to, until it is let go. */
  held: new Set<Moves>(),
  /** All that was told to move since the test began. */
  moved: [] as Moves[],
};

export function element(): HTMLElement {
  const children: HTMLElement[] = [];
  const style: Record<string, unknown> = {
    transform: '',
    setProperty: (name: string, value: string) => void Object.assign(style, { [name]: value }),
    getPropertyValue: (name: string) => style[name] ?? '',
    removeProperty: (name: string) => void delete style[name],
  };
  const own = Object.assign(new EventTarget(), {
    ...{ id: '', style, children, hidden: false, setAttribute: () => {}, getContext: () => null },
    append: (...more: HTMLElement[]) => void children.push(...more),
    replaceChildren: (...all: HTMLElement[]) => void children.splice(0, children.length, ...all),
    animate(frames: Keyframe[], { duration, delay = 0 }: { duration: number; delay?: number }) {
      let from = page.now;
      const one = {
        ...{ on: own as unknown as HTMLElement, frames },
        get currentTime() {
          return page.now - from;
        },
        set currentTime(time: number) {
          from = page.now - time;
        },
        effect: { getTiming: () => ({ duration }) },
        get playState() {
          return page.now - from - delay >= duration ? 'finished' : 'running';
        },
        cancel: () => page.held.delete(one),
      };
      page.held.add(one);
      page.moved.push(one);
      return one;
    },
  });
  return own as unknown as HTMLElement;
}

/** For `beforeEach`; afterwards `vi.unstubAllGlobals()` and `vi.restoreAllMocks()`. */
export function withoutBrowser(): void {
  page.now = 0;
  page.held.clear();
  page.moved = [];
  vi.stubGlobal('document', { createElement: element, documentElement: element() });
  vi.spyOn(performance, 'now').mockImplementation(() => page.now);
}
