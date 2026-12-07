// The HTTP app: an OpenAPIHono under /api whose every error is JSON, `{"error": "<code>"}`, the shape the identity
// spec uses (docs/architecture/identity.md). A handler signals a client error by throwing
// `new HTTPException(status, { message: '<code>' })`; a message that is not a snake_case code is replaced by the
// status's generic code, so no free text reaches a client.
import { OpenAPIHono } from '@hono/zod-openapi';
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
  413: 'too_large',
  429: 'try_later',
};

const ERROR_CODE = /^[a-z][a-z0-9_]*$/;

function genericCode(status: number): string {
  return GENERIC_CODES[status] ?? (status >= 500 ? 'internal' : 'error');
}

// A router for a group of routes (the platform's, or a module's routes.ts), mounted with `app.route()`. Always create
// routers here: a request that fails a route's Zod schema then answers 400 {"error":"invalid_request"} everywhere.
export function createRouter(): OpenAPIHono {
  return new OpenAPIHono({
    defaultHook: (result, c) => {
      if (!result.success) return c.json({ error: 'invalid_request' }, 400);
    },
  });
}

// The app: routers are mounted on it, under /api. Fetch through this object, which carries the error handlers.
export function createHttpApp(logger: Logger): HttpApp {
  const app = createRouter().basePath('/api');

  app.notFound((c) => c.json({ error: 'not_found' }, 404));

  app.onError((error, c) => {
    const status = (error instanceof HTTPException ? error.status : 500) as ContentfulStatusCode;
    if (status >= 500) {
      logger.error({ err: error, method: c.req.method, path: c.req.path }, 'http: server error');
      return c.json({ error: genericCode(status) }, status);
    }
    return c.json({ error: ERROR_CODE.test(error.message) ? error.message : genericCode(status) }, status);
  });

  return app;
}
