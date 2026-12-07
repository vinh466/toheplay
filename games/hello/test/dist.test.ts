// Builds hello with its own vite.config.ts into a temporary folder (so it never races `turbo run build` over dist/)
// and checks the folder is self-contained: index.html and game.json are there, and nothing points outside it.
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { manifestSchema } from '@toheplay/contract';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const configFile = fileURLToPath(new URL('../vite.config.ts', import.meta.url));
let outDir = '';
let files: string[] = [];

function listFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(outDir, join(entry.parentPath, entry.name)));
}

beforeAll(async () => {
  outDir = mkdtempSync(join(tmpdir(), 'toheplay-hello-dist-'));
  await build({ configFile, logLevel: 'silent', build: { outDir, emptyOutDir: true } });
  files = listFiles(outDir);
}, 60_000);

afterAll(() => {
  if (outDir) rmSync(outDir, { recursive: true, force: true });
});

describe('the built hello', () => {
  it('holds index.html and a valid game.json', () => {
    expect(files).toContain('index.html');
    expect(files).toContain('game.json');
    const manifest = manifestSchema.parse(JSON.parse(readFileSync(join(outDir, 'game.json'), 'utf8')));
    expect(files).toContain(manifest.entry);
  });

  it('holds no absolute http: or https: URL in any file', () => {
    const offenders = files.filter((file) => /https?:\/\//i.test(readFileSync(join(outDir, file), 'latin1')));
    expect(offenders).toEqual([]);
  });

  it('refers to its files by relative URLs only', () => {
    const html = readFileSync(join(outDir, 'index.html'), 'utf8');
    const urls = [...html.matchAll(/\s(?:src|href)="([^"]*)"/g)].map((m) => m[1] ?? '');
    expect(urls.length).toBeGreaterThan(0);
    for (const url of urls) {
      expect(url, url).toMatch(/^\.\//);
      expect(files, url).toContain(url.slice(2));
    }
  });

  it('has no inline script', () => {
    const html = readFileSync(join(outDir, 'index.html'), 'utf8');
    for (const tag of html.matchAll(/<script\b[^>]*>/g)) expect(tag[0]).toMatch(/\ssrc="/);
  });
});
