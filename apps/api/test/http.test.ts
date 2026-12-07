import { createRoute, z } from '@hono/zod-openapi';
import { HTTPException } from 'hono/http-exception';
import { describe, expect, it } from 'vitest';
import {
  type BodyLimitOverride,
  bodyLimitFor,
  createHttpApp,
  createRouter,
  DEFAULT_BODY_LIMIT_BYTES,
  readHostCookie,
  requireSameOrigin,
  setHostCookie,
} from '../src/platform/http.ts';
import { silentLogger } from './support/silent-logger.ts';

const echo = createRoute({
  method: 'post',
  path: '/echo',
  request: { body: { content: { 'application/json': { schema: z.object({ n: z.number() }) } } } },
  responses: { 200: { description: 'ok', content: { 'application/json': { schema: z.object({ n: z.number() }) } } } },
});

function app() {
  const router = createRouter().openapi(echo, (c) => c.json(c.req.valid('json'), 200));
  router.get('/conflict', () => {
    throw new HTTPException(409, { message: 'device_full' });
  });
  router.get('/free-text', () => {
    throw new HTTPException(400, { message: 'Malformed JSON in request body' });
  });
  router.get('/unavailable', () => {
    throw new HTTPException(503, { message: 'maintenance' });
  });
  router.get('/crash', () => {
    throw new Error('secret detail');
  });
  const http = createHttpApp(silentLogger);
  http.route('/', router);
  return http;
}

async function call(path: string, init?: RequestInit) {
  const response = await app().request(path, init);
  return { status: response.status, body: await response.json() };
}

describe('JSON errors', () => {
  it('serves the routes under /api', async () => {
    const init = { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"n":1}' };
    expect(await call('/api/echo', init)).toEqual({ status: 200, body: { n: 1 } });
    expect(await call('/echo', init)).toEqual({ status: 404, body: { error: 'not_found' } });
  });

  it('answers a request that fails the schema with 400 invalid_request', async () => {
    const init = { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"n":"one"}' };
    expect(await call('/api/echo', init)).toEqual({ status: 400, body: { error: 'invalid_request' } });
  });

  it('passes a snake_case HTTPException message through as the code', async () => {
    expect(await call('/api/conflict')).toEqual({ status: 409, body: { error: 'device_full' } });
  });

  it('replaces free text by the generic code of the status', async () => {
    expect(await call('/api/free-text')).toEqual({ status: 400, body: { error: 'invalid_request' } });
    expect(await call('/api/unavailable')).toEqual({ status: 503, body: { error: 'internal' } });
  });

  it('answers an unexpected error with 500 internal and no detail', async () => {
    expect(await call('/api/crash')).toEqual({ status: 500, body: { error: 'internal' } });
  });
});

describe('request-body limit', () => {
  function limitedApp(overrides: BodyLimitOverride[] = []) {
    let parsed = 0;
    const router = createRouter();
    router.post('/small', async (c) => {
      parsed += 1;
      return c.json({ size: JSON.stringify(await c.req.json()).length }, 200);
    });
    router.post('/big/upload', async (c) => {
      parsed += 1;
      return c.json({ size: (await c.req.text()).length }, 200);
    });
    const http = createHttpApp(silentLogger, { bodyLimitOverrides: overrides });
    http.route('/', router);
    return { http, parsed: () => parsed };
  }

  const json = (bytes: number) => JSON.stringify({ x: 'a'.repeat(bytes - 8) });

  it('answers 413 too_large before the handler reads a body over 16 KiB', async () => {
    const { http, parsed } = limitedApp();
    const headers = { 'content-type': 'application/json' };
    const ok = await http.request('/api/small', { method: 'POST', headers, body: json(DEFAULT_BODY_LIMIT_BYTES) });
    expect(ok.status).toBe(200);
    expect(parsed()).toBe(1);

    // Announced by Content-Length, and streamed without one.
    const body = json(DEFAULT_BODY_LIMIT_BYTES + 1);
    const announced = await http.request('/api/small', {
      method: 'POST',
      headers: { ...headers, 'content-length': String(body.length) },
      body,
    });
    expect(announced.status).toBe(413);
    expect(await announced.json()).toEqual({ error: 'too_large' });
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(body));
        controller.close();
      },
    });
    const streamed = await http.request('/api/small', { method: 'POST', headers, body: stream, duplex: 'half' });
    expect(streamed.status).toBe(413);
    expect(parsed()).toBe(1);
  });

  it('lets a path prefix raise the limit, longest prefix first', async () => {
    const { http, parsed } = limitedApp([
      { pathPrefix: '/api/big/', maxBytes: 64 * 1024 },
      { pathPrefix: '/api/big/upload', maxBytes: 32 * 1024 },
    ]);
    const send = (path: string, bytes: number) =>
      http.request(path, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: 'a'.repeat(bytes) });
    expect((await send('/api/big/upload', 32 * 1024)).status).toBe(200);
    expect((await send('/api/big/upload', 32 * 1024 + 1)).status).toBe(413);
    expect((await send('/api/small', 16 * 1024 + 1)).status).toBe(413);
    expect(parsed()).toBe(1);
    expect(bodyLimitFor('/api/big/other', [{ pathPrefix: '/api/big/', maxBytes: 99 }])).toBe(99);
    expect(bodyLimitFor('/api/other', [{ pathPrefix: '/api/big/', maxBytes: 99 }])).toBe(DEFAULT_BODY_LIMIT_BYTES);
  });
});

