// node --test scripts/uat-secrets.test.ts
import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { keepOutside, missing, outsideFile, pick, readOutside } from './uat-secrets.ts';

const codeKey = Buffer.alloc(32, 7).toString('base64url');
const prod = { 'identity-code-key': codeKey, 'oidc-client-id': 'id', 'oidc-client-secret': 'secret' };

test("prod's values are taken, and uat's own go before them", () => {
  assert.deepEqual(pick(new Map(Object.entries(prod))), { codeKey, clientId: 'id', clientSecret: 'secret' });
  const own = pick(new Map(Object.entries({ ...prod, 'uat-oidc-client-id': 'its own' })));
  assert.deepEqual(own, { codeKey, clientId: 'its own', clientSecret: 'secret' });
});

test('what is missing is named, and a code key the API would refuse is refused here, without its value', () => {
  assert.throws(() => pick(new Map([['identity-code-key', codeKey]])), /has no oidc-client-secret, oidc-client-id \(/);
  for (const wrong of ['short', `${codeKey}=`, codeKey.replace(/.$/, '_')]) {
    const values = new Map(Object.entries({ ...prod, 'identity-code-key': wrong }));
    assert.throws(
      () => pick(values),
      (error: Error) => /not 32 bytes/.test(error.message) && !error.message.includes(wrong),
    );
  }
});

test('what this machine knows is kept for its owner alone', (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'toheplay-outside-'));
  t.after(() => rmSync(folder, { recursive: true }));
  const file = outsideFile({ XDG_CONFIG_HOME: folder }, '/home/me');
  assert.equal(missing(readOutside(file)).length, 4);
  const outside = {
    INFISICAL_URL: 'https://secrets.example',
    INFISICAL_CLIENT_ID: 'machine',
    INFISICAL_CLIENT_SECRET: 'a=b',
    UAT_LISTEN: '192.0.2.7',
  };
  keepOutside(file, outside);
  assert.deepEqual(readOutside(file), outside);
  assert.equal(statSync(file).mode & 0o777, 0o600);
  // Also when somebody had begun the file by hand.
  chmodSync(file, 0o664);
  keepOutside(file, outside);
  assert.equal(statSync(file).mode & 0o777, 0o600);
});
