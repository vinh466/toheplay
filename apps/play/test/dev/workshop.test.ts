// The API as a process of its own, and what the form says of itself, in a repository made up here (dev/api.ts,
// workshop.ts).
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { Api } from '../../dev/api.ts';
import { ask } from '../../dev/ask.ts';
import { Workshop } from '../../dev/workshop.ts';

// Processes are started here one after the other, which takes its time on a machine with much to do.
vi.setConfig({ testTimeout: 60_000 });
const SOON = { timeout: 30_000 };

const root = mkdtempSync(join(tmpdir(), 'toheplay-dev-test-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
const write = (path: string, text: string) => {
  mkdirSync(join(root, path, '..'), { recursive: true });
  writeFileSync(join(root, path), text);
};

/** Ready at once; it dies when it is told to, with some words. */
const API = `
import { createServer } from 'node:http';
createServer((request, response) => {
  if (request.url === '/die') { console.error('Error: the pool is empty'); process.exit(3); }
  response.end('ok');
}).listen(Number(process.env.TOHE_API_PORT), '127.0.0.1');
`;
write('apps/api/src/migrate.ts', '');
write('apps/api/src/main.ts', API);
write('packages/contract/src/index.ts', 'old');
write('packages/contract/test/a.test.ts', 'old');
write('packages/game-kit/src/index.ts', 'old');
mkdirSync(join(root, 'games'));

describe('the API', () => {
  it('that ended by itself comes back for the next who asks, with its last words', async () => {
    vi.spyOn(process.stdout, 'write').mockReturnValue(true);
    const api = new Api(root, {});
    const work = new Workshop(root, api, () => {});
    const standing = async () => (await work.fresh(work.api)).find(({ id }) => id === 'api');
    const kill = () => ask(`http://localhost:${api.port}/die`).catch(() => {});
    try {
      const first = await standing();
      expect(first).toMatchObject({ error: undefined });
      expect(first).not.toHaveProperty('died');
      await kill();
      await expect.poll(() => api.deaths, SOON).toBe(1);
      const second = await standing();
      expect(second?.build).not.toBe(first?.build);
      expect(second?.died).toContain('Error: the pool is empty');
      expect((await ask(`http://localhost:${api.port}/`)).body).toBe('ok');

      // One that is replaced for a change did not die.
      write('apps/api/src/main.ts', `${API}// changed`);
      expect(await standing()).not.toHaveProperty('died');
      expect(api.deaths).toBe(1);
    } finally {
      await api.close();
      vi.restoreAllMocks();
    }
  });
});

describe('the form', () => {
  it('says that it is old while the packages it loaded are others than at its start', async () => {
    const work = new Workshop(root, new Api(root, {}), () => {});
    const own = async () => (await work.fresh()).find(({ id }) => id === 'dev')?.error;
    expect(await own()).toBeUndefined();
    write('packages/contract/test/a.test.ts', 'new');
    expect(await own()).toBeUndefined();
    write('packages/contract/src/index.ts', 'new');
    expect(await own()).toMatch(/packages\/contract changed[\s\S]*pnpm dev/);
    expect(await own()).toBeDefined();
    write('packages/contract/src/index.ts', 'old');
    expect(await own()).toBeUndefined();
  });
});
