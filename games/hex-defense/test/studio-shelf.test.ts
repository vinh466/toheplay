// The Studio's shelf and the small server in front of it: every level is written back as the same file, what is wrong is
// refused, and nobody but the Studio's own page may write. All of it on copies in a temporary folder.
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FILES } from '../content/files.ts';
import { RULES, readLevel } from '../rules/level.ts';
import type { Cells } from '../sketch/draw.ts';
import { check } from '../studio/draft/check.ts';
import { type Document, fileOf, open, type SketchData, startFrom, unfinishedOf } from '../studio/draft/document.ts';
import { GAMES, isWonAsItIs, readTried } from '../studio/draft/finished.ts';
import { LONGEST_ID } from '../studio/draft/limits.ts';
import { hashOf } from '../studio/work/seal.ts';
import { listOf, readOrder } from '../tools/list.ts';
import { shelfAt } from '../tools/shelf.ts';
import { type Studio, serveStudio } from '../tools/studio.ts';
import { tidy } from '../tools/tidy.ts';
import { unwonIn } from '../tools/unwon.ts';
import { sketches } from './sketches.ts';

const content = fileURLToPath(new URL('../content/', import.meta.url));
const read = (path: string) => readFileSync(path, 'utf8');

let folder = '';
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'thu-thanh-shelf-'));
  cpSync(content, folder, { recursive: true });
});
afterEach(() => {
  rmSync(folder, { recursive: true, force: true });
});

const wins = { weak: 20, ordinary: 40, good: 50 };
/** A level that is finished, as the page would send it. */
async function finished(document: Document, cells = check(document).cells as Cells) {
  const hash = await hashOf(fileOf(document, cells, undefined));
  return { ...fileOf(document, cells, { hash, rules: RULES, games: GAMES, wins, won: true }), hash };
}
const fresh = (id: string) =>
  startFrom(id, sketches().find(({ name }) => name === 'dao-nho.json')?.draft as unknown as SketchData);

