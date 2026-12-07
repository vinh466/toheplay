import { describe, expect, it } from 'vitest';
import {
  createGameMessageSchema,
  DEFAULT_SAVE_BYTES,
  gameMessageSchema,
  hubMessageSchema,
  manifestSchema,
  PROTOCOL_VERSION,
  saveSize,
} from '../src/index.ts';
import { docExamples } from './examples.ts';

const manifest = {
  id: 'hello',
  version: '1.0.0',
  protocol: 1,
  entry: 'index.html',
  title: { vi: 'Xin chào', en: 'Hello' },
  capabilities: ['save'],
};

describe('PROTOCOL_VERSION', () => {
  it('is 1', () => {
    expect(PROTOCOL_VERSION).toBe(1);
  });
});

describe('the examples in the contract doc', () => {
  it('has manifests, and every one is accepted', () => {
    const examples = docExamples('manifest');
    expect(examples.length).toBeGreaterThan(0);
    for (const example of examples) expect(manifestSchema.safeParse(example).error).toBeUndefined();
  });

  it('shows every game message type, and every one is accepted', () => {
    const examples = docExamples('game-to-hub');
    for (const example of examples) expect(gameMessageSchema.safeParse(example).error).toBeUndefined();
    const types = new Set(examples.map((e) => (e as { type: string }).type));
    expect([...types].sort()).toEqual(['hello', 'ready', 'save']);
  });

  it('shows every hub message type, and every one is accepted', () => {
    const examples = docExamples('hub-to-game');
    for (const example of examples) expect(hubMessageSchema.safeParse(example).error).toBeUndefined();
    const types = new Set(examples.map((e) => (e as { type: string }).type));
    expect([...types].sort()).toEqual(['init', 'pause', 'resume', 'saved']);
  });
});

describe('manifestSchema', () => {
  it('applies the default save budget', () => {
    expect(manifestSchema.parse(manifest).budgets).toEqual({ saveBytes: DEFAULT_SAVE_BYTES });
    expect(DEFAULT_SAVE_BYTES).toBe(65536);
  });

  it.each([
    ['an unknown field', { ...manifest, scores: true }],
    ['an unknown field in title', { ...manifest, title: { vi: 'a', en: 'b', fr: 'c' } }],
    ['an unknown field in budgets', { ...manifest, budgets: { saveBytes: 10, sizeBytes: 10 } }],
    ['a wrong protocol', { ...manifest, protocol: 2 }],
    ['a protocol as a string', { ...manifest, protocol: '1' }],
    ['an id that is not kebab-case', { ...manifest, id: 'Hello_World' }],
    ['an id with a double hyphen', { ...manifest, id: 'hello--world' }],
    ['a version that is not semver', { ...manifest, version: 'v1.0' }],
    ['an absolute entry', { ...manifest, entry: '/index.html' }],
    ['an entry with a scheme', { ...manifest, entry: 'https://example.com/index.html' }],
    ['an entry leaving the folder', { ...manifest, entry: '../index.html' }],
    ['an entry that is not HTML', { ...manifest, entry: 'main.js' }],
    ['an unknown capability', { ...manifest, capabilities: ['save', 'rooms'] }],
    ['a repeated capability', { ...manifest, capabilities: ['save', 'save'] }],
    ['an empty title', { ...manifest, title: { vi: '', en: 'Hello' } }],
    ['a missing title', { ...manifest, title: undefined }],
    ['a zero save budget', { ...manifest, budgets: { saveBytes: 0 } }],
  ])('refuses %s', (_, value) => {
    expect(manifestSchema.safeParse(value).success).toBe(false);
  });

  it('accepts a nested entry and a game without capabilities', () => {
    expect(manifestSchema.safeParse({ ...manifest, entry: 'play/index.html', capabilities: [] }).success).toBe(true);
  });
});

describe('message schemas', () => {
  const hello = { tohe: true, type: 'hello', protocol: 1, id: 'hello', version: '1.0.0' };
  const init = { tohe: true, type: 'init', protocol: 1, seed: 42, save: null, locale: 'vi', muted: false };

  it.each([
    ['an unknown type', { tohe: true, type: 'scores' }],
    ['a message without the marker', { type: 'ready' }],
    ['a marker that is not true', { tohe: 'yes', type: 'ready' }],
    ['an unknown field', { tohe: true, type: 'ready', extra: 1 }],
    ['a wrong protocol in hello', { ...hello, protocol: 2 }],
    ['a save without a request id', { tohe: true, type: 'save', data: { a: 1 } }],
    ['a save of null', { tohe: true, type: 'save', requestId: '1', data: null }],
    ['a save that is not JSON', { tohe: true, type: 'save', requestId: '1', data: { f: () => 1 } }],
    ['a hub message', init],
    ['a string', 'hello'],
    ['null', null],
  ])('game → hub refuses %s', (_, value) => {
    expect(gameMessageSchema.safeParse(value).success).toBe(false);
  });

  it.each([
    ['an unknown type', { tohe: true, type: 'theme' }],
    ['an unknown field', { tohe: true, type: 'pause', extra: 1 }],
    ['a wrong protocol in init', { ...init, protocol: 0 }],
    ['a seed that is not a 32-bit unsigned integer', { ...init, seed: 2 ** 32 }],
    ['a negative seed', { ...init, seed: -1 }],
    ['an unknown locale', { ...init, locale: 'fr' }],
    ['a failed save without an error code', { tohe: true, type: 'saved', requestId: '1', ok: false }],
    ['an unknown error code', { tohe: true, type: 'saved', requestId: '1', ok: false, error: 'nope' }],
    ['an error code on success', { tohe: true, type: 'saved', requestId: '1', ok: true, error: 'invalid' }],
    ['a game message', hello],
  ])('hub → game refuses %s', (_, value) => {
    expect(hubMessageSchema.safeParse(value).success).toBe(false);
  });

  it('accepts the largest seed', () => {
    expect(hubMessageSchema.safeParse({ ...init, seed: 2 ** 32 - 1 }).success).toBe(true);
  });

  it('refuses a save over the budget and accepts one that fits exactly', () => {
    const data = { text: 'é'.repeat(10) }; // 2 bytes per é in UTF-8
    const size = saveSize(data);
    expect(size).toBe(JSON.stringify(data).length + 10);
    const message = { tohe: true, type: 'save', requestId: '7', data };
    expect(createGameMessageSchema(size).safeParse(message).success).toBe(true);
    expect(createGameMessageSchema(size - 1).safeParse(message).success).toBe(false);
  });

  it('refuses a save over the default budget', () => {
    const data = 'x'.repeat(DEFAULT_SAVE_BYTES);
    expect(gameMessageSchema.safeParse({ tohe: true, type: 'save', requestId: '1', data }).success).toBe(false);
    const fits = 'x'.repeat(DEFAULT_SAVE_BYTES - 2); // two bytes for the JSON quotes
    expect(gameMessageSchema.safeParse({ tohe: true, type: 'save', requestId: '1', data: fits }).success).toBe(true);
  });

  it('counts astral characters as four bytes', () => {
    expect(saveSize('😀')).toBe(6);
  });
});
