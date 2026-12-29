// The free models: where they are from is written down, and the file a phone loads is what the tool makes of them.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import credits from '../assets/credits.json' with { type: 'json' };
import { BAKED, bake } from '../tools/bake.ts';

const SOURCES = fileURLToPath(new URL('../assets/source/', import.meta.url));
const sha256 = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');

describe('where the models are from', () => {
  it('is written down for every file, and each file is the one that was read', () => {
    const files = readdirSync(SOURCES, { recursive: true, encoding: 'utf8' })
      .map((name) => name.replaceAll('\\', '/'))
      .filter((name) => statSync(`${SOURCES}${name}`).isFile());
    const found = Object.fromEntries(files.map((name) => [name, sha256(`${SOURCES}${name}`)]));
    const known = Object.fromEntries(
      credits.flatMap(({ folder, files }) => Object.entries(files).map(([name, hash]) => [`${folder}/${name}`, hash])),
    );
    expect(found).toEqual(known);
  });

  it('is a page, an author and a licence that lets us', () => {
    for (const { page, author, licence, read, folder, files } of credits) {
      expect(page).toMatch(/^https:/);
      expect(author).not.toBe('');
      expect(licence, folder).toBe('CC0-1.0');
      expect(read).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(Object.keys(files), 'the licence as it came').toContain('LICENSE.txt');
    }
  });
});

describe('the baked file', () => {
  it('is what the tool makes of the pack, to the byte', async () => {
    const { file } = await bake();
    // After changing a piece or the tool: `pnpm --filter @toheplay/game-hex-defense bake`.
    expect(createHash('sha256').update(file).digest('hex')).toBe(sha256(BAKED));
  });

  it('is within what a phone may load for models', () => {
    expect(gzipSync(readFileSync(BAKED)).length).toBeLessThan(500_000);
  });
});
