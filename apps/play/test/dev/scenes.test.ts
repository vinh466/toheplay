// Scenes: the files, how a player gets one, and that the games still take up those this repository keeps (dev/scenes/).
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { repoRoot } from '../../dev/place.ts';
import { giveSave, readScene, whyNotGiven } from '../../dev/player/scenes.ts';
import { isKnown, scenesOf } from '../../dev/scenes/of.ts';

const gamesDir = join(repoRoot, 'games');
const namesIn = (folder: string) => readdirSync(folder).map((name) => name.replace(/\.json$/, ''));

describe('the scenes of hex-defense', () => {
  const folder = join(gamesDir, 'hex-defense/scenes');

  it('are taken up by the game as it is now', async () => {
    const { whyNot } = await scenesOf('hex-defense');
    for (const name of namesIn(folder)) {
      const save = JSON.parse(readFileSync(join(folder, `${name}.json`), 'utf8'));
      expect(whyNot(save), `${name}; make them anew: node apps/play/dev/scenes/make.ts hex-defense`).toBeUndefined();
    }
  });

  it('have each something that makes it, so none is lost when the rules change', async () => {
    const { MOMENTS } = await scenesOf('hex-defense');
    expect(namesIn(folder).sort()).toEqual(Object.keys(MOMENTS).sort());
  });

  it('are refused when they are of other rules', async () => {
    const { whyNot } = await scenesOf('hex-defense');
    const save = JSON.parse(readFileSync(join(folder, 'giua-dot.json'), 'utf8'));
    expect(whyNot({ ...save, rules: -1 })).toContain('other rules');
    expect(whyNot(undefined)).toBeDefined();
  });
});

it('a folder of scenes holds saves and no code', () => {
  for (const game of readdirSync(gamesDir)) {
    const all = readdirSync(join(gamesDir, game));
    if (all.includes('scenes'))
      expect(readdirSync(join(gamesDir, game, 'scenes')).filter((name) => !name.endsWith('.json'))).toEqual([]);
  }
  expect(isKnown('../place')).toBe(false);
});

describe('a scene that is not there', () => {
  const root = mkdtempSync(join(tmpdir(), 'toheplay-dev-test-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it('says which there are', () => {
    expect(() => readScene({ root, game: 'cards', scene: 'x' })).toThrow('has none yet');
    mkdirSync(join(root, 'games/cards/scenes'), { recursive: true });
    writeFileSync(join(root, 'games/cards/scenes/end.json'), '{"a":1}');
    expect(() => readScene({ root, game: 'cards', scene: 'x' })).toThrow('there are: end');
    expect(readScene({ root, game: 'cards', scene: 'end' })).toEqual({ a: 1 });
  });
});

it('a scene the hub did not give the game is told, whatever it gave', () => {
  expect(whyNotGiven({ b: [1], a: { c: 2 } }, { a: { c: 2 }, b: [1] })).toBeUndefined();
  expect(whyNotGiven(undefined, { a: 1 })).toContain('nobody heard');
  expect(whyNotGiven(null, { a: 1 })).toContain('with no save');
  expect(whyNotGiven({ a: 2 }, { a: 1 })).toContain('with another save');
});

describe('a player is given a save', () => {
  /** A server of saves with one game on it; the first `rivals` pushes come too late. */
  async function giveTo(revision: number | null, rivals: number) {
    const pushed: unknown[] = [];
    let at = revision;
    const server = createServer(async (request, response) => {
      let body = '';
      for await (const piece of request) body += piece;
      if (request.method === 'GET')
        return response.end(JSON.stringify({ saves: at === null ? [] : [{ gameId: 'cards', revision: at }] }));
      pushed.push(JSON.parse(body));
      if (pushed.length > rivals) return response.end('{}');
      at = (at ?? 0) + 1;
      return response.writeHead(409).end('{}');
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const origin = `http://x.localhost:${(server.address() as AddressInfo).port}`;
    try {
      await giveSave(origin, 'c=1', 'p', 'cards', { a: 1 });
    } finally {
      server.close().closeAllConnections();
    }
    return pushed;
  }

  it('on top of what the server has', async () => {
    expect(await giveTo(null, 0)).toEqual([{ baseRevision: null, data: { a: 1 } }]);
    expect(await giveTo(7, 0)).toEqual([{ baseRevision: 7, data: { a: 1 } }]);
  });

  it('again when another device was faster, but not for ever', async () => {
    expect(await giveTo(7, 1)).toEqual([
      { baseRevision: 7, data: { a: 1 } },
      { baseRevision: 8, data: { a: 1 } },
    ]);
    await expect(giveTo(7, 99)).rejects.toThrow('409');
  });
});
