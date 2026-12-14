// Registration of the game's worker (packet K5c, O5): from the game's folder whatever folder the entry is in, only
// online, only where service workers exist, never throwing.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerWorker, workerLocation } from '../src/register-worker.ts';

afterEach(() => {
  vi.restoreAllMocks();
});

const GAME = 'https://hello.games.example';
const where = { script: `${GAME}/0.1.0/sw.js`, scope: `${GAME}/0.1.0/` };

describe('workerLocation', () => {
  it('finds sw.js at the top of the folder for an entry at the top', () => {
    expect(workerLocation('index.html', `${GAME}/0.1.0/index.html#hub=x`)).toEqual(where);
  });

  it('finds the same worker and scope for a nested entry', () => {
    expect(workerLocation('play/index.html', `${GAME}/0.1.0/play/index.html#hub=x`)).toEqual(where);
    expect(workerLocation('a/b/start.html', `${GAME}/0.1.0/a/b/start.html?x=1`)).toEqual(where);
  });

  it('resolves a worker the game names against the folder', () => {
    expect(workerLocation('play/index.html', `${GAME}/0.1.0/play/index.html`, 'offline/worker.js')).toEqual({
      script: `${GAME}/0.1.0/offline/worker.js`,
      scope: `${GAME}/0.1.0/`,
    });
  });
});

describe('registerWorker', () => {
  it('registers the worker with the folder as its scope when the page is online', async () => {
    const register = vi.fn(() => Promise.resolve({} as ServiceWorkerRegistration));
    expect(await registerWorker(where, { onLine: true, serviceWorker: { register } })).toBe('registered');
    expect(register).toHaveBeenCalledWith(where.script, { scope: where.scope });
  });

  it('skips when the page is offline, or the browser offers no service workers', async () => {
    const register = vi.fn(() => Promise.resolve({} as ServiceWorkerRegistration));
    expect(await registerWorker(where, { onLine: false, serviceWorker: { register } })).toBe('skipped');
    expect(await registerWorker(where, { onLine: true })).toBe('skipped');
    expect(await registerWorker(where, undefined)).toBe('skipped');
    expect(register).not.toHaveBeenCalled();
  });

  it('turns a failure into a warning, and never rejects', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const register = () => Promise.reject(new TypeError('404'));
    expect(await registerWorker(where, { onLine: true, serviceWorker: { register } })).toBe('failed');
    expect(warn).toHaveBeenCalledOnce();
  });
});
