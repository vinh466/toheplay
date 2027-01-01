// node --test scripts/uat.int.test.ts
// `pnpm uat` as the owner runs it, on a stand-in for Docker: what matters here is what is left when something fails.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { describe, type TestContext, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { gameFileHeaders } from '../packages/game-kit/src/headers.ts';
import type { Installed, Keys } from './uat-plan.ts';

const PROJECT = 'toheplay-uat-stand-in';
const PUBLIC_ORIGIN = 'https://toheplay.io.vn';
const root = dirname(dirname(fileURLToPath(import.meta.url)));

/** What the stand-in remembers. `up` and `db` are commits. */
interface Docker {
  readonly up?: string;
  readonly db?: string;
  readonly hasVolume: boolean;
}
/** What goes wrong. `up` never gets healthy, `stuck` does not replace what runs, `silent` runs without answering. */
interface Faults {
  readonly build?: boolean;
  readonly noVolumeSeen?: boolean;
  readonly dump?: boolean;
  readonly db?: readonly string[];
  readonly migrate?: readonly string[];
  readonly up?: readonly string[];
  readonly stuck?: readonly string[];
  readonly silent?: readonly string[];
}

/** The program `docker` of these tests. It is written to a file as it stands here, so it uses nothing from outside. */
async function standIn(): Promise<void> {
  const { existsSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } = await import('node:fs');
  const file = `${process.env.STAND_IN}/docker.json`;
  // A file for each image: three are built at once.
  const images = `${process.env.STAND_IN}/images`;
  const faults = JSON.parse(readFileSync(`${process.env.STAND_IN}/faults.json`, 'utf8'));
  const state = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { hasVolume: false };
  const args = process.argv.slice(2);
  const all = args.join(' ');
  const has = (word: string) => args.includes(word);
  const project = process.env.TOHE_UAT_PROJECT;
  const commit = process.env.UAT_COMMIT ?? '';
  // The door reads it at any moment.
  const keep = () => {
    writeFileSync(`${file}.new`, JSON.stringify(state));
    renameSync(`${file}.new`, file);
  };
  const fail = (message: string) => {
    keep();
    process.stderr.write(message);
    process.exit(1);
  };
  if (args[0] === 'build') {
    if (faults.build) {
      console.log('boom');
      process.exit(1);
    }
    writeFileSync(`${images}/${args[args.indexOf('-t') + 1]}`, '');
    return;
  } else if (all.startsWith('image inspect')) {
    if (!args.slice(2).every((image) => existsSync(`${images}/${image}`))) fail('no such image');
  } else if (all.startsWith('image ls')) {
    const mine = readdirSync(images).filter((image) => image.startsWith(`${args.at(-1)}:`));
    console.log(mine.join('\n'));
  } else if (all.startsWith('image rm')) {
    if (args.some((image) => image.endsWith(`:${state.up}`))) fail('conflict: a container is using its image');
    for (const image of args.slice(2)) rmSync(`${images}/${image}`);
  } else if (all.startsWith('volume ls')) {
    if (state.hasVolume && !faults.noVolumeSeen) console.log(`${project}_database`);
  } else if (all.startsWith('volume rm')) {
    state.hasVolume = false;
  } else if (args[0] === 'ps') {
    if (state.up && !all.includes('publish=')) {
      for (const name of ['api', 'edge']) console.log(`${name}\t${project}-${name}:${state.up}\tUp 3 minutes`);
    }
  } else if (has('down')) {
    delete state.up;
    delete state.db;
  } else if (has('pg_dump')) {
    if (faults.dump) fail('no space left');
    process.stdout.write('the data');
  } else if (has('run')) {
    if (faults.migrate?.includes(commit)) fail(JSON.stringify({ msg: 'migrate: failed', err: { message: 'no' } }));
  } else if (has('up')) {
    state.hasVolume = true;
    if (!state.db || !has('--no-recreate')) state.db = commit;
    if (!has('db') && faults.stuck?.includes(commit)) fail('it cannot start');
    if (faults.db?.includes(state.db)) fail('the database is unhealthy');
    if (!has('db')) state.up = commit;
    if (!has('db') && faults.up?.includes(commit)) fail('the API is unhealthy');
  }
  keep();
}