describe('the levels in the repository', () => {
  it('are all in the list that is generated from their order', () => {
    const order = readOrder(read(join(content, 'order.json')));
    expect(read(join(content, 'files.ts')), 'run: pnpm --filter @toheplay/game-hex-defense run list').toBe(
      listOf(order),
    );
    expect(order.map((id) => `${id}.json`).sort()).toEqual(readdirSync(join(content, 'levels')).sort());
    expect(FILES.map(({ id }) => id)).toEqual(order);
    for (const bad of ['{}', '[]', '["../x"]', '["a","a"]']) expect(() => readOrder(bad)).toThrow();
  });

  it('are written by the formatter as they lie there, and so are the lands and the levels of the tests', () => {
    const folders = ['content/levels/', 'test/sketches/', 'test/levels/'];
    const all = folders.flatMap((path) =>
      readdirSync(new URL(`../${path}`, import.meta.url)).map((name) => path + name),
    );
    expect(all.length).toBeGreaterThan(17);
    for (const path of all) {
      const text = read(fileURLToPath(new URL(`../${path}`, import.meta.url)));
      expect(tidy(path, JSON.stringify(JSON.parse(text))), path).toBe(text);
    }
  });

  it('have a proof that reads, if they have one, on the cells of their sketch', () => {
    // Not that it is of the level as it is now: a new strength or new rules must not stop everybody until a person has
    // won all levels again. Those are named by the lab and by the Studio (tools/unwon.ts).
    for (const { id, file } of shelfAt(content).levels()) {
      const { draft } = file as { draft?: Record<string, unknown> };
      if (draft && 'tried' in draft) expect(readTried(draft.tried), id).toBeDefined();
      const opened = open(file);
      if ('trouble' in opened) throw new Error(`${id}: ${opened.trouble}`);
      expect(opened.cells, id).toEqual(check(opened.document).cells);
    }
  });

  it('are named when nobody has won them as they are now', async () => {
    const shelf = shelfAt(folder);
    // Whatever the game has by now; the first level is from before the Studio.
    const before = unwonIn(folder);
    expect(before).toContain('first');
    const file = await finished(fresh('ho-moi'));
    shelf.put('ho-moi', file, undefined);
    expect(unwonIn(folder)).toEqual(before);
    const path = join(folder, 'levels', 'ho-moi.json');
    const { draft, play, ...head } = JSON.parse(read(path));
    for (const other of [
      // As `balance --write` leaves it: another strength, and sealed again.
      { ...head, hash: 'b'.repeat(64), play: { ...play, strength: 7 }, draft },
      { ...head, play, draft: { ...draft, tried: { ...draft.tried, rules: RULES - 1 } } },
      { ...head, play, draft: { ...draft, tried: { ...draft.tried, won: false } } },
    ]) {
      writeFileSync(path, JSON.stringify(other));
      expect(unwonIn(folder)).toEqual([...before, 'ho-moi']);
    }
  });

  it('go through the Studio and back to the shelf without a changed byte', async () => {
    const shelf = shelfAt(folder);
    for (const { id, file, version } of shelf.levels()) {
      const before = read(join(folder, 'levels', `${id}.json`));
      const opened = open(file);
      if ('trouble' in opened || !opened.cells) throw new Error(id);
      const { document, cells, tried } = opened;
      const hash = await hashOf(fileOf(document, cells, undefined));
      const again = { ...fileOf(document, cells, tried), hash };
      const answer = shelf.put(id, again, version);
      // One that was not won as it is now is not taken; the text is what is asked here.
      if (!isWonAsItIs(file)) expect(answer).toEqual({ refused: 'not-finished' });
      else expect(answer).toEqual({ version });
      expect(tidy(`content/levels/${id}.json`, JSON.stringify(again))).toBe(before);
      expect(read(join(folder, 'levels', `${id}.json`))).toBe(before);

      // With the proof, the file is the same but for that, and then it is written as often as one likes.
      const proven = await finished(document, cells);
      const put = shelf.put(id, proven, version);
      if ('refused' in put) throw new Error(put.refused);
      const text = read(join(folder, 'levels', `${id}.json`));
      const { tried: _tried, ...draft } = JSON.parse(text).draft;
      expect({ ...JSON.parse(text), draft }).toEqual({ ...(file as object), draft: { ...document.sketch } });
      expect(shelf.put(id, JSON.parse(text), put.version)).toEqual(put);
      expect(read(join(folder, 'levels', `${id}.json`))).toBe(text);
      expect(readTried(JSON.parse(text).draft.tried)?.wins).toEqual(wins);
    }
    expect(readdirSync(join(folder, 'levels')).filter((name) => name.endsWith('.tmp'))).toEqual([]);
  });
});

