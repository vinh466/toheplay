// node --test scripts/uat-proof.test.ts
import assert from 'node:assert/strict';
import { createServer, type RequestListener } from 'node:http';
import type { AddressInfo } from 'node:net';
import { type TestContext, test } from 'node:test';
import { pagesOf, prove } from './uat-proof.ts';

const release = {
  commit: 'abc123abc123',
  games: [{ id: 'cards', version: '0.1.0', entry: 'index.html', saveBytes: undefined }],
  gameHeaders: { 'X-Content-Type-Options': 'nosniff' },
};

/** A door that answers right; `faults` answers in its place where it wants to. */
async function door(t: TestContext, faults: RequestListener = () => {}): Promise<number> {
  const server = createServer((request, response) => {
    faults(request, response);
    if (response.writableEnded) return;
    const host = request.headers.host ?? '';
    const at = `http://${host.slice(host.indexOf('uat.'))}`;
    if (host.startsWith('localhost')) {
      response.writeHead(302, { location: `http://uat.toheplay.localhost:${host.split(':')[1]}/` }).end();
    } else if (host.startsWith('idp.')) response.end(JSON.stringify({ issuer: `http://${host}/tohe` }));
    else if (host.startsWith('game-')) response.writeHead(200, release.gameHeaders).end();
    else {
      const origin = at.replace('//', '//game-cards.');
      response.writeHead(200, { 'content-security-policy': `frame-src ${origin}; worker-src 'self'` }).end();
    }
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => server.close());
  return (server.address() as AddressInfo).port;
}

test('a stack that stands has nothing wrong', async (t) => {
  const port = await door(t);
  assert.deepEqual(await prove(port, pagesOf(release, port), 0), []);
});

test('each fault is told by the page it is on', async (t) => {
  const port = await door(t, (request, response) => {
    if (request.url === '/api/health/ready') response.writeHead(503).end();
    if (request.url === '/play/') response.writeHead(200, { 'content-security-policy': "frame-src 'none';" }).end();
    if (request.url === '/0.1.0/index.html') response.writeHead(200).end();
    if (request.headers.host?.startsWith('idp.')) response.end('{"issuer":"http://elsewhere/tohe"}');
  });
  assert.deepEqual(await prove(port, pagesOf(release, port), 0), [
    'the API answers 503',
    'the hub does not frame every game',
    'the page of cards has a wrong X-Content-Type-Options: undefined',
    'the sign-in provider has another name',
  ]);
});

test('a page that comes a little later is waited for', async (t) => {
  let asked = 0;
  const port = await door(t, (request, response) => {
    if (request.url === '/api/health/ready' && asked++ < 2) response.writeHead(502).end();
  });
  assert.deepEqual(await prove(port, pagesOf(release, port), 5), []);
  assert.equal(asked, 3);
});

test('a door that is shut is a fault of every page, not a crash', async () => {
  const problems = await prove(1, pagesOf(release, 1), 0);
  assert.equal(problems.length, 5);
  assert.match(problems[0] ?? '', /^the API .*ECONNREFUSED/);
});