/** A repository with two commits, the stand-in, and a door that answers for what runs. */
async function machine(t: TestContext) {
  const folder = mkdtempSync(join(tmpdir(), 'toheplay-uat-test-'));
  const at = (...path: string[]) => join(folder, ...path);
  const read = <T>(path: string): T | undefined =>
    existsSync(at(path)) ? (JSON.parse(readFileSync(at(path), 'utf8')) as T) : undefined;
  const docker = () => read<Docker>('docker.json') ?? { hasVolume: false };
  let faults: Faults = {};
  const setFaults = (next: Faults) => {
    faults = next;
    writeFileSync(at('faults.json'), JSON.stringify(faults));
  };
  setFaults({});
  mkdirSync(at('images'));
  mkdirSync(at('bin'));
  writeFileSync(at('bin/docker'), `#!/usr/bin/env node\n${standIn}\nstandIn();\n`, { mode: 0o755 });

  mkdirSync(at('repository/games/cards'), { recursive: true });
  for (const path of ['deploy/compose', 'packages/game-kit/src/headers.ts']) {
    cpSync(join(root, path), at('repository', path), { recursive: true });
  }
  const manifest = { id: 'cards', version: '0.1.0', entry: 'index.html' };
  writeFileSync(at('repository/games/cards/game.json'), JSON.stringify(manifest));
  const gitEnv = { GIT_DIR: at('repository/.git'), GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' };
  const git = (...args: string[]) =>
    execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', ...args], {
      cwd: at('repository'),
      env: { ...process.env, ...gitEnv },
      encoding: 'utf8',
    }).trim();
  git('init', '--quiet');
  const commit = (subject: string) => {
    git('--work-tree=.', 'add', '--all');
    git('commit', '--quiet', '--allow-empty', '--message', subject);
    return git('rev-parse', '--short=12', 'HEAD');
  };
  const old = commit('the old one');
  const next = commit('the next one');

  // The door is open while something runs: `update` and `up` refuse a port that is taken before that.
  const port = await freePort();
  let door: Server | undefined;
  const origin = `http://uat.toheplay.localhost:${port}`;
  const follow = setInterval(() => {
    const { up } = docker();
    if (!up) {
      door?.close();
      door?.closeAllConnections();
      door = undefined;
    } else if (!door) {
      door = createServer((request, response) => {
        const host = request.headers.host ?? '';
        const isPublic = host.endsWith('toheplay.io.vn');
        if (faults.silent?.includes(docker().up ?? '')) response.writeHead(502).end();
        else if (host.startsWith('game-'))
          response.writeHead(200, gameFileHeaders(isPublic ? PUBLIC_ORIGIN : origin)).end();
        else if (host.startsWith('idp.')) response.end(JSON.stringify({ issuer: `http://${host}/tohe` }));
        else if (host.startsWith('localhost')) response.writeHead(302, { location: `${origin}/` }).end();
        else {
          const game = isPublic
            ? 'https://game-cards.toheplay.io.vn'
            : `http://game-cards.uat.toheplay.localhost:${port}`;
          const frames = `frame-src ${game};`;
          response.writeHead(200, { 'content-security-policy': frames }).end();
        }
      }).listen(port, '127.0.0.1');
    }
  }, 10);
  t.after(() => {
    clearInterval(follow);
    door?.close();
    door?.closeAllConnections();
    rmSync(folder, { recursive: true });
  });

  /** Runs `pnpm uat <name>`, on `ref` for an update; `until` is asked for the moment to interrupt it. */
  const uat = async (name: string, ref = 'HEAD', until?: () => boolean) => {
    const child = spawn(process.execPath, [join(root, 'scripts/uat.ts'), ...name.split(' ')], {
      env: {
        ...process.env,
        ...gitEnv,
        PATH: `${at('bin')}${delimiter}${process.env.PATH}`,
        STAND_IN: folder,
        TMPDIR: folder,
        XDG_STATE_HOME: at('state'),
        XDG_CONFIG_HOME: at('config'),
        TOHE_UAT_PROJECT: PROJECT,
        TOHE_UAT_PORT: String(port),
        TOHE_UAT_REF: ref,
      },
    });
    let said = '';
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (text) => (said += text));
    const watch = until && setInterval(() => !child.killed && until() && child.kill('SIGINT'), 10);
    const code = await new Promise<number | null>((done) => child.once('close', done));
    clearInterval(watch);
    return { code, said };
  };
  /** An Infisical that gives `secrets`, and what this machine must know to ask it. */
  const infisical = async (secrets: Record<string, string>) => {
    const answers = (url: string) => {
      if (url.startsWith('/api/v1/auth/')) return { accessToken: 'token' };
      if (url === '/api/v1/projects') return { projects: [{ id: 'p', name: 'tohe', slug: 'tohe-x1' }] };
      return { secrets: Object.entries(secrets).map(([secretKey, secretValue]) => ({ secretKey, secretValue })) };
    };
    const server = createServer((request, response) => void response.end(JSON.stringify(answers(request.url ?? ''))));
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const stop = () => {
      server.close();
      server.closeAllConnections();
    };
    t.after(stop);
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    mkdirSync(at('config/toheplay'), { recursive: true });
    const lines = [
      `INFISICAL_URL=${url}`,
      'INFISICAL_CLIENT_ID=i',
      'INFISICAL_CLIENT_SECRET=s',
      'UAT_LISTEN=127.0.0.1',
    ];
    writeFileSync(at('config/toheplay/uat.env'), lines.join('\n'));
    return stop;
  };
  return {
    infisical,
    old,
    next,
    docker,
    setFaults,
    uat,
    keys: () => read<Keys>(`state/${PROJECT}/keys.json`),
    installed: () => read<Installed>(`state/${PROJECT}/installed.json`),
    copyBefore: (of: string) => existsSync(at('state', PROJECT, 'releases', of, 'before.dump')),
  };
}