describe('the shelf', () => {
  it('takes a new level, puts it at the end of the order, and the list names it', async () => {
    const shelf = shelfAt(folder);
    const answer = shelf.put('ho-moi', await finished(fresh('ho-moi')), undefined);
    expect(answer).toHaveProperty('version');
    expect(JSON.parse(read(join(folder, 'order.json')))).toEqual([...FILES.map(({ id }) => id), 'ho-moi']);
    expect(read(join(folder, 'files.ts'))).toBe(listOf([...FILES.map(({ id }) => id), 'ho-moi']));
    // As the game itself loads them: the list is code, and the level in it reads.
    const list = await loaded(folder);
    expect(list.map(({ id }) => id)).toEqual([...FILES.map(({ id }) => id), 'ho-moi']);
    expect(list.map((file) => readLevel(file).faults)).toEqual(list.map(() => undefined));
    expect(shelf.levels().map(({ id }) => id)).toContain('ho-moi');
  });

  it('writes nothing while the order cannot be read, and shows a file that is broken among the others', async () => {
    const shelf = shelfAt(folder);
    const file = await finished(fresh('ho-moi'));
    const order = read(join(folder, 'order.json'));
    writeFileSync(join(folder, 'order.json'), '["first",]');
    expect(() => shelf.put('ho-moi', file, undefined)).toThrow();
    expect(readdirSync(join(folder, 'levels'))).toEqual(readdirSync(join(content, 'levels')));
    writeFileSync(join(folder, 'order.json'), order);
    expect(shelf.put('ho-moi', file, undefined), 'mended, it is as if nothing had been').toHaveProperty('version');
    writeFileSync(join(folder, 'levels', 'ho-moi.json'), '{"format":');
    expect(shelf.levels().map(({ id, file: its }) => [id, its === null])).toContainEqual(['ho-moi', true]);
    expect(shelf.levels()).toHaveLength(FILES.length + 1);
  });

  it('takes no name that is too long for a file', async () => {
    const shelf = shelfAt(folder);
    const [longest, longer] = ['a'.repeat(LONGEST_ID), 'a'.repeat(LONGEST_ID + 1)];
    const cells = check(fresh('ho-moi')).cells;
    expect(shelf.put(longer, await finished(fresh(longer), cells), undefined)).toEqual({ refused: 'bad-id' });
    expect(shelf.put(longest, await finished(fresh(longest), cells), undefined)).toHaveProperty('version');
  });

  it('refuses what is not whole, not finished, or not what it says it is', async () => {
    const shelf = shelfAt(folder);
    const file = await finished(fresh('ho-moi'));
    const refused = (id: string, sent: unknown, opened?: string) => {
      const answer = shelf.put(id, sent, opened);
      return 'refused' in answer ? answer.refused : 'taken';
    };
    expect(refused('other', file)).toBe('bad-id');
    for (const id of ['../ho-moi', 'levels/ho-moi', 'Ho', '', '.', 'ho-moi.json', 'ho-moi\n', 'a--b']) {
      expect(refused(id, { ...file, id }), JSON.stringify(id)).toBe('bad-id');
    }
    for (const sent of [null, 7, {}, { ...file, play: {} }]) expect(refused('ho-moi', sent)).toBe('not-sound');
    expect(refused('ho-moi', unfinishedOf(fresh('ho-moi'), undefined, undefined))).toBe('not-sound');
    expect(refused('ho-moi', { ...file, hash: 'a'.repeat(64) })).toBe('other-hash');
    const { draft } = file;
    expect(refused('ho-moi', { ...file, draft: { ...draft, seed: draft.seed + 1 } })).toBe('other-cells');
    expect(refused('ho-moi', { ...file, draft: undefined })).toBe('other-cells');
    const { tried: _tried, ...untried } = draft as typeof draft & { tried: unknown };
    expect(refused('ho-moi', { ...file, draft: untried })).toBe('not-finished');
    expect(refused('ho-moi', file, 'a version')).toBe('changed');
    expect(readdirSync(join(folder, 'levels'))).toEqual(readdirSync(join(content, 'levels')));
    expect(refused('ho-moi', file)).toBe('taken');
    expect(refused('ho-moi', file), 'a new level where there is one').toBe('changed');
  });

  it('writes over nobody else, and follows no link out of its folder', async () => {
    const shelf = shelfAt(folder);
    const file = await finished(fresh('ho-moi'));
    const put = shelf.put('ho-moi', file, undefined);
    if ('refused' in put) throw new Error(put.refused);
    const path = join(folder, 'levels', 'ho-moi.json');
    writeFileSync(path, `${read(path)}\n`);
    expect(shelf.put('ho-moi', file, put.version)).toEqual({ refused: 'changed' });
    const outside = join(folder, 'outside.json');
    writeFileSync(outside, '{}');
    symlinkSync(outside, join(folder, 'levels', 'link.json'));
    const other = await finished(fresh('link'));
    expect(() => shelf.put('link', other, undefined)).toThrow('no plain file');
    expect(read(outside)).toBe('{}');
  });
});

