// What the dev form knows of its worktree and of what is out of date (dev/place.ts, stamp.ts, part.ts).
import { mkdirSync, mkdtempSync, renameSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { Part } from '../../dev/part.ts';
import { databaseOf, hostOf, nameOf, readRunning } from '../../dev/place.ts';
import { stampOf, stampOfFiles } from '../../dev/stamp.ts';

const folder = mkdtempSync(join(tmpdir(), 'toheplay-dev-test-'));
afterAll(() => rmSync(folder, { recursive: true, force: true }));

describe('the name of a worktree', () => {
  it('fits a host and a database', () => {
    expect(nameOf('/home/someone/Tò He.Play_2')).toBe('t-he-play-2');
    expect(hostOf('towers', 7701)).toBe('towers.toheplay.localhost:7701');
    expect(databaseOf('dev-form')).toBe('tohe_dev_dev_form');
  });

  it('is never one that means something else', () => {
    for (const name of ['uat', 'game-hello', '---']) expect(nameOf(`/x/${name}`)).toMatch(/^wt/);
  });

  it('stays short, and two long ones that begin alike stay two', () => {
    const [one, two] = ['one', 'two'].map((end) => nameOf(`/x/${'long-'.repeat(12)}${end}`));
    expect(one).not.toBe(two);
    for (const name of [one, two]) expect(name).toMatch(/^[a-z0-9-]{1,40}$/);
  });
});

describe('the note of a running form', () => {
  const file = join(folder, 'dev.json');
  it('counts only while its process runs', () => {
    expect(readRunning(file)).toBeUndefined();
    writeFileSync(file, JSON.stringify({ pid: process.pid, name: 'x' }));
    expect(readRunning(file)?.name).toBe('x');
    // No process has it: the highest there can be is 2^22.
    writeFileSync(file, JSON.stringify({ pid: 2 ** 22 + 1, name: 'x' }));
    expect(readRunning(file)).toBeUndefined();
  });
});

describe('the stamp of a folder', () => {
  const at = (...path: string[]) => join(folder, 'game', ...path);
  const write = (path: string, seconds: number) => {
    writeFileSync(path, 'x');
    utimesSync(path, seconds, seconds);
  };
  mkdirSync(at('client'), { recursive: true });
  mkdirSync(at('test'));
  mkdirSync(at('client/dist'));
  write(at('client/main.ts'), 1000);

  it('is another one after each change of a source, and after no other', () => {
    const stamp = () => stampOf(at(), ['test']);
    const first = stamp();
    write(at('test/a.test.ts'), 1000);
    write(at('client/dist/main.js'), 1000);
    expect(stamp()).toBe(first);

    write(at('client/main.ts'), 2000);
    const changed = stamp();
    expect(changed).not.toBe(first);
    renameSync(at('client/main.ts'), at('client/other.ts'));
    const renamed = stamp();
    expect(renamed).not.toBe(changed);
    write(at('client/more.ts'), 1000);
    expect(stamp()).not.toBe(renamed);
  });

  it('counts a single file that is not there', () => {
    const files = [at('game.json')];
    const without = stampOfFiles(files);
    write(at('game.json'), 1000);
    expect(stampOfFiles(files)).not.toBe(without);
  });
});

describe('a part', () => {
  /** One whose files and builds the test holds in its hands. */
  function held() {
    const at = { files: 'a', builds: 0, ends: [] as (() => void)[] };
    const part = new Part<string>({
      id: 'game',
      stamp: () => at.files,
      make: async () => {
        at.builds += 1;
        const { files } = at;
        await new Promise<void>((end) => at.ends.push(end));
        if (files.includes('!')) throw new Error(`cannot read ${files}`);
        return files;
      },
    });
    return { at, part, end: () => at.ends.shift()?.() };
  }

  it('is built once for all who ask, and again only after a change', async () => {
    const { at, part, end } = held();
    const asked = [part.fresh(), part.fresh()];
    end();
    const [one, two] = await Promise.all(asked);
    expect(one).toEqual(two);
    expect(at.builds).toBe(1);
    await part.fresh();
    expect(at.builds).toBe(1);

    at.files = 'b';
    const again = part.fresh();
    end();
    expect((await again).build).not.toBe(one?.build);
    expect(part.made).toEqual(['b', 'a']);
  });

  it('never gives what was begun before the last change', async () => {
    const { at, part, end } = held();
    const asked = part.fresh();
    at.files = 'b';
    end();
    await expect.poll(() => at.ends.length).toBe(1);
    end();
    await asked;
    expect(part.made[0]).toBe('b');
  });

  it('keeps the last good build and says why the newest does not stand', async () => {
    const { at, part, end } = held();
    const first = part.fresh();
    end();
    const { build } = await first;
    at.files = 'b!';
    const broken = part.fresh();
    end();
    expect(await broken).toEqual({ id: 'game', build, error: 'cannot read b!' });
    expect(part.made).toEqual(['a']);

    at.files = 'c';
    const mended = part.fresh();
    end();
    expect((await mended).error).toBeUndefined();
  });

  it('keeps a few builds and not all', async () => {
    const { at, part, end } = held();
    for (const files of 'abcdefgh') {
      at.files = files;
      const asked = part.fresh();
      end();
      await asked;
    }
    expect(part.made).toEqual(['h', 'g', 'f', 'e', 'd']);
  });
});
