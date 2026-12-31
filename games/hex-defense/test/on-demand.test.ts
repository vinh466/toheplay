// What the built game leaves to those who want it (ADR-0019): the music, and nothing else. Builds the game with its own
// vite.config.ts into a temporary folder and adds the SDK's worker, as its build script does.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { listBuildFiles, writeGameWorker } from '@toheplay/game-sdk/build';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LOOPS } from '../client/sound/loops.ts';
import { HOURS } from '../rules/level.ts';

const configFile = fileURLToPath(new URL('../vite.config.ts', import.meta.url));
let outDir = '';
let worker: ReturnType<typeof writeGameWorker>;

beforeAll(async () => {
  outDir = mkdtempSync(join(tmpdir(), 'toheplay-hex-defense-dist-'));
  await build({ configFile, logLevel: 'silent', build: { outDir, emptyOutDir: true } });
  worker = writeGameWorker(outDir);
}, 60_000);

afterAll(() => {
  if (outDir) rmSync(outDir, { recursive: true, force: true });
});

describe('the built game', () => {
  it('leaves the loop of every hour to those who turn the music on', () => {
    const inBuild = worker.onDemand.map((file) => readFileSync(join(outDir, file)));
    const inGame = HOURS.map((hour) => readFileSync(LOOPS[hour].file));
    expect(inBuild).toHaveLength(inGame.length);
    for (const [i, loop] of inGame.entries())
      expect(
        inBuild.some((file) => file.equals(loop)),
        `the loop of ${HOURS[i]}`,
      ).toBe(true);
  });

  it('is stored whole at the first visit but for these, the short sounds too', () => {
    expect([...worker.files, ...worker.onDemand].sort()).toEqual(listBuildFiles(outDir));
    expect(worker.files.filter((file) => file.endsWith('.mp3'))).toEqual([
      expect.stringMatching(/^assets\/effects-.+\.mp3$/),
    ]);
  });
});
