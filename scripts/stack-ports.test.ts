// node --test scripts/stack-ports.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { busyPortMessage, stackPorts } from './stack-ports.ts';

const example = readFileSync(new URL('../.env.example', import.meta.url), 'utf8');

test('the defaults are those of .env.example, line for line', () => {
  for (const port of stackPorts({})) {
    assert.ok(example.includes(`\n${port.variable}=${port.port}\n`), port.variable);
    assert.ok(example.includes(`\n${port.follows(port.port)}\n`), port.follows(port.port));
  }
});

test('the message names the holder and both lines to change', () => {
  const [postgres] = stackPorts({});
  assert.ok(postgres);
  const message = busyPortMessage(postgres, 'other-db-1', 55433);
  assert.match(message, /127\.0\.0\.1:55432 \(postgres\) is taken by the container other-db-1/);
  assert.match(message, /^ {2}TOHE_PG_PORT=55433$/m);
  assert.match(message, /^ {2}DATABASE_URL=postgres:\/\/toheplay:toheplay@127\.0\.0\.1:55433\/toheplay$/m);
  assert.match(busyPortMessage(postgres, undefined, 55433), /another program/);
});

test("the owner's own values are kept, only the port moves", () => {
  const ports = stackPorts({ TOHE_HTTPS_PORT: '9443', TOHE_PLAYERS_ORIGIN: 'https://tohe.localhost:9443' });
  const caddy = ports.find((port) => port.service === 'caddy');
  assert.equal(caddy?.port, 9443);
  assert.equal(caddy?.follows(9444), 'TOHE_PLAYERS_ORIGIN=https://tohe.localhost:9444');
});

test('an address that is not on the port is left alone', () => {
  const idp = stackPorts({ TOHE_OIDC_ISSUER: 'https://accounts.google.com' }).find((port) => port.service === 'idp');
  assert.ok(idp);
  assert.equal(idp.follows(7501), undefined);
  assert.doesNotMatch(busyPortMessage(idp, undefined, 7501), /accounts\.google\.com/);
});
