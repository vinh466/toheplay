// What the notch and the home bar take of the page on each side (ADR-0018, decision 6). Only CSS knows it, as
// `env(safe-area-inset-*)`, so one unseen box per side is as high as its value, and the browser says when that changes:
// when the phone is turned, also from one side straight to the other.
import type { Insets } from '@toheplay/contract';

const SIDES = ['top', 'right', 'bottom', 'left'] as const;

export interface InsetsSource {
  current(): Insets;
  /** Calls `listener` on every change; returns a function that stops it. */
  onChange(listener: () => void): () => void;
}

const same = (a: Insets, b: Insets): boolean => SIDES.every((side) => a[side] === b[side]);

/** The page's insets. It adds its boxes to the page once, so there is one per page. */
export function pageInsets(doc: Document = document): InsetsSource {
  const holder = doc.createElement('div');
  holder.setAttribute('aria-hidden', 'true');
  holder.style.cssText = 'position:fixed;top:0;left:0;width:1px;visibility:hidden;pointer-events:none';
  const boxes = SIDES.map((side) => {
    const box = doc.createElement('div');
    box.style.height = `env(safe-area-inset-${side}, 0px)`;
    holder.append(box);
    return box;
  });
  doc.body.append(holder);
  const read = (): Insets => {
    const [top, right, bottom, left] = boxes.map((box) => box.getBoundingClientRect().height) as [
      number,
      number,
      number,
      number,
    ];
    return { top, right, bottom, left };
  };
  const listeners = new Set<() => void>();
  let insets = read();
  const observer = new ResizeObserver(() => {
    const next = read();
    if (same(next, insets)) return;
    insets = next;
    for (const listener of [...listeners]) listener();
  });
  for (const box of boxes) observer.observe(box);
  return {
    current: () => insets,
    onChange(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
