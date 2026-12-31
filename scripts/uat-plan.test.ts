// node --test scripts/uat-plan.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  composeVariables,
  imagesToForget,
  installed,
  issuer,
  keysFor,
  listed,
  makeKeys,
  playersOrigin,
  readSettings,
  takenPort,
} from './uat-plan.ts';

const read = (path: string) => readFileSync(new URL(`../deploy/compose/${path}`, import.meta.url), 'utf8');

test("the settings are the owner's stack unless another is named, and never another project", () => {
  assert.deepEqual(readSettings({}, '/home/me'), {
    project: 'toheplay-uat',
    ref: 'origin/main',
    port: undefined,
    folder: '/home/me/.local/state/toheplay-uat',
  });
  const other = readSettings(
    { TOHE_UAT_PROJECT: 'toheplay-uat-test', TOHE_UAT_PORT: '7690', XDG_STATE_HOME: '/s' },
    '/h',
  );
  assert.equal(other.folder, '/s/toheplay-uat-test');
  assert.equal(other.port, 7690);
  for (const name of ['toheplay', 'platform-db', 'toheplay-uatx', 'toheplay-uat-*']) {
    assert.throws(() => readSettings({ TOHE_UAT_PROJECT: name }, '/h'), /TOHE_UAT_PROJECT/, name);
  }
  assert.throws(() => readSettings({ TOHE_UAT_PORT: '80' }, '/h'), /TOHE_UAT_PORT/);
});

test('new keys are right for the API, and never the same twice', () => {
  const keys = makeKeys();
  assert.equal(keys.port, 7600);
  assert.equal(Buffer.from(keys.codeKey, 'base64url').length, 32);
  assert.equal(keys.codeKey.length, 43);
  const other = makeKeys();
  for (const name of ['codeKey', 'adminPassword', 'databasePassword', 'clientSecret'] as const) {
    assert.notEqual(keys[name], other[name], name);
  }
});

test('kept keys go on, and nothing makes others while there is data', () => {
  const kept = makeKeys(7600);
  assert.equal(keysFor(kept, undefined, true, 'keys.json'), kept);
  assert.equal(keysFor(kept, 7600, true, 'keys.json'), kept);
  // The sign-in's address is part of an account: on another port nobody would be found.
  assert.throws(() => keysFor(kept, 7601, true, 'keys.json'), /stands on port 7600/);
  assert.throws(() => keysFor(undefined, undefined, true, '/s/keys.json'), /\/s\/keys\.json is gone/);
  assert.equal(keysFor(undefined, 7601, false, 'keys.json').port, 7601);
});

const release = {
  commit: 'abc123abc123',
  games: [
    { id: 'cards', version: '0.1.0', entry: 'index.html', saveBytes: undefined },
    { id: 'towers', version: '1.2.0', entry: 'index.html', saveBytes: 200000 },
  ],
  gameHeaders: {},
};

test('the compose file gets every variable it asks for, and asks for every one it gets', () => {
  const variables = composeVariables('toheplay-uat', release, makeKeys(7600));
  const asked = new Set([...read('uat.yaml').matchAll(/\$\{(UAT_[A-Z_]+):\?\}/g)].map((match) => match[1]));
  assert.deepEqual([...asked].sort(), Object.keys(variables).sort());
  // A variable without `:?` would be empty in silence.
  assert.doesNotMatch(read('uat.yaml'), /\$\{UAT_[A-Z_]+\}/);
  assert.equal(variables.UAT_KNOWN_GAMES, 'cards,towers:200000');
  assert.match(variables.UAT_GAME_ORIGINS ?? '', /^http:\/\/game-cards\.uat\.toheplay\.localhost:7600 http:/);
});

test('the addresses are those of the door', () => {
  const door = read('uat.Caddyfile').replaceAll('{$UAT_PORT}', '7600');
  assert.ok(door.includes(`\n${playersOrigin(7600)} {`));
  assert.ok(door.includes(`\n${new URL(issuer(7600)).origin} {`));
  assert.ok(read('uat.yaml').includes(`aliases: [${new URL(issuer(7600)).hostname}]`));
});

test("the images are the dev stack's, by the tag", () => {
  const pins = (path: string) => [...read(path).matchAll(/^ {4}image: ([^$\s]+)$/gm)].map((match) => match[1]).sort();
  assert.deepEqual(pins('uat.yaml'), pins('compose.yaml'));
});

test('only the door has a port, on this machine alone', () => {
  const services = read('uat.yaml').split(/^ {2}(?=[a-z]+:$)/m);
  const open = services.filter((service) => /^ {4}ports:/m.test(service));
  assert.equal(open.length, 1);
  assert.match(open[0] ?? '', /^edge:[\s\S]*- "127\.0\.0\.1:/);
});

test('the commit that ran before is kept for the way back, older ones go', () => {
  const first = installed(undefined, 'aaa');
  const second = installed(first, 'bbb');
  assert.deepEqual(second, { current: 'bbb', previous: 'aaa' });
  assert.deepEqual(installed(second, 'bbb'), second);
  assert.deepEqual(installed(second, 'aaa'), { current: 'aaa', previous: 'bbb' });
  const present = ['toheplay-uat-api:aaa', 'toheplay-uat-api:bbb', 'toheplay-uat-api:ccc'];
  assert.deepEqual(imagesToForget(present, ['bbb', 'aaa']), ['toheplay-uat-api:ccc']);
  assert.deepEqual(imagesToForget(present, ['bbb', undefined]), ['toheplay-uat-api:aaa', 'toheplay-uat-api:ccc']);
});

test('a taken port: who has it, and what to do', () => {
  const fresh = takenPort(7600, undefined, true);
  assert.match(fresh, /127\.0\.0\.1:7600 is taken by another program; nothing was started/);
  assert.match(fresh, /TOHE_UAT_PORT=7650 pnpm uat update/);
  const settled = takenPort(7600, 'other-web-1', false);
  assert.match(settled, /the container other-web-1/);
  assert.doesNotMatch(settled, /TOHE_UAT_PORT/);
});

test('a long list of commits is cut', () => {
  assert.deepEqual(listed(['a', 'b']), ['  a', '  b']);
  assert.deepEqual(listed(['a', 'b', 'c', 'd'], 2), ['  a', '  b', '  and 2 more']);
});
