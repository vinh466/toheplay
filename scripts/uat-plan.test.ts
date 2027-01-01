// node --test scripts/uat-plan.test.ts
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  composeVariables,
  imagesToForget,
  installed,
  issuer,
  keysFor,
  LOCAL,
  listed,
  makeKeys,
  PUBLIC,
  playersOrigin,
  readSettings,
  takenPort,
  withShared,
} from './uat-plan.ts';

const read = (path: string) => readFileSync(new URL(`../deploy/compose/${path}`, import.meta.url), 'utf8');

test("the settings are the owner's stack unless another is named, and never another project", () => {
  assert.deepEqual(readSettings({}, '/home/me'), {
    place: LOCAL,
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
  // The public one shares neither containers nor keys with the local one.
  assert.equal(readSettings({}, '/h', PUBLIC).folder, '/h/.local/state/toheplay-uat-public');
  assert.equal(keysFor(undefined, undefined, false, 'keys.json', PUBLIC).port, 7610);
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

const shared = { codeKey: makeKeys().codeKey, clientId: 'from-google', clientSecret: 'a secret' };
const publicKeys = withShared(makeKeys(7610), shared, '192.0.2.7', false);

test('the public one takes its client and its code key from outside, and never another code key over its accounts', () => {
  assert.deepEqual(
    [publicKeys.codeKey, publicKeys.clientId, publicKeys.clientSecret, publicKeys.listen],
    [shared.codeKey, 'from-google', 'a secret', '192.0.2.7'],
  );
  const renewed = withShared(publicKeys, { ...shared, clientSecret: 'a new one' }, '192.0.2.7', true);
  assert.equal(renewed.clientSecret, 'a new one');
  const other = { ...shared, codeKey: makeKeys().codeKey };
  assert.throws(() => withShared(publicKeys, other, '192.0.2.7', true), /not the one this stack was made with/);
  assert.equal(withShared(publicKeys, other, '192.0.2.7', false).codeKey, other.codeKey);
});

test('the public one: Google signs in, and its one port listens where it is told', () => {
  const variables = composeVariables('toheplay-uat-public', release, publicKeys, PUBLIC);
  const text = read('uat.yaml') + read('uat-public.yaml');
  const asked = new Set([...text.matchAll(/\$\{(UAT_[A-Z_]+):\?\}/g)].map((match) => match[1]));
  assert.deepEqual([...asked].sort(), Object.keys(variables).sort());
  assert.doesNotMatch(text, /\$\{UAT_[A-Z_]+\}/);
  assert.equal(variables.UAT_GAME_ORIGINS, 'https://game-cards.toheplay.io.vn https://game-towers.toheplay.io.vn');
  const uat = services(['uat.yaml', 'uat-public.yaml'], variables);
  assert.equal(uat.idp, undefined);
  const { TOHE_OIDC_ISSUER, TOHE_OIDC_CLIENT_ID, TOHE_PLAYERS_ORIGIN } = uat.api?.environment ?? {};
  assert.deepEqual(
    [TOHE_OIDC_ISSUER, TOHE_OIDC_CLIENT_ID, TOHE_PLAYERS_ORIGIN],
    ['https://accounts.google.com', 'from-google', 'https://toheplay.io.vn'],
  );
  const open = Object.values(uat).flatMap(({ ports = [] }) => ports);
  assert.deepEqual(
    open.map(({ host_ip, published, target }) => [host_ip, published, target]),
    [['192.0.2.7', '7610', 7610]],
  );
});

test('the addresses are those of the door', () => {
  const door = read('uat.Caddyfile').replaceAll('{$UAT_PORT}', '7600');
  assert.ok(door.includes(`\n${playersOrigin(7600)} {`));
  assert.ok(door.includes(`\n${new URL(issuer(7600)).origin} {`));
  assert.ok(read('uat.yaml').includes(`aliases: [${new URL(issuer(7600)).hostname}]`));
});

interface Service {
  readonly image: string;
  readonly user?: string;
  readonly read_only?: boolean;
  readonly cap_drop?: readonly string[];
  readonly security_opt?: readonly string[];
  readonly mem_limit?: string;
  readonly cpus?: number;
  readonly environment?: Readonly<Record<string, string>>;
  readonly ports?: readonly { host_ip: string; published: string; target: number }[];
}

/** A compose file as Docker reads it, which also says whether it can. No daemon is asked. */
function services(paths: readonly string[], variables: Readonly<Record<string, string>> = {}): Record<string, Service> {
  const files = paths.flatMap((path) => ['-f', fileURLToPath(new URL(`../deploy/compose/${path}`, import.meta.url))]);
  const args = ['compose', ...files, '--profile', 'migrate', 'config', '--format', 'json'];
  const { status, stdout, stderr } = spawnSync('docker', args, {
    encoding: 'utf8',
    env: { ...process.env, ...variables },
  });
  assert.equal(status, 0, stderr);
  return (JSON.parse(stdout) as { services: Record<string, Service> }).services;
}

test('Docker reads the compose file, and finds the release locked down and one port on this machine alone', () => {
  const uat = services(['uat.yaml'], composeVariables('toheplay-uat', release, makeKeys(7600)));
  for (const name of ['api', 'web', 'games', 'migrate']) {
    const { image, user, read_only, cap_drop, security_opt } = uat[name] as Service;
    assert.equal(image, `toheplay-uat-${name === 'migrate' ? 'api' : name}:abc123abc123`);
    assert.deepEqual(
      { user, read_only, cap_drop, security_opt },
      { user: '1000:1000', read_only: true, cap_drop: ['ALL'], security_opt: ['no-new-privileges:true'] },
      name,
    );
  }
  const open = Object.entries(uat).flatMap(([name, { ports = [] }]) => ports.map((port) => [name, port] as const));
  assert.equal(open.length, 1);
  const [name, port] = open[0] ?? [];
  assert.deepEqual([name, port?.host_ip, port?.published, port?.target], ['edge', '127.0.0.1', '7600', 7600]);
  // One pin for each: a new version goes into both files.
  const dev = services(['compose.yaml']);
  const pins = (all: Record<string, Service>) => Object.values(all).map(({ image }) => image);
  assert.deepEqual(
    pins(uat)
      .filter((image) => !image.startsWith('toheplay-uat-'))
      .sort(),
    pins(dev).sort(),
  );
});

/** What the chart gives a component as its limits (values.yaml), in Compose's units. */
function chartLimits(component: string): { mem_limit: string; cpus: number } {
  const values = readFileSync(new URL('../deploy/helm/toheplay/values.yaml', import.meta.url), 'utf8');
  const own = values.slice(values.search(new RegExp(`^${component}:`, 'm')));
  const [, cpu, memory] = /limits:\n\s+cpu: (\d+)m\n\s+memory: (\d+)Mi/.exec(own) ?? [];
  return { mem_limit: String(Number(memory) * 2 ** 20), cpus: Number(cpu) / 1000 };
}

/** The names of the settings that a template of the chart gives its container. */
function chartSettings(template: string): string[] {
  const read = (name: string) =>
    readFileSync(new URL(`../deploy/helm/toheplay/templates/${name}`, import.meta.url), 'utf8');
  const parts = read('_helpers.tpl').split('{{- define ');
  const shared = parts.find((part) => part.startsWith('"toheplay.databaseEnv"')) ?? '';
  const own = read(`${template}.yaml`);
  const text = own.includes('"toheplay.databaseEnv"') ? own + shared : own;
  return [...text.matchAll(/^\s*- name: ([A-Z][A-Z0-9_]+)$/gm)].map((match) => match[1] as string);
}

test('each part has the limits and the settings that the chart gives it', () => {
  const uat = services(['uat.yaml'], composeVariables('toheplay-uat', release, makeKeys(7600)));
  const templates = { api: 'api', web: 'web', games: 'games', migrate: 'migrate-job' };
  for (const [name, template] of Object.entries(templates)) {
    const { mem_limit, cpus, environment = {} } = uat[name] as Service;
    assert.deepEqual({ mem_limit, cpus }, chartLimits(name), name);
    assert.deepEqual(Object.keys(environment).sort(), chartSettings(template).sort(), name);
  }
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
  assert.match(fresh, /TOHE_UAT_PORT=7601 pnpm uat update/);
  const settled = takenPort(7600, 'other-web-1', false);
  assert.match(settled, /the container other-web-1/);
  assert.doesNotMatch(settled, /TOHE_UAT_PORT/);
});

test('a long list of commits is cut', () => {
  assert.deepEqual(listed(['a', 'b']), ['  a', '  b']);
  assert.deepEqual(listed(['a', 'b', 'c', 'd'], 2), ['  a', '  b', '  and 2 more']);
});
