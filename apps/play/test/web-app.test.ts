// The build's web app parts (packet K5c, O2 and O9): the worker's list as check-dist reads it, the manifest and the
// placeholder icons.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { checkDist } from '../scripts/check-dist.ts';
import { hubWorkerConfig, readHubWorkerConfig, renderHubWorker } from '../scripts/hub-sw.ts';
import { pngSize } from '../scripts/png.ts';
import { ICONS, placeholderIcon, webAppManifest } from '../scripts/web-app.ts';

const dirs: string[] = [];
afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

const files = [
  { name: 'index.html', content: '<!doctype html>' },
  { name: 'assets/index-1.js', content: 'console.log(1)' },
  { name: 'icons/icon-192.png', content: new Uint8Array([1, 2, 3]) },
];

/** A build folder holding `files` and a worker that lists `listed`. */
function dist(listed = files, extra: Record<string, string> = {}): string {
  const dir = mkdtempSync(join(tmpdir(), 'toheplay-play-dist-'));
  dirs.push(dir);
  const write = (name: string, content: string | Uint8Array) => {
    mkdirSync(join(dir, name, '..'), { recursive: true });
    writeFileSync(join(dir, name), content);
  };
  for (const file of files) write(file.name, file.content);
  for (const [name, content] of Object.entries(extra)) write(name, content);
  write('sw.js', renderHubWorker(hubWorkerConfig(listed)));
  return dir;
}

describe('check-dist', () => {
  it('passes a build whose worker lists every built file', () => {
    expect(checkDist(dist())).toEqual([]);
  });

  it('ignores budget.json, which measure-js writes after the check', () => {
    expect(checkDist(dist(files, { 'budget.json': '{}' }))).toEqual([]);
  });

  it("fails a build whose worker's list misses a built file", () => {
    const missing = files.filter((file) => file.name !== 'assets/index-1.js');
    // Its cache name is then another build's hash too.
    expect(checkDist(dist(missing))).toEqual([
      'the service worker does not list assets/index-1.js',
      expect.stringMatching(/does not match the build's hash/),
    ]);
  });

  it('fails a build whose worker lists a file the build does not hold', () => {
    expect(checkDist(dist([...files, { name: 'gone.js', content: '' }]))).toEqual([
      'the service worker lists files the build does not hold: gone.js',
      expect.stringMatching(/does not match the build's hash/),
    ]);
  });

  it('passes source maps and dot folders the worker leaves out', () => {
    expect(checkDist(dist(files, { 'assets/index-1.js.map': '{}', '.vite/manifest.json': '{}' }))).toEqual([]);
  });

  it("fails a build whose worker's cache name is not the build's hash", () => {
    const dir = dist();
    writeFileSync(join(dir, 'index.html'), '<!doctype html><title>changed after the worker was written</title>');
    expect(checkDist(dir)).toEqual([
      expect.stringMatching(/^the service worker's cache tohe-play:[0-9a-f]{16} does not match the build's hash/),
    ]);
  });

  it('fails a build without the worker, and one with the E2E test hook', () => {
    const dir = dist();
    rmSync(join(dir, 'sw.js'));
    writeFileSync(join(dir, 'assets/index-1.js'), 'window.__toheTest = {}');
    expect(checkDist(dir)).toEqual([
      'the E2E test hook is in the build: assets/index-1.js',
      'the build has no service worker written by the build at sw.js',
    ]);
  });
});

describe("the hub's worker in the build", () => {
  it('lists the files sorted, without itself, and names its cache by their content', () => {
    const config = hubWorkerConfig([...files, { name: 'sw.js', content: 'old' }]);
    expect(config.files).toEqual(['assets/index-1.js', 'icons/icon-192.png', 'index.html']);
    expect(config.cache).toMatch(/^tohe-play:[0-9a-f]{16}$/);
    const changed = files.map((file) => (file.name === 'index.html' ? { ...file, content: 'new' } : file));
    expect(hubWorkerConfig(changed).cache).not.toBe(config.cache);
    expect(readHubWorkerConfig(renderHubWorker(config))).toEqual(config);
    expect(readHubWorkerConfig('self.oninstall = null;')).toBeUndefined();
  });
});

describe('install (O9)', () => {
  it('has a manifest whose start URL is inside its scope, /play/', () => {
    const manifest = webAppManifest('/play/') as { start_url: string; scope: string; display: string };
    expect(manifest).toMatchObject({ name: 'Tò He', start_url: '/play/', scope: '/play/', display: 'standalone' });
    expect(manifest.start_url.startsWith(manifest.scope)).toBe(true);
  });

  it.each(ICONS.map((icon) => icon.size))('makes a %i px PNG icon', (size) => {
    expect(pngSize(placeholderIcon(size))).toEqual({ width: size, height: size });
  });
});
