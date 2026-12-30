// The worker that draws: a document in, the level that comes of it out, or what is wrong. Beside the page, so that the
// brush goes on while the tool finds its roads.
import { check } from '../draft/check.ts';
import type { Document } from '../draft/document.ts';
import { fileOf } from '../draft/document.ts';
import type { Drawn } from './drawing.ts';
import { hashOf } from './seal.ts';

addEventListener('message', async ({ data }: MessageEvent<Document>) => {
  const began = performance.now();
  const checked = check(data);
  const { level, cells } = checked;
  const hash = level && cells && (await hashOf(fileOf(data, cells, undefined)));
  const drawn: Drawn = {
    ...checked,
    level: level && hash ? { ...level, hash } : undefined,
    hash,
    ms: performance.now() - began,
  };
  postMessage(drawn);
});
