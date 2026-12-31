// What the dev form answers, over HTTP, with builds and an API made up here (dev/door.ts, ask.ts).
import { createServer, get, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ask } from '../../dev/ask.ts';
import type { Files } from '../../dev/build.ts';
import { BUILD_HEADER, createDoor } from '../../dev/door.ts';
import type { SourceGame } from '../../dev/games.ts';
import { Part } from '../../dev/part.ts';

const filesOf = (files: Record<string, string>): Files =>
  new Map(Object.entries(files).map(([name, text]) => [name, Buffer.from(text)]));

/** What the sources are now. A test changes them, and the next page is made of it. */
const now = { hub: '', game: '', broken: '' };
let tries = 0;
beforeEach(() => Object.assign(now, { hub: 'one', game: 'one', broken: '' }));

const partOf = <T>(id: string, make: () => T) =>
  new Part<T>({
    id,
    stamp: () => JSON.stringify(now),
    make: async () => {
      tries += 1;
      if (now.broken === id) throw new Error(`${id}/main.ts:3 is broken`);
      return make();
    },
  });

let api: Server;
let door: Server;
let host: string;
const listen = (server: Server) => new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
const portOf = (server: Server) => (server.address() as AddressInfo).port;

beforeAll(async () => {
  api = createServer(async (request, response) => {
    let body = '';
    for await (const piece of request) body += piece;
    response
      .writeHead(201, { 'Set-Cookie': ['a=1', 'b=2'] })
      .end(`${request.method} ${request.url} for ${request.headers.host} ${request.headers.origin} ${body}`);
  });
  door = createServer();
  await Promise.all([listen(api), listen(door)]);
  host = `towers.toheplay.localhost:${portOf(door)}`;
  const hub = partOf('hub', () =>
    filesOf({ 'index.html': `<html><head><title>${now.hub}</title></head></html>`, [`assets/${now.hub}.js`]: now.hub }),
  );
  const game = partOf('cards', () => filesOf({ 'index.html': now.game, [`assets/${now.game}.js`]: now.game }));
  const apiPart = partOf('api', () => portOf(api));
  const manifest = { id: 'cards', version: '1.2.0', entry: 'index.html' } as SourceGame['manifest'];
  const fresh = (...parts: readonly (Part<unknown> | undefined)[]) =>
    Promise.all(parts.filter((part) => part !== undefined).map((part) => part.fresh()));
  door.on(
    'request',
    createDoor({
      host,
      work: {
        ...{ hub, api: apiPart, fresh },
        games: () => [{ folder: '/x', manifest }],
        game: (id) => (id === 'cards' ? game : undefined),
        at: (path, isAgain) => {
          if (isAgain) game.retry();
          return fresh(hub, path === '/play/cards' ? game : undefined);
        },
      },
      headers: (origins) => ({ 'Content-Security-Policy': `frame-src ${origins.join(' ')}` }),
      enter: async () => ({ path: '/play/auth?code=1', cookies: ['c=3; Path=/'] }),
      invite: async () => 'AAAAA-BBBBB-CCCCC-DDDDD',
    }),
  );
});
afterAll(() => {
  for (const server of [api, door]) server.close().closeAllConnections();
});

const play = (path: string) => ask(`http://${host}${path}`);
const game = (path: string) => ask(`http://game-cards.${host}${path}`);

/** What stands above an answer; `fetch` may not name another host than it asks. */
const headersOf = (name: string, path: string, more: Record<string, string> = {}) =>
  new Promise<IncomingHttpHeaders>((done, fail) => {
    const asked = { host: '127.0.0.1', port: portOf(door), path, headers: { host: name, ...more } };
    get(asked, (answer) => done({ ...answer.resume().headers, ':status': String(answer.statusCode) })).on(
      'error',
      fail,
    );
  });

describe('the hub', () => {
  it('is served at every address of its own, as it is now', async () => {
    const page = await play('/play/cards');
    expect(page.body).toContain('<title>one</title>');
    expect(page.body).toMatch(/<head><script src="\/__dev\/told\.js" data-build="[\w.]+"><\/script><title>/);
    now.hub = 'two';
    expect((await play('/play/')).body).toContain('<title>two</title>');
  });

  it('has the headers of prod, but nothing is kept, and a page says which build it is of', async () => {
    const page = await headersOf(host, '/play/');
    expect(page['content-security-policy']).toBe(`frame-src http://game-cards.${host}`);
    for (const path of ['/play/', '/play/assets/one.js', '/play/none.js'])
      expect((await headersOf(host, path))['cache-control'], path).toBe('no-store');
    const build = page[BUILD_HEADER.toLowerCase()];
    expect(build).toMatch(/^\w+\.\d+$/);
    now.hub = 'two';
    expect((await headersOf(host, '/play/'))[BUILD_HEADER.toLowerCase()]).not.toBe(build);
  });

  it('gives a page opened before a change its own files', async () => {
    await play('/play/');
    now.hub = 'two';
    await play('/play/');
    expect((await play('/play/assets/one.js')).body).toBe('one');
    expect((await play('/play/assets/two.js')).body).toBe('two');
    expect((await play('/play/assets/three.js')).status).toBe(404);
  });

  it('goes on as it last was while it is broken', async () => {
    await play('/play/');
    now.broken = 'hub';
    const page = await play('/play/');
    expect([page.status, page.body.includes('<title>')]).toEqual([200, true]);
  });
});

