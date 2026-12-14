// The HTTP app: an OpenAPIHono under /api whose every error is JSON, `{"error": "<code>"}`, the shape the identity
// spec uses (docs/architecture/identity.md). A handler signals a client error by throwing
// `new HTTPException(status, { message: '<code>' })`; a message that is not a snake_case code is replaced by the
// status's generic code, so no free text reaches a client.
import { OpenAPIHono } from '@hono/zod-openapi';
import type { Context, Env, MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { getCookie, setCookie } from 'hono/cookie';
import { HTTPException } from 'hono/http-exception';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { Logger } from './logger.ts';

export type HttpApp = OpenAPIHono;

const GENERIC_CODES: Partial<Record<number, string>> = {
  400: 'invalid_request',
  401: 'unauthorized',
  403: 'forbidden',
  404: 'not_found',
  405: 'method_not_allowed',
  409: 'conflict',
  411: 'length_required',
  413: 'too_large',
  429: 'try_later',
};

const ERROR_CODE = /^[a-z][a-z0-9_]*$/;

function genericCode(status: number): string {
  return GENERIC_CODES[status] ?? (status >= 500 ? 'internal' : 'error');
}

// A router for a group of routes (the platform's, or a module's routes.ts), mounted with `app.route()`. Always create
// routers here: a request that fails a route's Zod schema then answers 400 {"error":"invalid_request"} everywhere.
// `E` types the context variables a module's route middleware sets (`c.set`, `c.var`).
export function createRouter<E extends Env = Env>(): OpenAPIHono<E> {
  return new OpenAPIHono<E>({
    defaultHook: (result, c) => {
      if (!result.success) return c.json({ error: 'invalid_request' }, 400);
    },
  });
}

// The request-body limit, applied to every request before anything reads its body `[A]`. A larger body answers
// 413 {"error":"too_large"} without being parsed.
export const DEFAULT_BODY_LIMIT_BYTES = 16 * 1024;

// A route that needs larger bodies (K11's saves) raises the limit for the paths under a prefix. The global limit is
// the only one: a route-level bodyLimit could only lower it, because the global one has already capped the stream.
export interface BodyLimitOverride {
  // The full path prefix, `/api/...`. The longest matching prefix wins.
  readonly pathPrefix: string;
  readonly maxBytes: number;
  // A request with a body method (anything but GET, HEAD and OPTIONS) must carry `Content-Length`, without
  // `Transfer-Encoding`; otherwise 411 {"error":"length_required"}, before any byte of the body is read. So the limit
  // is checked on the header alone, and a large limit never makes the server buffer a stream it may refuse.
  readonly requireContentLength?: boolean;
}

export interface HttpAppOptions {
  // The exact Origin every state-changing request must carry (TOHE_PLAYERS_ORIGIN; identity §5.3).
  readonly allowedOrigin: string;
  readonly bodyLimitOverrides?: readonly BodyLimitOverride[];
}

function overrideFor(path: string, overrides: readonly BodyLimitOverride[]): BodyLimitOverride | undefined {
  let best: BodyLimitOverride | undefined;
  for (const override of overrides) {
    if (!path.startsWith(override.pathPrefix)) continue;
    if (best === undefined || override.pathPrefix.length > best.pathPrefix.length) best = override;
  }
  return best;
}

export function bodyLimitFor(path: string, overrides: readonly BodyLimitOverride[]): number {
  return overrideFor(path, overrides)?.maxBytes ?? DEFAULT_BODY_LIMIT_BYTES;
}

// The app: routers are mounted on it, under /api. Fetch through this object, which carries the error handlers.
// Every answer, under /api or not, errors included, carries `X-Robots-Tag: noindex` (ADR-0009, decision 1: the app is
// closed, and the edge is not ours to configure). Every request under /api, whatever router serves it, passes in this
// order: `Cache-Control: no-store` on its answer (API answers are per device and never cached), the CSRF and origin
// checks of identity §5.3 (state-changing methods only), then `Content-Length` where a route requires it, then the
// request-body limit.
export function createHttpApp(logger: Logger, options: HttpAppOptions): HttpApp {
  const root = createRouter();
  // On the router itself, before the base path, so it runs for every path, the ones outside /api too.
  root.use('*', async (c, next) => {
    await next();
    c.header('X-Robots-Tag', 'noindex');
  });
  const app = root.basePath('/api');
  const overrides = options.bodyLimitOverrides ?? [];
  app.use('*', async (c, next) => {
    await next();
    c.header('Cache-Control', 'no-store');
  });
  app.use('*', requireSameOrigin(options.allowedOrigin));
  const tooLarge = (c: Context) => c.json({ error: 'too_large' }, 413);
  const limits = new Map<number, MiddlewareHandler>();
  app.use('*', async (c, next) => {
    const override = overrideFor(c.req.path, overrides);
    const method = c.req.method;
    if (override?.requireContentLength === true && method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') {
      const headers = c.req.raw.headers;
      if (!headers.has('content-length') || headers.has('transfer-encoding')) {
        return c.json({ error: 'length_required' }, 411);
      }
    }
    const maxSize = override?.maxBytes ?? DEFAULT_BODY_LIMIT_BYTES;
    let limit = limits.get(maxSize);
    if (limit === undefined) {
      limit = bodyLimit({ maxSize, onError: tooLarge });
      limits.set(maxSize, limit);
    }
    return await limit(c, next);
  });

  app.notFound((c) => c.json({ error: 'not_found' }, 404));

  app.onError((error, c) => {
    if (isStatementTimeout(error)) {
      // The API pool's statement_timeout (platform/db.ts) cancelled a query: the database is busy, not the request
      // wrong. Fail closed like an unreachable rate-limit store.
      logger.warn({ err: error, method: c.req.method, path: c.req.path }, 'http: statement timed out');
      return c.json({ error: 'unavailable' }, 503);
    }
    if (isDeadlock(error)) {
      // PostgreSQL broke a lock cycle by failing this transaction: a retry may pass. Fail closed the same way.
      logger.warn({ err: error, method: c.req.method, path: c.req.path }, 'http: deadlock detected');
      return c.json({ error: 'unavailable' }, 503);
    }
    const status = (error instanceof HTTPException ? error.status : 500) as ContentfulStatusCode;
    if (status >= 500) {
      logger.error({ err: error, method: c.req.method, path: c.req.path }, 'http: server error');
      return c.json({ error: genericCode(status) }, status);
    }
    return c.json({ error: ERROR_CODE.test(error.message) ? error.message : genericCode(status) }, status);
  });

  return app;
}

// PostgreSQL's `query_canceled` (SQLSTATE 57014), which a statement_timeout raises, on the error or a cause of it.
const QUERY_CANCELED = '57014';
// PostgreSQL's `deadlock_detected` (SQLSTATE 40P01).
const DEADLOCK_DETECTED = '40P01';

function hasSqlState(error: unknown, state: string): boolean {
  for (let current = error, depth = 0; current instanceof Error && depth < 5; depth += 1) {
    if ((current as { code?: unknown }).code === state) return true;
    current = current.cause;
  }
  return false;
}

export function isStatementTimeout(error: unknown): boolean {
  return hasSqlState(error, QUERY_CANCELED);
}

export function isDeadlock(error: unknown): boolean {
  return hasSqlState(error, DEADLOCK_DETECTED);
}

// The CSRF and origin checks of identity §5.3, applied by createHttpApp to every request. GET, HEAD and OPTIONS
// pass (a GET never changes state, and no route answers a CORS preflight); any other method must carry
// `Content-Type: application/json`, an `Origin` equal to `allowedOrigin` (configured, never derived from Host), and,
// when present, `Sec-Fetch-Site: same-origin`. Otherwise 403 {"error":"forbidden"}.
export function requireSameOrigin(allowedOrigin: string): MiddlewareHandler {
  return async (c, next) => {
    const method = c.req.method;
    if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return next();
    const contentType = c.req.header('content-type') ?? '';
    const mediaType = contentType.split(';', 1)[0]?.trim().toLowerCase();
    const origin = c.req.header('origin');
    const fetchSite = c.req.header('sec-fetch-site');
    if (mediaType !== 'application/json' || origin !== allowedOrigin) return forbidden(c);
    if (fetchSite !== undefined && fetchSite !== 'same-origin') return forbidden(c);
    return next();
  };
}

function forbidden(c: Context) {
  return c.json({ error: 'forbidden' }, 403);
}

// Cookies of identity §5.2: always `__Host-` (so Secure, Path=/, no Domain), HttpOnly, SameSite=Lax. These three
// functions are the only way the API reads, sets or clears a cookie (test/cookies.int.test.ts fails if any other file
// imports hono/cookie), and there is no dev-only relaxation. `name` is given without its prefix.
export function setHostCookie(c: Context, name: string, value: string, maxAgeSeconds: number): void {
  setCookie(c, name, value, {
    prefix: 'host',
    path: '/',
    secure: true,
    httpOnly: true,
    sameSite: 'Lax',
    maxAge: maxAgeSeconds,
  });
}

// Tells the browser to drop the cookie: an empty value with Max-Age=0, under the same attributes.
export function clearHostCookie(c: Context, name: string): void {
  setHostCookie(c, name, '', 0);
}

// The value of the `__Host-` cookie `name`. A cookie of the same name without the prefix, which another host under the
// same domain could have set, is ignored (identity §5.2; ADR-0008 §6, condition 2).
export function readHostCookie(c: Context, name: string): string | undefined {
  return getCookie(c, name, 'host');
}
