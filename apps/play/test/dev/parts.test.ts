// What the dev form knows of its worktree and of what is out of date (dev/place.ts, stamp.ts, part.ts).
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { createServer, type RequestListener } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { isGone, planOf } from '../../dev/databases.ts';
import { dropNote, fillNote, type Note, takeNote, WHO, whoRuns } from '../../dev/note.ts';
import { Part } from '../../dev/part.ts';
import { databaseOf, hostOf, nameOf } from '../../dev/place.ts';
import { contentOf, stampOf, stampOfFiles } from '../../dev/stamp.ts';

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

describe('the databases of all worktrees', () => {
  const kept = [
    { name: 'postgres', folder: 'default administrative connection database' },
    { name: 'toheplay', folder: '/gone/x' },
    { name: 'tohe_dev_towers', folder: '/here/towers' },
    { name: 'tohe_dev_old', folder: '/gone/old' },
    { name: 'tohe_dev_unknown', folder: null },
    { name: 'tohe_dev_by_hand', folder: 'mine, keep it' },
  ];
  const plan = (name: string, folder: string) => planOf(kept, name, folder, (one) => one.startsWith('/gone/'));

  it('only one of this tool goes, and only when its folder is known to be gone', () => {
    expect(plan('towers', '/here/towers')).toEqual({ drop: ['tohe_dev_old'], name: 'towers' });
    expect(isGone(folder)).toBe(false);
    expect(isGone(join(folder, 'none'))).toBe(true);
  });

  it('two folders of one name get two', () => {
    const { name } = plan('towers', '/there/towers');
    expect(name).toMatch(/^towers-[0-9a-f]{6}$/);
    expect(plan('towers', '/there/towers').name).toBe(name);
    // One that goes, one without an owner and one that is not there yet are free.
    for (const free of ['old', 'unknown', 'new']) expect(plan(free, '/there/towers').name).toBe(free);
  });
});

describe('the note of a running form', () => {
  const file = join(folder, 'dev.json');
  const servers: ReturnType<typeof createServer>[] = [];
  const write = (note: Note) => writeFileSync(file, JSON.stringify(note));
  /** Something that listens; a form says there which pid it has. */
  async function listening(answer: RequestListener): Promise<number> {
    const server = createServer(answer);
    servers.push(server);
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    return (server.address() as AddressInfo).port;
  }
  const formOf =
    (pid: number): RequestListener =>
    ({ url }, response) =>
      response.writeHead(url === WHO ? 200 : 404).end(`${pid}\n`);
  // No process has it: the highest there can be is 2^22.
  const NOBODY = 2 ** 22 + 1;

  afterEach(() => {
    for (const server of servers.splice(0)) server.close().closeAllConnections();
    rmSync(file, { force: true });
  });

  it('counts only while the form at its port says that it has its pid', async () => {
    const { pid } = process;
    expect(await whoRuns(file)).toBeUndefined();
    const port = await listening(formOf(pid));
    write({ pid, port });
    expect(await whoRuns(file)).toEqual({ pid, port });
    write({ pid: NOBODY, port });
    expect(await whoRuns(file)).toBeUndefined();
  });

  it('means nobody when its pid went to another program', async () => {
    const { pid } = process;
    // The port is another's too: another form, some other server, nobody at all.
    for (const answer of [formOf(pid + 1), (_: unknown, response: { end(): void }) => response.end()]) {
      write({ pid, port: await listening(answer as RequestListener) });
      expect(await whoRuns(file)).toBeUndefined();
    }
    const port = await listening(formOf(pid));
    servers.pop()?.close();
    write({ pid, port });
    expect(await whoRuns(file)).toBeUndefined();
  });

  it('is no guess when nothing is answered', async () => {
    write({ pid: process.pid, port: await listening(() => {}) });
    await expect(whoRuns(file, 50)).rejects.toThrow('does not answer');
  });

  it('is taken by one of those who start at once, and the others hear who', async () => {
    const mine = { pid: process.pid, port: await listening(formOf(process.pid)) };
    expect(await takeNote(mine, file)).toEqual(mine);
    // The parent lives as well, and is no form.
    const other = { pid: process.ppid, port: mine.port + 1 };
    expect(await takeNote(other, file)).toEqual(mine);
    dropNote(other.pid, file);
    expect(existsSync(file)).toBe(true);
    dropNote(mine.pid, file);
    expect(existsSync(file)).toBe(false);
  });

  it('is taken over from one that was killed', async () => {
    const mine = { pid: process.pid, port: 1 };
    write({ pid: NOBODY, port: 1 });
    expect(await takeNote(mine, file)).toEqual(mine);
    writeFileSync(file, 'half a no');
    expect(await takeNote(mine, file)).toEqual(mine);
  });

  it('is filled only by whose it is', async () => {
    const where = { name: 'x', play: 'http://x', link: 'http://y', databaseUrl: 'z' };
    const mine = { pid: process.pid, port: 1 };
    await takeNote(mine, file);
    fillNote(mine, where, file);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ ...mine, ...where });
    write({ pid: process.ppid, port: 1 });
    expect(() => fillNote(mine, where, file)).toThrow('another');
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

  it('by content is the old one again when a change is taken back', () => {
    const file = at('client/other.ts');
    const first = contentOf(at());
    writeFileSync(file, 'y');
    expect(contentOf(at())).not.toBe(first);
    writeFileSync(file, 'x');
    expect(contentOf(at())).toBe(first);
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

  it('that failed is tried again when somebody says so, and one that stands is not', async () => {
    const { at, part, end } = held();
    const again = async () => {
      part.retry();
      const asked = part.fresh();
      end();
      await asked;
      return at.builds;
    };
    at.files = 'a!';
    expect(await again()).toBe(1);
    await part.fresh();
    expect(at.builds).toBe(1);
    expect(await again()).toBe(2);
    at.files = 'a';
    expect(await again()).toBe(3);
    expect(await again()).toBe(3);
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