describe('the server', () => {
  let studio: Studio;
  let host = '';
  beforeEach(async () => {
    const bytes = Buffer.from('<p>');
    studio = await serveStudio(new Map([['/', { type: 'text/html', bytes }]]), shelfAt(folder), 0);
    host = new URL(studio.address).host;
  });
  afterEach(() => studio.close());

  /** A request as any program may send it: `fetch` would set some of these itself. */
  const send = (method: string, path: string, headers: Record<string, string> = {}, body = '') =>
    new Promise<{ status: number; text: string; location?: string | undefined }>((resolve, reject) => {
      const { port } = new URL(studio.address);
      const sent = request({ host: '127.0.0.1', port, method, path, headers: { host, ...headers } }, (answer) => {
        const parts: Buffer[] = [];
        answer.on('data', (part) => parts.push(part));
        answer.on('end', () =>
          resolve({
            status: answer.statusCode ?? 0,
            text: Buffer.concat(parts).toString(),
            location: answer.headers.location,
          }),
        );
      });
      sent.on('error', reject);
      sent.end(body);
    });
  const own = () => ({ origin: `http://${host}`, 'content-type': 'application/json' });

  it('gives the page and the shelf, and no other file', async () => {
    expect((await send('GET', '/')).text).toBe('<p>');
    const { levels, starts } = JSON.parse((await send('GET', '/shelf')).text);
    expect(levels.map(({ id }: { id: string }) => id)).toEqual(FILES.map(({ id }) => id));
    // What is a level by now is no start any more.
    expect(starts).toHaveLength(sketches().filter(({ name }) => !FILES.some(({ id }) => `${id}.json` === name)).length);
    for (const path of ['/../package.json', '/%2e%2e/package.json', '/levels/first', '/levels']) {
      expect((await send('GET', path)).status, path).toBe(404);
    }
  });

  it('writes for its own page', async () => {
    const file = await finished(fresh('ho-moi'));
    const answer = await send('PUT', '/levels/ho-moi', own(), JSON.stringify({ file, opened: null }));
    expect(answer.status).toBe(200);
    expect(JSON.parse(read(join(folder, 'levels', 'ho-moi.json'))).hash).toBe(file.hash);
    const again = await send('PUT', '/levels/ho-moi', own(), JSON.stringify({ file, opened: null }));
    expect([again.status, JSON.parse(again.text)]).toEqual([409, { refused: 'changed' }]);
  });

  it('refuses another name, another page, another kind of body and too much of it', async () => {
    const body = JSON.stringify({ file: await finished(fresh('ho-moi')), opened: null });
    const status = async (method: string, path: string, headers: Record<string, string>, sent = body) =>
      (await send(method, path, headers, sent)).status;
    expect(await status('GET', '/shelf', { host: 'evil.example' })).toBe(403);
    expect(await status('PUT', '/levels/ho-moi', { ...own(), host: 'evil.example' })).toBe(403);
    expect(await status('PUT', '/levels/ho-moi', { ...own(), origin: 'http://evil.example' })).toBe(403);
    expect(await status('PUT', '/levels/ho-moi', { 'content-type': 'application/json' }), 'no origin').toBe(403);
    // What a form or a simple request of another page can send without being asked first.
    expect(await status('PUT', '/levels/ho-moi', { ...own(), 'content-type': 'text/plain' })).toBe(415);
    expect(await status('POST', '/levels/ho-moi', own())).toBe(405);
    expect(await status('PUT', '/levels/..%2Fho-moi', own())).toBe(422);
    expect(await status('PUT', '/levels/ho-moi', own(), '{')).toBe(400);
    expect(await status('PUT', '/levels/ho-moi', own(), 'null')).toBe(400);
    expect(await status('PUT', '/levels/ho-moi', own(), `"${'x'.repeat(1_000_001)}"`)).toBe(413);
    expect(readdirSync(join(folder, 'levels'))).toEqual(readdirSync(join(content, 'levels')));
  });

  it('has one address, for a browser keeps drafts for each alone', async () => {
    const { port } = new URL(studio.address);
    const answer = await send('GET', '/', { host: `127.0.0.1:${port}` });
    expect([answer.status, answer.location]).toEqual([302, studio.address]);
  });
});

/** The list of a folder, loaded as code. */
async function loaded(from: string): Promise<readonly { readonly id: string }[]> {
  // Vite would look for it in the project; Node loads it from where it is.
  const { FILES: list } = await import(/* @vite-ignore */ join(from, 'files.ts'));
  return list;
}
