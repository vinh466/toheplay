// Identity spec §10: T-37 and T-38 against the mock provider in a container (ADR-0012 §8): the real code grant through
// openid-client, PKCE, state and nonce, and a provider that goes away and comes back. The mock is reached through a
// switchable proxy on localhost, so the issuer's address stays the same while the provider is down.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createOidcProvider, newSignInChecks } from '../src/modules/identity/oidc.ts';
import {
  call,
  count,
  devicesOf,
  FINISH_PATH,
  getMe,
  type Harness,
  newUsername,
  START_PATH,
  startHarness,
} from './support/identity-harness.ts';
import {
  loginAtMock,
  type MockProvider,
  type SwitchableProxy,
  startMockProvider,
  startSwitchableProxy,
} from './support/mock-provider.ts';
import { PLAYERS_ORIGIN } from './support/settings.ts';
import { silentLogger } from './support/silent-logger.ts';

let mock: MockProvider;
let proxy: SwitchableProxy;
let h: Harness;
let issuer: URL;

beforeAll(async () => {
  mock = await startMockProvider();
  proxy = await startSwitchableProxy(mock.container.getMappedPort(8080));
  issuer = new URL(`http://localhost:${proxy.port}/tohe`);
  h = await startHarness({ provider: { issuer, clientId: 'toheplay-test', clientSecret: 'test-only' } });
}, 120_000);

afterAll(async () => {
  await h?.stop();
  await proxy?.close();
  await mock?.container.stop();
});

beforeEach(async () => {
  proxy.up = true;
  await h.owner.resetLimits();
});

let subjects = 0;
function newSubject(): string {
  subjects += 1;
  return `mock-${Date.now().toString(36)}-${subjects}`;
}

interface Started {
  readonly url: string;
  readonly signin: string;
  readonly state: string;
}

async function start(): Promise<Started> {
  const started = await call(h.app, 'POST', START_PATH, {});
  expect(started.status).toBe(200);
  const url = (started.body as { url: string }).url;
  const state = new URL(url).searchParams.get('state') ?? '';
  return { url, signin: started.setSignin ?? '', state };
}

function finish(query: string, signin: string | undefined, invite?: { code: string }) {
  const body = { query, ...(invite === undefined ? {} : { invite: { ...invite, username: newUsername() } }) };
  return call(h.app, 'POST', FINISH_PATH, body, { signin });
}

// The sign-in cookie with one of its values replaced: what a mixed-up or forged flow would carry.
function tampered(signin: string, change: Partial<Record<'s' | 'n' | 'v', string>>): string {
  const values = JSON.parse(Buffer.from(signin, 'base64url').toString('utf8')) as Record<string, string>;
  return Buffer.from(JSON.stringify({ ...values, ...change }), 'utf8').toString('base64url');
}

const FAILED = { status: 400, body: { error: 'sign_in_failed' } };

describe('sign-in-provider.int', () => {
  it("start answers the provider's URL with scope openid only, S256 and prompt", async () => {
    const started = await start();
    const url = new URL(started.url);
    expect(url.origin + url.pathname).toBe(`${issuer.href}/authorize`);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: 'toheplay-test',
      redirect_uri: `${PLAYERS_ORIGIN}/play/auth`,
      response_type: 'code',
      scope: 'openid',
      state: started.state,
      nonce: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
      code_challenge: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/),
      code_challenge_method: 'S256',
      prompt: 'select_account',
    });
  });

  it('the real code grant: a new account with an invite gets a profile, and signs in again without one', async () => {
    const subject = newSubject();
    const invite = await h.owner.createInvite();
    const first = await start();
    const created = await finish(await loginAtMock(first.url, subject), first.signin, { code: invite.code });
    expect(created.status).toBe(201);
    const { profileId } = created.body as { profileId: string };
    expect(await getMe(h.app, created.setDevice)).toMatchObject({ status: 200, body: { profileId } });

    const second = await start();
    const again = await finish(await loginAtMock(second.url, subject), second.signin);
    expect(again).toMatchObject({ status: 200, body: { profileId, created: false } });
    expect(await devicesOf(h.db, profileId)).toHaveLength(2);
  });

  it('finish refuses a code from another sign-in, a wrong nonce or verifier, and a code used twice, and writes nothing', async () => {
    const devices = await count(h.db, 'devices');
    const invite = await h.owner.createInvite();

    // Another browser's redirect: its state is not this cookie's.
    const theirs = await start();
    const mine = await start();
    const theirQuery = await loginAtMock(theirs.url, newSubject());
    expect(await finish(theirQuery, mine.signin, { code: invite.code })).toMatchObject(FAILED);

    // The state matches, but the ID token's nonce does not.
    const nonce = await start();
    const nonceQuery = await loginAtMock(nonce.url, newSubject());
    const wrongNonce = tampered(nonce.signin, { n: 'x'.repeat(43) });
    expect(await finish(nonceQuery, wrongNonce, { code: invite.code })).toMatchObject(FAILED);

    // The state matches, but the PKCE verifier is not the one the challenge was made from.
    const pkce = await start();
    const pkceQuery = await loginAtMock(pkce.url, newSubject());
    const wrongVerifier = tampered(pkce.signin, { v: 'y'.repeat(43) });
    expect(await finish(pkceQuery, wrongVerifier, { code: invite.code })).toMatchObject(FAILED);

    // An error from the provider instead of a code.
    const denied = await start();
    expect(await finish(`error=access_denied&state=${denied.state}`, denied.signin)).toMatchObject(FAILED);

    expect(await count(h.db, 'devices')).toBe(devices);
    // The invite is still live.
    const ok = await start();
    const used = await loginAtMock(ok.url, newSubject());
    expect((await finish(used, ok.signin, { code: invite.code })).status).toBe(201);
    // The same code again: the provider refuses it.
    expect(await finish(used, ok.signin)).toMatchObject(FAILED);
  });

  it('an unreachable provider answers 503 and the next sign-in works once it is back', async () => {
    const subject = newSubject();
    const invite = await h.owner.createInvite();
    const before = await start();
    const query = await loginAtMock(before.url, subject);

    // Discovered already: start needs no request to the provider, finish does.
    proxy.up = false;
    const down = await finish(query, before.signin, { code: invite.code });
    expect(down).toMatchObject({ status: 503, body: { error: 'unavailable' } });
    expect(down.setSignin).toBe('');
    expect(down.setDevice).toBeUndefined();

    proxy.up = true;
    const after = await start();
    const back = await finish(await loginAtMock(after.url, subject), after.signin, { code: invite.code });
    expect(back.status).toBe(201);
  });

  it('a discovery that fails is tried again on the next sign-in', async () => {
    const provider = createOidcProvider(
      { issuer, clientId: 'toheplay-test', clientSecret: 'test-only' },
      PLAYERS_ORIGIN,
      silentLogger,
    );
    const checks = newSignInChecks();
    proxy.up = false;
    await expect(provider.authorizationUrl(checks)).rejects.toMatchObject({ name: 'SignInError', kind: 'unavailable' });
    proxy.up = true;
    expect((await provider.authorizationUrl(checks)).searchParams.get('state')).toBe(checks.state);
  });
});
