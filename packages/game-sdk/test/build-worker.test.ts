// The build step `tohe-game-sw` (packet K5c, O4): the list it writes, the cache name, and the worker it writes, which
// runs here against a fake global scope.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildHash,
  gameWorkerConfig,
  listBuildFiles,
  main,
  readGameWorkerConfig,
  renderGameWorker,
  WORKER_MARK,
  writeGameWorker,
} from '../src/build-worker.ts';

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

const manifest = {
  id: 'hello',
  version: '0.1.0',
  protocol: 1,
  entry: 'index.html',
  title: { vi: 'A', en: 'A' },
  capabilities: ['save'],
};

/** A built game folder with these files (path → content). */
function built(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'toheplay-game-sw-'));
  dirs.push(dir);
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(join(dir, name, '..'), { recursive: true });
    writeFileSync(join(dir, name), content);
  }
  return dir;
}

const game = (extra: Record<string, string> = {}) =>
  built({
    'game.json': JSON.stringify(manifest),
    'index.html': '<!doctype html>',
    'assets/index-1.js': 'console.log(1)',
    ...extra,
  });

describe('tohe-game-sw', () => {
  it('lists every file of the build but the worker, sorted, with / separators', () => {
    const dir = game({ 'sw.js': `${WORKER_MARK}\n`, 'assets/img/a.png': 'png', 'play/sw.js': 'a nested file' });
    expect(listBuildFiles(dir)).toEqual([
      'assets/img/a.png',
      'assets/index-1.js',
      'game.json',
      'index.html',
      'play/sw.js',
    ]);
  });

  it('leaves out source maps, dotfiles and dot folders', () => {
    const dir = game({
      'assets/index-1.js.map': '{}',
      '.DS_Store': 'x',
      'assets/.hidden': 'x',
      '.vite/manifest.json': '{}',
    });
    expect(listBuildFiles(dir)).toEqual(['assets/index-1.js', 'game.json', 'index.html']);
  });

  it('names the cache by the version and a hash that changes with any file', () => {
    const one = gameWorkerConfig(game());
    expect(one.versionPrefix).toBe('tohe-game:0.1.0:');
    expect(one.cache).toMatch(/^tohe-game:0\.1\.0:[0-9a-f]{16}$/);
    expect(gameWorkerConfig(game()).cache).toBe(one.cache);
    expect(gameWorkerConfig(game({ 'assets/index-1.js': 'console.log(2)' })).cache).not.toBe(one.cache);
    const dir = game();
    expect(buildHash(dir, ['index.html'])).not.toBe(buildHash(dir, ['game.json']));
  });

  describe('files on demand (ADR-0019)', () => {
    const loops = { 'assets/day-1.mp3': 'day', 'assets/night-1.mp3': 'night', 'assets/effects-1.mp3': 'effects' };
    const naming = (onDemand: string[], extra: Record<string, string> = loops) =>
      game({ ...extra, 'game.json': JSON.stringify({ ...manifest, onDemand }) });

    it('stand in a list of their own, and every other file in the one of before', () => {
      const { files, onDemand } = gameWorkerConfig(naming(['assets/night-*.mp3', 'assets/day-1.mp3', 'assets/day*']));
      expect(onDemand).toEqual(['assets/day-1.mp3', 'assets/night-1.mp3']);
      expect(files).toEqual(['assets/effects-1.mp3', 'assets/index-1.js', 'game.json', 'index.html']);
    });

    it('are none in a game that names none, whose worker is told nothing else than before', () => {
      const dir = game(loops);
      const { cache, versionPrefix, files, onDemand } = gameWorkerConfig(dir);
      expect(onDemand).toEqual([]);
      expect(files).toEqual(listBuildFiles(dir));
      expect(cache).toBe(`${versionPrefix}${buildHash(dir, files)}`);
    });

    it('are in the hash that names the cache', () => {
      const { cache } = gameWorkerConfig(naming(['assets/day-*.mp3']));
      expect(gameWorkerConfig(naming(['assets/day-*.mp3'])).cache).toBe(cache);
      const changed = naming(['assets/day-*.mp3'], { ...loops, 'assets/day-1.mp3': 'another day' });
      expect(gameWorkerConfig(changed).cache).not.toBe(cache);
    });

    it.each([
      ['no file', 'assets/dusk-*.mp3', 'fits no file of the build'],
      ['only a part of a name', 'assets/day', 'fits no file of the build'],
      ['a file in another folder', '*-1.mp3', 'fits no file of the build'],
      ['a name with another letter for the dot', 'assets/day-1.mp', 'fits no file of the build'],
      ['the entry', 'index.*', 'fits index.html'],
      ['a script', 'assets/*', 'fits assets/index-1.js'],
      ['a script of another kind', 'assets/a.mjs', 'fits assets/a.mjs'],
      ['a style', 'assets/index-1.css', 'fits assets/index-1.css'],
    ])('fail the build when a name fits %s', (_what, name, why) => {
      const dir = naming([name], {
        'assets/day-1.mp3': 'day',
        'assets/day-1xmp': 'day',
        ...(name.endsWith('.mjs') ? { 'assets/a.mjs': '' } : {}),
        ...(name.endsWith('.css') ? { 'assets/index-1.css': '' } : {}),
      });
      expect(() => writeGameWorker(dir)).toThrow(`game.json: onDemand names "${name}", which ${why}`);
      const said = vi.spyOn(console, 'error').mockImplementation(() => {});
      expect(main([dir])).toBe(1);
      expect(said.mock.calls.join()).toContain(name);
    });
  });

  it('writes sw.js, whose configuration reads back, and rewrites its own sw.js', () => {
    const dir = game();
    const config = writeGameWorker(dir);
    const source = readFileSync(join(dir, 'sw.js'), 'utf8');
    expect(source.startsWith(`${WORKER_MARK}\n`)).toBe(true);
    expect(readGameWorkerConfig(source)).toEqual(config);
    expect(config.files).toEqual(['assets/index-1.js', 'game.json', 'index.html']);
    expect(config.entry).toBe('index.html');
    expect(writeGameWorker(dir)).toEqual(config);
  });

  it('holds no absolute URL, so the build stays self-contained', () => {
    expect(renderGameWorker(gameWorkerConfig(game()))).not.toMatch(/https?:\/\//);
  });

  it('refuses a sw.js it did not write, and a folder without game.json', () => {
    expect(() => writeGameWorker(game({ 'sw.js': 'self.oninstall = () => {};' }))).toThrow(/not written by/);
    expect(() => writeGameWorker(built({ 'index.html': '' }))).toThrow(/no game\.json/);
  });

  it('the written worker runs: it listens to install, activate and fetch on its global scope', () => {
    const listened: string[] = [];
    const self = {
      location: { href: 'https://game-hello.example/0.1.0/sw.js' },
      caches: {},
      fetch: () => {},
      addEventListener: (type: string) => listened.push(type),
    };
    runInNewContext(renderGameWorker(gameWorkerConfig(game())), { self, URL, Set });
    expect(listened).toEqual(['install', 'activate', 'fetch']);
  });

  it('the command line: one folder, exit 0; anything else, a usage line and exit 2', () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(main([game()])).toBe(0);
    expect(main([])).toBe(2);
    expect(main(['--help'])).toBe(2);
    expect(main([built({})])).toBe(1);
  });
});
