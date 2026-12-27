import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { networkNotes, resultsFolder, testWorkers } from '../conformance/playwright.ts';

describe('testWorkers', () => {
  it("is 4 on a developer's machine and Playwright's own choice in CI", () => {
    expect(testWorkers({})).toBe(4);
    expect(testWorkers({ CI: 'true' })).toBe('50%');
  });

  it('follows TOHE_TEST_WORKERS everywhere', () => {
    expect(testWorkers({ TOHE_TEST_WORKERS: '2' })).toBe(2);
    expect(testWorkers({ CI: 'true', TOHE_TEST_WORKERS: '1' })).toBe(1);
  });

  it.each(['0', '-1', '50%', 'many'])('refuses %s', (value) => {
    expect(() => testWorkers({ TOHE_TEST_WORKERS: value })).toThrow('TOHE_TEST_WORKERS');
  });
});

describe('resultsFolder', () => {
  it("is the folder CI uploads, and this checkout's own elsewhere", () => {
    expect(resultsFolder('play-e2e', { CI: 'true' })).toBe(join(tmpdir(), 'toheplay-play-e2e-results'));
    expect(resultsFolder('play-e2e', {})).toBe(resolve('../../.dev/toheplay-play-e2e-results'));
  });
});

describe('networkNotes', () => {
  const failed = [
    { title: 'a', from: 100, to: 200 },
    { title: 'b', from: 300, to: 400 },
  ];

  it('names the failed tests during which an address changed, and the change', () => {
    const notes = networkNotes(failed, [{ at: 350, what: 'br-1 172.20.0.1/16 appeared' }]);
    expect(notes[0]).toContain('1 of 2 failed tests');
    expect(notes.slice(2)).toEqual(['  b (br-1 172.20.0.1/16 appeared)']);
  });

  it('says nothing when no address changed during a failure', () => {
    expect(networkNotes(failed, [])).toEqual([]);
    expect(networkNotes(failed, [{ at: 250, what: 'x' }])).toEqual([]);
    expect(networkNotes([], [{ at: 250, what: 'x' }])).toEqual([]);
  });
});
