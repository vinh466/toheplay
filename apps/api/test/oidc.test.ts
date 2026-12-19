import { describe, expect, it } from 'vitest';
import { isUnreachable } from '../src/modules/identity/oidc.ts';

// The shape of openid-client 6.9.1's ClientError (build/index.js, errorHandler): a name, a `code`, and a `cause`.
function clientError(code: string, cause?: unknown): Error {
  const error = new Error('provider', { cause }) as Error & { code: string };
  error.name = 'ClientError';
  error.code = code;
  return error;
}

describe('oidc', () => {
  it('maps a timeout, an abort, a failed fetch and a 5xx of the provider to unavailable, and a refusal to failed', () => {
    expect(isUnreachable(clientError('OAUTH_TIMEOUT'))).toBe(true);
    expect(isUnreachable(clientError('OAUTH_ABORT'))).toBe(true);
    expect(isUnreachable(new TypeError('fetch failed', { cause: new Error('ECONNREFUSED') }))).toBe(true);
    expect(isUnreachable(clientError('OAUTH_RESPONSE_IS_NOT_CONFORM', new Response('<html>', { status: 502 })))).toBe(
      true,
    );
    expect(isUnreachable(clientError('OAUTH_RESPONSE_IS_NOT_JSON', new Response('<html>', { status: 503 })))).toBe(
      true,
    );
    expect(isUnreachable(Object.assign(new Error('server_error'), { status: 500 }))).toBe(true);

    expect(isUnreachable(clientError('OAUTH_RESPONSE_IS_NOT_CONFORM', new Response('{}', { status: 400 })))).toBe(
      false,
    );
    expect(isUnreachable(clientError('OAUTH_JWT_CLAIM_COMPARISON_FAILED'))).toBe(false);
    expect(isUnreachable(Object.assign(new Error('invalid_grant'), { status: 400 }))).toBe(false);
    expect(isUnreachable(new TypeError('not a fetch failure'))).toBe(false);
    expect(isUnreachable('a string')).toBe(false);
  });
});
