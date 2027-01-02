// A thin typed `fetch` wrapper over the generated types (ADR-0006; packet K5b, B3), with only the operations M0 calls.
// - Bodies are strings, never streams, so the browser always sends `Content-Length` (save sync §3.1, check 2: `411`).
// - `credentials: 'same-origin'`, and `Content-Type: application/json` on every `POST` (identity §5.3).
// - Each request times out after `REQUEST_TIMEOUT_MS`, the body read included.
// - Every outcome is a value: a typed success, or a failure with the status (0 without an answer), the error code and
//   the wait a `429` asks for. Nothing throws.
import type { Operations, Schemas } from './generated.ts';

/** How long a request may take, its answer's body included `[A]`. */
export const REQUEST_TIMEOUT_MS = 10_000;

export type OperationKey = keyof Operations;
type Responses<K extends OperationKey> = Operations[K]['responses'];
type SuccessStatus<K extends OperationKey> = Extract<keyof Responses<K>, 200 | 201 | 204>;

/** A `2xx` the document names, with its body. */
export type Success<K extends OperationKey> = {
  [S in SuccessStatus<K>]: { readonly ok: true; readonly status: S; readonly body: Responses<K>[S] };
}[SuccessStatus<K>];

/** Anything else. */
export interface Failure {
  readonly ok: false;
  /** The HTTP status, or 0 when no answer came (`error` is then `network` or `timeout`). */
  readonly status: number;
  /** The answer's `error` code; `network`, `timeout`, or `http_<status>` when the answer had none. */
  readonly error: string;
  /** Seconds to wait, from the body's `retryAfter` or the `Retry-After` header; `undefined` when neither is there. */
  readonly retryAfter: number | undefined;
  /** The parsed JSON body, or `undefined`. */
  readonly body: unknown;
}

export type Result<K extends OperationKey> = Success<K> | Failure;

export interface CallOptions {
  /** `fetch`'s `keepalive`: the request outlives the page (save sync §7, rule 5). */
  readonly keepalive?: boolean;
}

export interface ApiClientOptions {
  /** Prepended to every path: `''` for the page's own origin. */
  readonly baseUrl?: string;
  readonly fetch?: typeof fetch;
  readonly timeoutMs?: number;
}

export interface ApiClient {
  startSignIn(): Promise<Result<'POST /api/identity/sign-in/start'>>;
  finishSignIn(body: Schemas['FinishSignIn']): Promise<Result<'POST /api/identity/sign-in/finish'>>;
  checkUsername(body: Schemas['CheckUsername']): Promise<Result<'POST /api/identity/usernames/check'>>;
  getMe(): Promise<Result<'GET /api/identity/me'>>;
  deleteMe(body: Schemas['DeleteMe']): Promise<Result<'POST /api/identity/me/delete'>>;
  signOut(): Promise<Result<'POST /api/identity/me/sign-out'>>;
  createInvite(body: Schemas['NewInvite']): Promise<Result<'POST /api/identity/invites'>>;
  listSaves(profileId: string): Promise<Result<'GET /api/saves/{profileId}'>>;
  getSave(profileId: string, gameId: string): Promise<Result<'GET /api/saves/{profileId}/{gameId}'>>;
  /**
   * Pushes a save. `body` is the exact JSON text of `PushSave` (`pushBody`): the app keeps it, and a retry after a
   * lost answer sends the same text (save sync §4, §7 rule 11).
   */
  pushSave(
    profileId: string,
    gameId: string,
    body: string,
    options?: CallOptions,
  ): Promise<Result<'POST /api/saves/{profileId}/{gameId}'>>;
}

/** The JSON text of a push. */
export function pushBody(baseRevision: number | null, data: unknown): string {
  const body: Schemas['PushSave'] = { baseRevision, data };
  return JSON.stringify(body);
}

function readRetryAfter(body: unknown, header: string | null): number | undefined {
  if (typeof body === 'object' && body !== null && 'retryAfter' in body) {
    const value = (body as { retryAfter: unknown }).retryAfter;
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return value;
  }
  if (header !== null && /^[0-9]+$/.test(header.trim())) return Number(header.trim());
  return undefined;
}

function errorCode(body: unknown, status: number): string {
  if (typeof body === 'object' && body !== null && 'error' in body) {
    const value = (body as { error: unknown }).error;
    if (typeof value === 'string') return value;
  }
  return `http_${status}`;
}

const segment = (value: string) => encodeURIComponent(value);

export function createApiClient(options: ApiClientOptions = {}): ApiClient {
  const baseUrl = options.baseUrl ?? '';
  const timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;

  async function call<K extends OperationKey>(
    method: 'GET' | 'POST',
    path: string,
    body: string | undefined,
    callOptions: CallOptions = {},
  ): Promise<Result<K>> {
    const doFetch = options.fetch ?? globalThis.fetch;
    const abort = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      abort.abort();
    }, timeoutMs);
    const failure = (status: number, error: string, parsed?: unknown, retryAfter?: number): Failure => ({
      ok: false,
      status,
      error,
      retryAfter,
      body: parsed,
    });
    try {
      const init: RequestInit = {
        method,
        credentials: 'same-origin',
        cache: 'no-store',
        signal: abort.signal,
        ...(method === 'POST' ? { headers: { 'Content-Type': 'application/json' }, body: body ?? '{}' } : {}),
        ...(callOptions.keepalive ? { keepalive: true } : {}),
      };
      const response = await doFetch(`${baseUrl}${path}`, init);
      const text = await response.text();
      let parsed: unknown;
      if (text !== '') {
        try {
          parsed = JSON.parse(text);
        } catch {
          parsed = undefined;
        }
      }
      if (response.status >= 200 && response.status < 300) {
        if (text !== '' && parsed === undefined) return failure(response.status, 'invalid_response');
        return { ok: true, status: response.status, body: parsed } as unknown as Success<K>;
      }
      return failure(
        response.status,
        errorCode(parsed, response.status),
        parsed,
        readRetryAfter(parsed, response.headers.get('Retry-After')),
      );
    } catch {
      return failure(0, timedOut ? 'timeout' : 'network');
    } finally {
      clearTimeout(timer);
    }
  }

  const json = (value: unknown) => JSON.stringify(value);

  return {
    startSignIn: () => call('POST', '/api/identity/sign-in/start', json({} satisfies Schemas['Empty'])),
    finishSignIn: (body) => call('POST', '/api/identity/sign-in/finish', json(body)),
    checkUsername: (body) => call('POST', '/api/identity/usernames/check', json(body)),
    getMe: () => call('GET', '/api/identity/me', undefined),
    deleteMe: (body) => call('POST', '/api/identity/me/delete', json(body)),
    signOut: () => call('POST', '/api/identity/me/sign-out', json({} satisfies Schemas['Empty'])),
    createInvite: (body) => call('POST', '/api/identity/invites', json(body)),
    listSaves: (profileId) => call('GET', `/api/saves/${segment(profileId)}`, undefined),
    getSave: (profileId, gameId) => call('GET', `/api/saves/${segment(profileId)}/${segment(gameId)}`, undefined),
    pushSave: (profileId, gameId, body, callOptions) =>
      call('POST', `/api/saves/${segment(profileId)}/${segment(gameId)}`, body, callOptions),
  };
}
