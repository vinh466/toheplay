// The sign-in provider (identity spec §4.1; ADR-0012): one OpenID Connect provider, Google in prod and the mock
// provider in dev and tests, through `openid-client` (ADR-0004). This file is the only one that imports it.
//
// openid-client 6.9.1 (build/index.d.ts, read 2026-12-19): `discovery(server, clientId, clientSecret, undefined,
// {execute, timeout})` reads the provider's discovery document; `buildAuthorizationUrl` writes the authorization URL;
// `authorizationCodeGrant(config, currentUrl, {pkceCodeVerifier, expectedState, expectedNonce, idTokenExpected})`
// checks the redirect's `state`, exchanges the code with the client secret (client_secret_post), and validates the ID
// token's iss, aud, exp, iat and nonce; its signature against the provider's JWKS only after
// `enableNonRepudiationChecks(config)`, which discovery turns on; `claims()` reads it. Its errors
// (`errorHandler`, build/index.js): a fetch timeout or abort is a ClientError with `code` OAUTH_TIMEOUT or
// OAUTH_ABORT; an answer that is not the expected status or not JSON is OAUTH_RESPONSE_IS_NOT_CONFORM or
// OAUTH_RESPONSE_IS_NOT_JSON with the Response as its `cause`; fetch's own failure is a TypeError.
import * as client from 'openid-client';
import type { OidcSettings } from '../../platform/config.ts';
import { isLoopbackOrigin } from '../../platform/config.ts';
import type { Logger } from '../../platform/logger.ts';

// How long one request to the provider may take `[A]`.
export const PROVIDER_TIMEOUT_SECONDS = 10;
// The hub's route the provider redirects to (§4.1, §5.3 item 1).
export const REDIRECT_PATH = '/play/auth';

// One sign-in's values, kept in the `__Host-tohe_signin` cookie between start and finish (§3.4).
export interface SignInChecks {
  readonly state: string;
  readonly nonce: string;
  readonly codeVerifier: string;
}

// The account a sign-in proved: only the issuer and the subject are read (ADR-0012 §4).
export interface ProvenAccount {
  readonly issuer: string;
  readonly subject: string;
}

// `failed`: the redirect, the code or the ID token did not check out; `unavailable`: the provider could not be
// reached or answered with a server error.
export class SignInError extends Error {
  override name = 'SignInError';
  readonly kind: 'failed' | 'unavailable';
  constructor(kind: 'failed' | 'unavailable', options?: { cause?: unknown }) {
    super(`sign-in ${kind}`, options);
    this.kind = kind;
  }
}

export interface OidcProvider {
  // The provider's authorization URL for these values: code flow, scope `openid` only, PKCE S256.
  authorizationUrl(checks: SignInChecks): Promise<URL>;
  // Exchanges the redirect's query string (without `?`) for the proven account. Throws a SignInError.
  finish(query: string, checks: SignInChecks): Promise<ProvenAccount>;
}

export function newSignInChecks(): SignInChecks {
  return {
    state: client.randomState(),
    nonce: client.randomNonce(),
    codeVerifier: client.randomPKCECodeVerifier(),
  };
}

// The redirect URI registered with the provider: the hub's /play/auth on the players' origin.
export function redirectUri(playersOrigin: string): string {
  return `${playersOrigin}${REDIRECT_PATH}`;
}

const UNREACHABLE_CODES = new Set(['OAUTH_TIMEOUT', 'OAUTH_ABORT']);
const NOT_CONFORM_CODES = new Set(['OAUTH_RESPONSE_IS_NOT_CONFORM', 'OAUTH_RESPONSE_IS_NOT_JSON']);

// A network failure, a timeout or a server error of the provider; anything else is a refusal.
export function isUnreachable(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if (error.name === 'TimeoutError' || error.name === 'AbortError') return true;
  // fetch's own failure: `TypeError: fetch failed`, with the socket's error as its cause.
  if (error instanceof TypeError && error.cause !== undefined) return true;
  const { code, status, cause } = error as { code?: unknown; status?: unknown; cause?: unknown };
  if (typeof code === 'string' && UNREACHABLE_CODES.has(code)) return true;
  // A 5xx whose body is not the provider's JSON error, such as a proxy's HTML page.
  if (typeof code === 'string' && NOT_CONFORM_CODES.has(code) && cause instanceof Response) return cause.status >= 500;
  return typeof status === 'number' && status >= 500;
}

// What a log line may say of a provider error: its kind and message, never its `cause`, which can hold the ID token's
// claims (the subject among them) or the provider's response body.
function describe(error: unknown): Record<string, unknown> {
  if (!(error instanceof Error)) return { message: String(error) };
  const { code, status } = error as { code?: unknown; status?: unknown };
  return { name: error.name, message: error.message, code, status };
}

// The real provider. Discovery runs on the first use and is kept; a failed discovery is tried again on the next use
// (§4.1). `http://` issuers are allowed only on a loopback players' origin, which config.ts checked already; checked
// again here so no other caller can skip it.
export function createOidcProvider(settings: OidcSettings, playersOrigin: string, logger: Logger): OidcProvider {
  const insecure = settings.issuer.protocol === 'http:';
  if (insecure && !isLoopbackOrigin(playersOrigin)) {
    throw new Error("identity: an http:// sign-in provider needs a loopback players' origin (identity §4.1)");
  }
  const redirect = redirectUri(playersOrigin);
  let discovered: Promise<client.Configuration> | undefined;

  function configuration(): Promise<client.Configuration> {
    discovered ??= client
      .discovery(settings.issuer, settings.clientId, settings.clientSecret, undefined, {
        execute: insecure ? [client.allowInsecureRequests] : [],
        timeout: PROVIDER_TIMEOUT_SECONDS,
      })
      .then((config) => {
        config.timeout = PROVIDER_TIMEOUT_SECONDS;
        // The ID token's signature against the provider's JWKS, on top of TLS (§4.1 step 3, TH-43).
        client.enableNonRepudiationChecks(config);
        logger.info({ issuer: settings.issuer.href }, 'identity: sign-in provider discovered');
        return config;
      })
      .catch((error: unknown) => {
        discovered = undefined;
        logger.error(
          { failure: describe(error), issuer: settings.issuer.href },
          'identity: sign-in provider discovery failed',
        );
        throw new SignInError('unavailable', { cause: error });
      });
    return discovered;
  }

  return {
    async authorizationUrl(checks) {
      const config = await configuration();
      return client.buildAuthorizationUrl(config, {
        redirect_uri: redirect,
        response_type: 'code',
        scope: 'openid',
        state: checks.state,
        nonce: checks.nonce,
        code_challenge: await client.calculatePKCECodeChallenge(checks.codeVerifier),
        code_challenge_method: 'S256',
        prompt: 'select_account',
      });
    },

    async finish(query, checks) {
      const config = await configuration();
      try {
        const tokens = await client.authorizationCodeGrant(config, new URL(`${redirect}?${query}`), {
          pkceCodeVerifier: checks.codeVerifier,
          expectedState: checks.state,
          expectedNonce: checks.nonce,
          idTokenExpected: true,
        });
        const claims = tokens.claims();
        if (claims === undefined || typeof claims.sub !== 'string' || claims.sub === '') {
          throw new SignInError('failed');
        }
        return { issuer: claims.iss, subject: claims.sub };
      } catch (error) {
        if (error instanceof SignInError) throw error;
        const kind = isUnreachable(error) ? 'unavailable' : 'failed';
        logger.warn({ failure: describe(error), kind }, 'identity: a sign-in did not finish');
        throw new SignInError(kind, { cause: error });
      }
    },
  };
}
