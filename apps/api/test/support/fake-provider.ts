// A stand-in for the sign-in provider (identity spec §10): what openid-client checks, without a network. Its
// authorization URL carries the state and nonce; a "code" is `<subject>` and the redirect's query must carry the state
// of the sign-in it finishes, as openid-client's state check requires. The real code grant runs against the mock
// provider in sign-in-provider.int.test.ts.
import { type OidcProvider, type SignInChecks, SignInError } from '../../src/modules/identity/index.ts';

export const FAKE_ISSUER = 'https://idp.test/tohe';

export interface FakeProvider extends OidcProvider {
  // `unavailable` makes every call fail as an unreachable provider; `ok` restores it.
  mode: 'ok' | 'unavailable';
  // The checks of the last finish, so a test can see the nonce and verifier came back.
  lastChecks: SignInChecks | undefined;
}

export function fakeProvider(): FakeProvider {
  const provider: FakeProvider = {
    mode: 'ok',
    lastChecks: undefined,
    async authorizationUrl(checks) {
      if (provider.mode === 'unavailable') throw new SignInError('unavailable');
      const url = new URL(`${FAKE_ISSUER}/authorize`);
      url.searchParams.set('scope', 'openid');
      url.searchParams.set('state', checks.state);
      url.searchParams.set('nonce', checks.nonce);
      return url;
    },
    async finish(query, checks) {
      if (provider.mode === 'unavailable') throw new SignInError('unavailable');
      provider.lastChecks = checks;
      const params = new URLSearchParams(query);
      const code = params.get('code');
      if (params.has('error') || code === null || code === '' || params.get('state') !== checks.state) {
        throw new SignInError('failed');
      }
      return { issuer: FAKE_ISSUER, subject: code };
    },
  };
  return provider;
}
