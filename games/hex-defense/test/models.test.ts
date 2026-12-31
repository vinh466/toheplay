// The free models: where they are from is written down, and the file a phone loads is what the tool makes of them.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { Box3, type BufferGeometry, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import credits from '../assets/credits.json' with { type: 'json' };
import type { Monster } from '../client/scene/monsters.ts';
import type { EnemyKind } from '../content/units.ts';
import { BAKED, bake } from '../tools/bake.ts';
import { bakeMonster, monsterFile } from '../tools/bake-monsters.ts';
import { MONSTERS, type MonsterSource } from '../tools/monsters.ts';
import { monsters } from './drawing.ts';

/** Those with a file of their own. */
const KINDS = Object.keys(MONSTERS) as EnemyKind[];

const SOURCES = fileURLToPath(new URL('../assets/source/', import.meta.url));
const sha256 = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');

interface Credit {
  readonly folder: string;
  readonly page: string;
  readonly author: string;
  readonly licence: string;
  readonly read: string;
  readonly files: Readonly<Record<string, string>>;
  /** False for what is too large to keep here: whoever bakes fetches it, and the tool looks at its fingerprint. */
  readonly kept?: false;
  /** The page that names the licence of each file, where none came with them. */
  readonly stated?: Readonly<Record<string, string>>;
}

describe('where models and music are from', () => {
  it('is written down for every file, and each file is the one that was read', () => {
    const files = readdirSync(SOURCES, { recursive: true, encoding: 'utf8' })
      .map((name) => name.replaceAll('\\', '/'))
      .filter((name) => statSync(`${SOURCES}${name}`).isFile());
    const found = Object.fromEntries(files.map((name) => [name, sha256(`${SOURCES}${name}`)]));
    const known = Object.fromEntries(
      (credits as readonly Credit[])
        .filter(({ kept }) => kept !== false)
        .flatMap(({ folder, files }) => Object.entries(files).map(([name, hash]) => [`${folder}/${name}`, hash])),
    );
    expect(found).toEqual(known);
  });

  it('is a page, an author and a licence that lets us', () => {
    for (const { page, author, licence, read, folder, files, stated } of credits as readonly Credit[]) {
      expect(page).toMatch(/^https:/);
      expect(author).not.toBe('');
      expect(licence, folder).toBe('CC0-1.0');
      expect(read).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      // As it came with the files; or each file has a page of its own that says it.
      if (!stated) expect(Object.keys(files), folder).toContain('LICENSE.txt');
      else expect(Object.keys(stated), folder).toEqual(Object.keys(files));
      for (const where of Object.values(stated ?? {})) expect(where).toMatch(/^https:/);
    }
  });
});

describe('the baked file', () => {
  it('is what the tool makes of the pack, to the byte', async () => {
    const { file } = await bake();
    // After changing a piece or the tool: `pnpm --filter @toheplay/game-hex-defense bake`.
    expect(createHash('sha256').update(file).digest('hex')).toBe(sha256(BAKED));
  });

  it('is within what a phone may load for models, with every enemy', () => {
    const files = [BAKED, ...KINDS.map(monsterFile)].map((path) => gzipSync(readFileSync(path)).length);
    expect(files.reduce((sum, size) => sum + size)).toBeLessThan(500_000);
  });
});

