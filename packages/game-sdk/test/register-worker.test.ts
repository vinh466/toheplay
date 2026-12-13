// Registration of the game's worker (packet K5c, O5): only online, only where service workers exist, never throwing.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerWorker } from '../src/register-worker.ts';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('registerWorker', () => {
  it('registers the worker with its default scope when the page is online', async () => {
    const register = vi.fn(() => Promise.resolve({} as ServiceWorkerRegistration));
    expect(await registerWorker('./sw.js', { onLine: true, serviceWorker: { register } })).toBe('registered');
    expect(register).toHaveBeenCalledWith('./sw.js');
  });

  it('skips when the page is offline, or the browser offers no service workers', async () => {
    const register = vi.fn(() => Promise.resolve({} as ServiceWorkerRegistration));
    expect(await registerWorker('./sw.js', { onLine: false, serviceWorker: { register } })).toBe('skipped');
    expect(await registerWorker('./sw.js', { onLine: true })).toBe('skipped');
    expect(await registerWorker('./sw.js', undefined)).toBe('skipped');
    expect(register).not.toHaveBeenCalled();
  });

  it('turns a failure into a warning, and never rejects', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const register = () => Promise.reject(new TypeError('404'));
    expect(await registerWorker('./sw.js', { onLine: true, serviceWorker: { register } })).toBe('failed');
    expect(warn).toHaveBeenCalledOnce();
  });
});
