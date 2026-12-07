import { createRoute, z } from '@hono/zod-openapi';
import { HTTPException } from 'hono/http-exception';
import { describe, expect, it } from 'vitest';
import { createHttpApp, createRouter } from '../src/platform/http.ts';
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