describe('a game', () => {
  it('stands on its own host under its version, with the headers of prod', async () => {
    const page = await headersOf(`game-cards.${host}`, '/1.2.0/index.html');
    // Only the hub of this form may frame it, as in prod (packages/game-kit/src/headers.ts).
    expect(page['content-security-policy']).toContain(`frame-ancestors http://${host}`);
    expect(page['cache-control']).toBe('no-store');
    expect((await game('/1.2.0/index.html')).body).toBe('one');
    expect((await game('/1.1.0/index.html')).status).toBe(404);
    expect((await ask(`http://game-other.${host}/1.2.0/index.html`)).status).toBe(404);
  });

  it('is built again when its page is asked for', async () => {
    await game('/1.2.0/index.html');
    now.game = 'two';
    expect((await game('/1.2.0/index.html')).body).toBe('two');
    expect((await game('/1.2.0/assets/one.js')).body).toBe('one');
  });
});

it('both workers remove themselves', async () => {
  for (const worker of [await play('/play/sw.js'), await game('/1.2.0/sw.js')]) {
    expect(worker.status).toBe(200);
    expect(worker.body).toContain('unregister()');
    expect(worker.body).toContain('caches.delete');
  }
});

describe('the API', () => {
  it('gets what the page sent, from the same origin, and its cookies come back', async () => {
    const answer = await ask(`http://${host}/api/saves/1?x=2`, { json: { a: 1 } });
    expect(answer.status).toBe(201);
    expect(answer.body).toBe(`POST /api/saves/1?x=2 for ${host} http://${host} {"a":1}`);
    expect(answer.cookies).toEqual(['a=1', 'b=2']);
  });
});

describe('what is the form’s own', () => {
  it('says what a page is made of, and what is broken', async () => {
    const at = async (path: string) => JSON.parse((await play(`/__dev/state?at=${path}`)).body);
    expect((await at('/play/')).map(({ id }: { id: string }) => id)).toEqual(['hub']);
    now.broken = 'cards';
    expect(await at('/play/cards')).toMatchObject([{ id: 'hub' }, { id: 'cards', error: 'cards/main.ts:3 is broken' }]);
  });

  it('tries again what failed, when it is asked to', async () => {
    now.broken = 'cards';
    await play('/__dev/state?at=/play/cards');
    const before = tries;
    await play('/__dev/state?at=/play/cards');
    expect(tries).toBe(before);
    await play('/__dev/state?at=/play/cards&again');
    expect(tries).toBe(before + 1);
  });

  it('is not for another site, but a person may come from one', async () => {
    const from = async (path: string, site: string, kind: string) =>
      Number((await headersOf(host, path, { 'sec-fetch-site': site, 'sec-fetch-dest': kind }))[':status']);
    for (const path of ['/__dev/state', '/__dev/told.js']) {
      expect(await from(path, 'cross-site', 'empty'), path).toBe(403);
      expect(await from(path, 'same-origin', 'empty'), path).toBe(200);
    }
    expect(await from('/__dev/enter', 'cross-site', 'iframe')).toBe(403);
    expect(await from('/__dev/enter', 'cross-site', 'document')).toBe(302);
  });

  it('signs a person in who comes by the short address', async () => {
    const short = await ask(`http://localhost:${portOf(door)}/`);
    expect([short.status, short.location]).toEqual([302, `http://${host}/__dev/enter`]);
    const enter = await play('/__dev/enter');
    expect([enter.status, enter.location, enter.cookies]).toEqual([302, '/play/auth?code=1', ['c=3; Path=/']]);
  });

  it('gives an invite only to who sends for one', async () => {
    expect((await play('/__dev/invite')).status).toBe(404);
    expect((await ask(`http://${host}/__dev/invite`, { json: {} })).body.trim()).toBe('AAAAA-BBBBB-CCCCC-DDDDD');
  });
});

it('no other host is answered', async () => {
  expect((await ask(`http://evil.example:${portOf(door)}/play/`)).status).toBe(421);
});