describe('requireSameOrigin', () => {
  const ORIGIN = 'https://toheplay.localhost:8443';
  function guarded() {
    const router = createRouter();
    router.use('*', requireSameOrigin(ORIGIN));
    router.post('/change', (c) => c.json({ ok: true }, 200));
    router.get('/read', (c) => c.json({ ok: true }, 200));
    const http = createHttpApp(silentLogger);
    http.route('/', router);
    return http;
  }

  async function post(headers: Record<string, string>) {
    const response = await guarded().request('/api/change', { method: 'POST', headers, body: '{}' });
    return { status: response.status, body: await response.json() };
  }

  it('lets a same-origin JSON POST through, and a GET without any header', async () => {
    const json = { 'content-type': 'application/json', origin: ORIGIN };
    expect((await post(json)).status).toBe(200);
    expect((await post({ ...json, 'sec-fetch-site': 'same-origin' })).status).toBe(200);
    expect((await post({ ...json, 'content-type': 'Application/JSON; charset=utf-8' })).status).toBe(200);
    expect((await guarded().request('/api/read')).status).toBe(200);
  });

  it.each([
    [{ origin: ORIGIN }],
    [{ 'content-type': 'text/plain', origin: ORIGIN }],
    [{ 'content-type': 'multipart/form-data; boundary=x', origin: ORIGIN }],
    [{ 'content-type': 'application/json' }],
    [{ 'content-type': 'application/json', origin: 'https://toheplay.localhost' }],
    [{ 'content-type': 'application/json', origin: 'http://toheplay.localhost:8443' }],
    [{ 'content-type': 'application/json', origin: ORIGIN, 'sec-fetch-site': 'cross-site' }],
    [{ 'content-type': 'application/json', origin: ORIGIN, 'sec-fetch-site': 'same-site' }],
  ])('refuses %j with 403 forbidden', async (headers) => {
    expect(await post(headers)).toEqual({ status: 403, body: { error: 'forbidden' } });
  });

  it('ignores the Host header', async () => {
    const headers = { 'content-type': 'application/json', origin: 'https://evil.example', host: 'evil.example' };
    expect((await post(headers)).status).toBe(403);
  });
});

describe('setHostCookie', () => {
  it('sets __Host-, Secure, Path=/, HttpOnly, SameSite=Lax and the Max-Age, and no Domain', async () => {
    const router = createRouter();
    router.get('/cookie', (c) => {
      setHostCookie(c, 'tohe_test', 'v', 60);
      return c.json({ value: readHostCookie(c, 'tohe_test') ?? null }, 200);
    });
    const http = createHttpApp(silentLogger);
    http.route('/', router);
    const response = await http.request('/api/cookie', {
      headers: { cookie: '__Host-tohe_test=old; tohe_test=plain' },
    });
    expect(response.headers.getSetCookie()).toEqual([
      '__Host-tohe_test=v; Max-Age=60; Path=/; HttpOnly; Secure; SameSite=Lax',
    ]);
    expect(await response.json()).toEqual({ value: 'old' });
  });
});