async function freePort(): Promise<number> {
  const server = createServer().listen(0, '127.0.0.1');
  await new Promise((done) => server.once('listening', done));
  const { port } = server.address() as AddressInfo;
  await new Promise((done) => server.close(done));
  return port;
}

// Side by side: each has a machine of its own, and mostly waits.
describe('pnpm uat', { concurrency: true }, () => {
  test('the public one: from Infisical, never with another code key, and it starts again without Infisical', async (t) => {
    const m = await machine(t);
    const before = await m.uat('public update', m.old);
    assert.match(before.said, /not set up for it: pnpm uat public setup/);
    assert.deepEqual([before.code, m.docker().hasVolume], [1, false]);

    const secrets = {
      'identity-code-key': Buffer.alloc(32, 1).toString('base64url'),
      'oidc-client-id': 'the-client',
      'oidc-client-secret': 'the-secret',
    };
    const stop = await m.infisical(secrets);
    const first = await m.uat('public update', m.old);
    assert.equal(first.code, 0, first.said);
    assert.match(first.said, /https:\/\/toheplay\.io\.vn\/play\/\n/);
    assert.equal(m.keys()?.clientSecret, 'the-secret');

    secrets['oidc-client-secret'] = 'a-renewed-one';
    assert.equal((await m.uat('public update', m.next)).code, 0);
    assert.equal(m.keys()?.clientSecret, 'a-renewed-one');

    const codeKey = secrets['identity-code-key'];
    secrets['identity-code-key'] = Buffer.alloc(32, 2).toString('base64url');
    const other = await m.uat('public update', m.old);
    assert.equal(other.code, 1);
    assert.match(other.said, /not the one this stack was made with/);
    assert.deepEqual([m.docker().up, m.keys()?.codeKey], [m.next, codeKey]);

    stop();
    await m.uat('public down');
    const up = await m.uat('public up');
    assert.equal(up.code, 0, up.said);
    for (const { said } of [first, other, up]) assert.doesNotMatch(said, /the-secret|a-renewed-one/);
    assert.match((await m.uat('public update')).said, /Infisical does not answer/);
    assert.equal(m.docker().up, m.next);
  });

  test('from nothing to a second update: the data is copied before each, and keys stay as they were', async (t) => {
    const m = await machine(t);
    const first = await m.uat('update', m.old);
    assert.equal(first.code, 0, first.said);
    const keys = m.keys();
    assert.ok(keys);
    const second = await m.uat('update', m.next);
    assert.equal(second.code, 0, second.said);
    assert.match(second.said, /the next one/);
    assert.equal(m.docker().up, m.next);
    assert.deepEqual(m.installed(), { current: m.next, previous: m.old });
    assert.deepEqual(m.keys(), keys);
    assert.ok(m.copyBefore(m.next));
  });

  test('a first update that fails leaves nothing behind', async (t) => {
    const m = await machine(t);
    m.setFaults({ migrate: [m.next] });
    const { code, said } = await m.uat('update');
    assert.equal(code, 1);
    assert.match(said, /migrate: failed: no[\s\S]*nothing runs, as before/);
    assert.deepEqual([m.docker().hasVolume, m.keys(), m.installed()], [false, undefined, undefined]);
  });

  test('a second update that fails keeps the data, the keys and what ran', async (t) => {
    const m = await machine(t);
    await m.uat('update', m.old);
    const keys = m.keys();
    const faults: [Faults, RegExp][] = [
      [{ build: true }, /does not build:\nboom[\s\S]*runs on, untouched/],
      // Another Docker than the one that has the data.
      [{ build: true, noVolumeSeen: true }, /does not build/],
      [{ dump: true }, /cannot be copied, so nothing was migrated:\nno space left[\s\S]*runs on, untouched/],
      [{ migrate: [m.next] }, /the migrations failed[\s\S]*runs on, untouched/],
      [{ up: [m.next] }, /the API is unhealthy[\s\S]*is back and runs/],
      // The new release's database is not started before the swap, which can be put back.
      [{ db: [m.next] }, /the database is unhealthy[\s\S]*is back and runs/],
    ];
    for (const [fault, says] of faults) {
      m.setFaults(fault);
      const { code, said } = await m.uat('update');
      const which = JSON.stringify(fault);
      assert.equal(code, 1, which);
      assert.match(said, says, which);
      assert.deepEqual([m.docker().up, m.docker().db, m.docker().hasVolume], [m.old, m.old, true], which);
      assert.deepEqual([m.keys(), m.installed()?.current], [keys, m.old], which);
    }
  });

  test('when the old one does not come back either, the reason is told, not the cleaning up after it', async (t) => {
    const m = await machine(t);
    await m.uat('update', m.old);
    // The new one's containers stay, and Docker does not give up the images they use.
    m.setFaults({ up: [m.next], stuck: [m.old] });
    const { code, said } = await m.uat('update');
    assert.equal(code, 1);
    assert.match(said, /the API is unhealthy[\s\S]*did not come back either: it cannot start/);
    assert.match(said, /some old images stay/);
    assert.deepEqual([m.docker().up, m.docker().hasVolume], [m.next, true]);
  });

  test('interrupted while the new one is proved, it knows which one runs', async (t) => {
    const m = await machine(t);
    await m.uat('update', m.old);
    m.setFaults({ silent: [m.next] });
    assert.equal((await m.uat('update', 'HEAD', () => m.docker().up === m.next)).code, 130);
    assert.deepEqual([m.docker().up, m.installed()?.current], [m.next, m.next]);
    assert.match((await m.uat('status')).said, new RegExp(`${m.next} .* runs`));
  });

  test('up starts what is there after an update that failed past its migrations', async (t) => {
    const m = await machine(t);
    await m.uat('update', m.old);
    m.setFaults({ up: [m.next] });
    await m.uat('update');
    await m.uat('down');
    assert.equal(m.docker().up, undefined);
    // The old one's migrations refuse a database that newer ones have been at.
    m.setFaults({ migrate: [m.old] });
    const { code, said } = await m.uat('up');
    assert.equal(code, 0, said);
    assert.equal(m.docker().up, m.old);
  });
});
