// How the dev form builds, and what it reads of others (dev/build.ts, shared.ts, prod-headers.ts, games.ts).
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { buildGame, readable } from '../../dev/build.ts';
import { knownGames, sourceGames } from '../../dev/games.ts';
import { repoRoot } from '../../dev/place.ts';
import { playersHeaders, readPlayersHeaders } from '../../dev/prod-headers.ts';
import { freeFrom, publishedPorts } from '../../dev/shared.ts';

// Real builds, some of them processes, which take their time on a machine with much to do.
vi.setConfig({ testTimeout: 60_000 });

const root = mkdtempSync(join(tmpdir(), 'toheplay-dev-test-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe('a game without a Vite config', () => {
  const folder = join(root, 'games/other');
  mkdirSync(folder, { recursive: true });
  const script = (code: string) =>
    writeFileSync(join(folder, 'package.json'), JSON.stringify({ scripts: { build: `node -e "${code}"` } }));

  it('is built by its own script, and what counts is its dist', async () => {
    script(
      "fs.mkdirSync('dist/assets',{recursive:true});fs.writeFileSync('dist/index.html','hi');fs.writeFileSync('dist/assets/a.js','1')",
    );
    const files = await buildGame(folder, root);
    expect([...files.keys()].sort()).toEqual(['assets/a.js', 'index.html']);
    expect(files.get('index.html')?.toString()).toBe('hi');
  });

  it('says in its own words why it does not build', async () => {
    script("console.error(process.cwd()+'/main.x:3: no such word');process.exit(1)");
    await expect(buildGame(folder, root)).rejects.toThrow('games/other/main.x:3: no such word');
  });
});

describe('a game with Vite', () => {
  it('is built in memory, and an error names the file and the line', async () => {
    const folder = join(root, 'games/vite');
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, 'vite.config.ts'), `export default { root: ${JSON.stringify(folder)} };`);
    writeFileSync(join(folder, 'index.html'), '<script type="module" src="./main.js"></script>');
    writeFileSync(join(folder, 'main.js'), 'console.log("xin chao");\n');
    const files = await buildGame(folder, root);
    const code = [...files].find(([name]) => name.endsWith('.js'))?.[1].toString();
    expect(code).toContain('xin chao');

    writeFileSync(join(folder, 'main.js'), 'const a = 1;\nconst b = ;\n');
    await expect(buildGame(folder, root)).rejects.toThrow(/games\/vite\/main\.js:2/);
  });
});

it('an error is shown without colours, without the tools’ trace, and with short paths', () => {
  const text = `\u001b[31mNo such name\u001b[39m\n\n  ${root}/games/a.ts:3:5\n    at build (/x/node_modules/y.js:1:1)\n`;
  expect(readable(text, root)).toBe('No such name\n  games/a.ts:3:5');
  expect(readable('x\n'.repeat(99), root).split('\n')).toHaveLength(16);
});

describe('the shared parts', () => {
  it('are found by what Docker says', () => {
    const lines = [
      'postgres 127.0.0.1:55433->5432/tcp',
      'idp 0.0.0.0:7500->8080/tcp, [::]:7500->8080/tcp',
      'caddy 127.0.0.1:7443->7443/tcp',
    ].join('\n');
    expect(publishedPorts(lines)).toEqual({ postgres: 55433, idp: 7500 });
    expect(publishedPorts('')).toEqual({});
    // Up, but not published: as good as not there.
    expect(publishedPorts('postgres 5432/tcp')).toEqual({});
  });

  it('take a port nobody has', async () => {
    const { createServer } = await import('node:net');
    const server = createServer();
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const { port } = server.address() as { port: number };
    expect(await freeFrom(port)).toBeGreaterThan(port);
    await new Promise((done) => server.close(done));
  });
});

describe("prod's headers", () => {
  const origins = ['http://game-a.x.localhost:1', 'http://game-b.x.localhost:1'];

  it('are read from the image’s own file, with the games of this form', () => {
    const headers = readPlayersHeaders(repoRoot, origins);
    expect(headers['Content-Security-Policy']).toContain(`frame-src ${origins.join(' ')}`);
    expect(headers['X-Content-Type-Options']).toBe('nosniff');
    expect(JSON.stringify(headers)).not.toContain('{$');
    expect(headers).not.toHaveProperty('Server');
  });

  it('are an error when they cannot be read, and never fewer', () => {
    expect(() => playersHeaders('(other) {\n}\n', origins)).toThrow('players_headers');
    expect(() => playersHeaders('(players_headers) {\n\theader {\n\t\tX-A b\n\t}\n}\n', origins)).toThrow('Policy');
  });
});

it('the games are those with a manifest, and the API learns what each may save', () => {
  const games = sourceGames(repoRoot);
  expect(games.map(({ manifest }) => manifest.id)).toEqual(
    expect.arrayContaining(['hello', 'hex-defense', 'tap-merge']),
  );
  expect(knownGames(games)).toMatch(/^[a-z0-9-]+:\d+(,[a-z0-9-]+:\d+)*$/);
  const dir = join(root, 'manifests');
  mkdirSync(join(dir, 'games/broken'), { recursive: true });
  writeFileSync(join(dir, 'games/broken/game.json'), '{');
  expect(sourceGames(dir)).toEqual([]);
});
