import { describe, expect, it } from 'vitest';
import { GAME_HOST_PREFIX, MAX_ID_LENGTH, manifestSchema, readGameMessage, SAVE_TIMEOUT_MS } from '../src/index.ts';

const save = (data: unknown, requestId: unknown = '7') => ({ tohe: true, type: 'save', requestId, data });

describe('readGameMessage', () => {
  it('reads a valid message, dropping fields it does not know', () => {
    expect(readGameMessage({ tohe: true, type: 'ready', extra: 1 }, 100)).toEqual({
      kind: 'message',
      message: { tohe: true, type: 'ready' },
    });
    expect(readGameMessage(save({ taps: 1 }), 100)).toEqual({ kind: 'message', message: save({ taps: 1 }) });
  });

  it('refuses a save over the budget with too-large, and answers its requestId', () => {
    expect(readGameMessage(save({ text: 'x'.repeat(100) }), 100)).toEqual({
      kind: 'refused',
      requestId: '7',
      error: 'too-large',
    });
  });

  it.each([
    ['null data', null],
    ['missing data', undefined],
    ['data that is not JSON', { when: new Date(0) }],
    ['an own __proto__ key', JSON.parse('{"__proto__": 1}')],
  ])('refuses a save with %s as invalid', (_, data) => {
    expect(readGameMessage(save(data), 1000)).toEqual({ kind: 'refused', requestId: '7', error: 'invalid' });
  });

  it.each([
    ['a save without a readable requestId', save({ a: 1 }, '')],
    ['a save with a requestId over 64 characters', save({ a: 1 }, 'x'.repeat(65))],
    ['a save with a numeric requestId', save({ a: 1 }, 7)],
    ['a save without the marker', { type: 'save', requestId: '1', data: { a: 1 } }],
    ['an unknown type', { tohe: true, type: 'scores' }],
    ['a hello with another protocol', { tohe: true, type: 'hello', protocol: 2, id: 'a', version: '1.0.0' }],
    ['a hub message', { tohe: true, type: 'pause' }],
    ['a string', 'save'],
    ['null', null],
    ['an array', [save({ a: 1 })]],
  ])('ignores %s', (_, raw) => {
    expect(readGameMessage(raw, 1000)).toEqual({ kind: 'ignore' });
  });
});

describe('the numbers of K5a', () => {
  it('limits an id to 58 characters, so game-<id> is one DNS label (ADR-0010)', () => {
    expect(MAX_ID_LENGTH).toBe(58);
    const manifest = {
      id: 'a'.repeat(58),
      version: '1.0.0',
      protocol: 1,
      entry: 'index.html',
      title: { vi: 'a', en: 'a' },
      capabilities: [],
    };
    expect(manifestSchema.safeParse(manifest).success).toBe(true);
    expect(manifestSchema.safeParse({ ...manifest, id: 'a'.repeat(59) }).success).toBe(false);
    // RFC 1035 §2.3.4 and §2.3.1: a label is at most 63 characters, letters, digits and inner hyphens.
    const label = `${GAME_HOST_PREFIX}${'a'.repeat(MAX_ID_LENGTH)}`;
    expect(label).toHaveLength(63);
    expect(label).toMatch(/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/);
  });

  it('gives save() 10 s to settle', () => {
    expect(SAVE_TIMEOUT_MS).toBe(10_000);
  });
});
