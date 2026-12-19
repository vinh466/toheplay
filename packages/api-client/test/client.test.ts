import { afterEach, describe, expect, it, vi } from 'vitest';
import { type ApiClient, createApiClient, pushBody, REQUEST_TIMEOUT_MS } from '../src/client.ts';

interface Sent {
  readonly url: string;
  readonly init: RequestInit;
}

function fakeFetch(answer: (sent: Sent) => Response | Promise<Response>) {
  const sent: Sent[] = [];
  const fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const call = { url: String(url), init: init ?? {} };
    sent.push(call);
    return answer(call);
  });
  return { sent, fetch: fetch as unknown as typeof globalThis.fetch };
}

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });

afterEach(() => {
  vi.useRealTimers();
});

describe('createApiClient', () => {
  it('sends every POST body as a string, with Content-Type and same-origin credentials (save sync §3.1, check 2)', async () => {
    const { sent, fetch } = fakeFetch(() => json(200, { revision: 1, updatedAt: '2026-12-14T00:00:00.000Z' }));
    const api = createApiClient({ fetch });
    const calls: ((client: ApiClient) => Promise<unknown>)[] = [
      (c) => c.startSignIn(),
      (c) => c.finishSignIn({ query: 'code=x&state=y', invite: { code: 'c', username: 'mai' } }),
      (c) => c.checkUsername({ code: 'c', username: 'mai' }),
      (c) => c.deleteMe({ username: 'mai' }),
      (c) => c.signOut(),
      (c) => c.pushSave('p', 'hello', pushBody(null, { taps: 1 })),
    ];
    for (const call of calls) await call(api);
    expect(sent).toHaveLength(calls.length);
    for (const { init } of sent) {
      expect(init.method).toBe('POST');
      expect(typeof init.body).toBe('string');
      expect(init.credentials).toBe('same-origin');
      expect(init.headers).toEqual({ 'Content-Type': 'application/json' });
      expect(init.keepalive).toBeUndefined();
    }
    expect(sent.map((s) => s.url)).toEqual([
      '/api/identity/sign-in/start',
      '/api/identity/sign-in/finish',
      '/api/identity/usernames/check',
      '/api/identity/me/delete',
      '/api/identity/me/sign-out',
      '/api/saves/p/hello',
    ]);
    expect(sent[0]?.init.body).toBe('{}');
    expect(sent[4]?.init.body).toBe('{}');
  });

  it('sends a push body exactly as given, and keepalive when asked', async () => {
    const { sent, fetch } = fakeFetch(() => json(200, { revision: 2, updatedAt: 'x' }));
    const api = createApiClient({ fetch, baseUrl: 'https://players.example' });
    const body = pushBody(1, { b: 1, a: [1, '\u0000'] });
    expect(body).toBe('{"baseRevision":1,"data":{"b":1,"a":[1,"\\u0000"]}}');
    const result = await api.pushSave('p 1', 'hello', body, { keepalive: true });
    expect(result).toEqual({ ok: true, status: 200, body: { revision: 2, updatedAt: 'x' } });
    expect(sent[0]?.url).toBe('https://players.example/api/saves/p%201/hello');
    expect(sent[0]?.init.body).toBe(body);
    expect(sent[0]?.init.keepalive).toBe(true);
  });

  it('sends a GET with no body and no Content-Type', async () => {
    const { sent, fetch } = fakeFetch(() => json(200, { saves: [] }));
    const result = await createApiClient({ fetch }).listSaves('p');
    expect(result).toEqual({ ok: true, status: 200, body: { saves: [] } });
    expect(sent[0]?.init).toMatchObject({ method: 'GET', credentials: 'same-origin' });
    expect(sent[0]?.init.body).toBeUndefined();
    expect(sent[0]?.init.headers).toBeUndefined();
  });

  it('answers a 204 with no body', async () => {
    const { fetch } = fakeFetch(() => new Response(null, { status: 204 }));
    expect(await createApiClient({ fetch }).deleteMe({ username: 'mai' })).toEqual({
      ok: true,
      status: 204,
      body: undefined,
    });
  });

  it('returns errors as values: the code, the body, and the wait of a 429', async () => {
    const answers = [
      json(409, { error: 'conflict', revision: 4, updatedAt: 'x' }),
      json(429, { error: 'try_later', retryAfter: 37 }, { 'Retry-After': '37' }),
      new Response('Bad Gateway', { status: 502 }),
      new Response('', { status: 503, headers: { 'Retry-After': '5' } }),
    ];
    const { fetch } = fakeFetch(() => answers.shift() as Response);
    const api = createApiClient({ fetch });
    expect(await api.pushSave('p', 'hello', '{}')).toEqual({
      ok: false,
      status: 409,
      error: 'conflict',
      retryAfter: undefined,
      body: { error: 'conflict', revision: 4, updatedAt: 'x' },
    });
    expect(await api.pushSave('p', 'hello', '{}')).toMatchObject({ ok: false, status: 429, retryAfter: 37 });
    expect(await api.getMe()).toEqual({
      ok: false,
      status: 502,
      error: 'http_502',
      retryAfter: undefined,
      body: undefined,
    });
    expect(await api.getMe()).toMatchObject({ ok: false, status: 503, error: 'http_503', retryAfter: 5 });
  });

  it('returns a network error as status 0, never throws', async () => {
    const { fetch } = fakeFetch(() => Promise.reject(new TypeError('Failed to fetch')));
    expect(await createApiClient({ fetch }).getMe()).toEqual({
      ok: false,
      status: 0,
      error: 'network',
      retryAfter: undefined,
      body: undefined,
    });
  });

  it('refuses a 2xx whose body is not JSON', async () => {
    const { fetch } = fakeFetch(() => new Response('<html>', { status: 200 }));
    expect(await createApiClient({ fetch }).getMe()).toMatchObject({
      ok: false,
      status: 200,
      error: 'invalid_response',
    });
  });

  it('times out after 10 s and aborts the request', async () => {
    vi.useFakeTimers();
    let signal: AbortSignal | undefined;
    const { fetch } = fakeFetch(
      ({ init }) =>
        new Promise<Response>((_resolve, reject) => {
          signal = init.signal ?? undefined;
          init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        }),
    );
    const pending = createApiClient({ fetch }).getSave('p', 'hello');
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS - 1);
    expect(signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(signal?.aborted).toBe(true);
    expect(await pending).toMatchObject({ ok: false, status: 0, error: 'timeout' });
  });
});
