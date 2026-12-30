// The page's side of the drawing worker (drawer.ts).
import type { Checked } from '../draft/check.ts';
import type { Document } from '../draft/document.ts';
import { type Latest, latest } from './latest.ts';

export interface Drawn extends Checked {
  /** The level's name by content, if there is a level. */
  readonly hash: string | undefined;
  readonly ms: number;
}

/** `Wish`: a document, with whatever its asker wants to know again when it is drawn. */
export function createDrawing<Wish extends { readonly document: Document }>(
  done: (drawn: Drawn, wish: Wish) => void,
  failed: (error: unknown) => void,
): Latest<Wish> {
  const worker = new Worker(new URL('./drawer.ts', import.meta.url), { type: 'module' });
  const work = ({ document }: Wish) =>
    new Promise<Drawn>((resolve, reject) => {
      worker.onmessage = ({ data }: MessageEvent<Drawn>) => resolve(data);
      worker.onerror = (event) => reject(new Error(event.message || 'the drawing worker did not load'));
      worker.postMessage(document);
    });
  return latest(work, done, failed);
}