describe('the monsters', () => {
  it.each(KINDS)('%s is what the tool makes of the pack, to the byte, within its triangles', async (kind) => {
    const { file, triangles, off } = await bakeMonster(kind);
    expect(createHash('sha256').update(file).digest('hex')).toBe(sha256(monsterFile(kind)));
    const [, near, far] = triangles;
    expect(near).toBeLessThanOrEqual(1000);
    expect(far).toBeLessThanOrEqual(320);
    // A place where three bones meet follows two. At 25 px this is less than two dots.
    expect(off).toBeLessThan(0.15);
  });

  it.each(KINDS)('%s is as wide and as high as it says, and stands on the ground at every moment', (kind) => {
    const { near, walk, top } = monsters[kind];
    const { reach } = MONSTERS[kind] as MonsterSource;
    const all = { low: 9, high: -9, side: 0 };
    for (let moment = 0; moment < walk.count; moment++) {
      const { min, max } = boxAt(monsters[kind], near, moment);
      all.low = Math.min(all.low, min.y);
      all.high = Math.max(all.high, max.y);
      all.side = Math.max(all.side, max.x, -min.x);
      expect(min.y, `${kind} at ${moment}`).toBeGreaterThan(-0.05);
    }
    expect(all.low).toBeLessThan(0.05);
    expect(all.side).toBeGreaterThan(reach * 0.9);
    expect(all.side).toBeLessThan(reach * 1.1);
    expect(top).toBeGreaterThan(all.high * 0.8);
    expect(top).toBeLessThan(all.high * 1.1);
  });

  it('the brute goes as far as its feet push the ground back, so they do not slide', () => {
    const { near, walk, stride } = monsters.brute;
    const at = [...Array(walk.count + 1).keys()].map((moment) => cornersAt(monsters.brute, near, walk.from + moment));
    // The corners that stay on the ground from one moment to the next, and how far back they go meanwhile.
    const pushes = at.slice(1).flatMap((next, moment) =>
      next.flatMap((after, i) => {
        const before = at[moment]?.[i] as Vector3;
        return Math.max(before.y, after.y) < 0.07 ? [before.z - after.z] : [];
      }),
    );
    const middle = pushes.toSorted((a, b) => a - b)[pushes.length >> 1] ?? 0;
    expect((middle * walk.count) / stride).toBeGreaterThan(0.75);
    expect((middle * walk.count) / stride).toBeLessThan(1.25);
  });

  it.each(KINDS)('%s has its near shape first and then its far one, each whole', (kind) => {
    const shape = monsters[kind].shape();
    const order = Array.from(shape.getIndex()?.array ?? []);
    const { near } = monsters[kind];
    for (const part of [order.slice(0, near), order.slice(near)]) {
      // A shape with no large hole: what it encloses is about what the other does.
      expect(volumeOf(shape, part) / volumeOf(shape, order.slice(0, near))).toBeGreaterThan(0.75);
      expect(volumeOf(shape, part)).toBeGreaterThan(0.5);
    }
  });
});

const boxAt = (monster: Monster, near: number, moment: number) =>
  new Box3().setFromPoints(cornersAt(monster, near, moment));

/** The corners of the near shape at a moment of the table, moved as the graphics card moves them (scene/materials.ts). */
function cornersAt({ shape, moves }: Monster, near: number, moment: number): Vector3[] {
  const body = shape();
  const { data, width } = moves().image as { data: Float32Array; width: number };
  const [place, bones] = [body.getAttribute('position'), body.getAttribute('bones')];
  const at = new Vector3();
  return [...new Set(Array.from(body.getIndex()?.array ?? []).slice(0, near))].map((corner) => {
    at.fromBufferAttribute(place, corner);
    const share = bones.getZ(corner) / 255;
    const lineOf = (bone: number, line: number) => {
      const from = ((bone * 3 + line) * width + moment) * 4;
      const [x = 0, y = 0, z = 0, w = 0] = data.subarray(from, from + 4);
      return x * at.x + y * at.y + z * at.z + w;
    };
    const [x = 0, y = 0, z = 0] = [0, 1, 2].map(
      (line) => lineOf(bones.getX(corner), line) * share + lineOf(bones.getY(corner), line) * (1 - share),
    );
    return new Vector3(x, y, z);
  });
}

function volumeOf(shape: BufferGeometry, corners: readonly number[]): number {
  const place = shape.getAttribute('position');
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  let six = 0;
  for (let i = 0; i < corners.length; i += 3) {
    for (const [k, each] of [a, b, c].entries()) each.fromBufferAttribute(place, corners[i + k] as number);
    six += a.dot(b.cross(c));
  }
  return six / 6;
}
