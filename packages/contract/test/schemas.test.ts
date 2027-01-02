import { describe, expect, it } from 'vitest';
import {
  createGameMessageSchema,
  DEFAULT_SAVE_BYTES,
  exactGameMessageSchema,
  exactHubMessageSchema,
  gameMessageSchema,
  hubMessageSchema,
  inspectSaveData,
  MAX_SAVE_BYTES,
  MAX_SAVE_DEPTH,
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

/** `depth` arrays nested in each other: `[[[…]]]`. Built without recursion. */
function nested(depth: number): unknown {
  let value: unknown = 0;
  for (let i = 0; i < depth; i++) value = [value];
  return value;
}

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

  it('shows every game message type, and every one is exact', () => {
    const examples = docExamples('game-to-hub');
    for (const example of examples) expect(exactGameMessageSchema().safeParse(example).error).toBeUndefined();
    for (const example of examples) expect(gameMessageSchema.safeParse(example).error).toBeUndefined();
    const types = new Set(examples.map((e) => (e as { type: string }).type));
    expect([...types].sort()).toEqual(['backed', 'hello', 'invite', 'language', 'leave', 'ready', 'save', 'sound']);
  });

  it('shows every hub message type, and every one is exact', () => {
    const examples = docExamples('hub-to-game');
    for (const example of examples) expect(exactHubMessageSchema.safeParse(example).error).toBeUndefined();
    for (const example of examples) expect(hubMessageSchema.safeParse(example).error).toBeUndefined();
    const types = new Set(examples.map((e) => (e as { type: string }).type));
    expect([...types].sort()).toEqual(['back', 'init', 'pause', 'resume', 'saved', 'settings']);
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
    ['an id over 58 characters, so game-<id> stays one DNS label', { ...manifest, id: 'a'.repeat(59) }],
    ['a version that is not semver', { ...manifest, version: 'v1.0' }],
    ['a version over 64 characters', { ...manifest, version: `1.0.0-${'a'.repeat(59)}` }],
    ['an absolute entry', { ...manifest, entry: '/index.html' }],
    ['an entry with a scheme', { ...manifest, entry: 'https://example.com/index.html' }],
    ['an entry leaving the folder', { ...manifest, entry: '../index.html' }],
    ['an entry that is not HTML', { ...manifest, entry: 'main.js' }],
    ['an unknown capability', { ...manifest, capabilities: ['save', 'rooms'] }],
    ['a repeated capability', { ...manifest, capabilities: ['save', 'save'] }],
    ['an empty title', { ...manifest, title: { vi: '', en: 'Hello' } }],
    ['a title over 80 characters', { ...manifest, title: { vi: 'Xin chào', en: 'a'.repeat(81) } }],
    ['a missing title', { ...manifest, title: undefined }],
    ['a zero save budget', { ...manifest, budgets: { saveBytes: 0 } }],
    ['a save budget over 1 MiB', { ...manifest, budgets: { saveBytes: MAX_SAVE_BYTES + 1 } }],
    ['an unknown orientation', { ...manifest, orientation: 'upside-down' }],
    ['an unknown screen', { ...manifest, screen: 'half' }],
    ['a cover leaving the folder', { ...manifest, cover: '../cover.png' }],
    ['an absolute cover', { ...manifest, cover: '/cover.png' }],
    ['a cover with a scheme', { ...manifest, cover: 'https://example.com/cover.png' }],
    ['a cover that is not an image', { ...manifest, cover: 'cover.html' }],
    ['a poster leaving the folder', { ...manifest, poster: '../poster.webp' }],
    ['a logo that is not an image', { ...manifest, logo: 'logo.html' }],
    ['a hook without English', { ...manifest, hook: { vi: 'Một dòng.' } }],
    ['an empty hook', { ...manifest, hook: { vi: '', en: 'One line.' } }],
    ['a file on demand outside the folder', { ...manifest, onDemand: ['../day.mp3'] }],
    ['an absolute file on demand', { ...manifest, onDemand: ['/day.mp3'] }],
    ['a file on demand with a scheme', { ...manifest, onDemand: ['https://example.com/day.mp3'] }],
    ['a hidden file on demand', { ...manifest, onDemand: ['assets/.day.mp3'] }],
    ['a folder on demand', { ...manifest, onDemand: ['assets/'] }],
    ['a * for a folder', { ...manifest, onDemand: ['*/day.mp3'] }],
    ['a * for any number of folders', { ...manifest, onDemand: ['assets/**/day.mp3'] }],
    ['one file on demand that is not in a list', { ...manifest, onDemand: 'day.mp3' }],
    ['a hook over 60 characters', { ...manifest, hook: { vi: 'Một dòng.', en: 'a'.repeat(61) } }],
  ])('refuses %s', (_, value) => {
    expect(manifestSchema.safeParse(value).success).toBe(false);
  });

  it('accepts the longest id, version and title, and the largest save budget', () => {
    const longest = {
      ...manifest,
      id: 'a'.repeat(58),
      version: `1.0.0-${'a'.repeat(58)}`,
      title: { vi: 'á'.repeat(80), en: 'a'.repeat(80) },
      budgets: { saveBytes: MAX_SAVE_BYTES },
    };
    expect(manifestSchema.safeParse(longest).error).toBeUndefined();
    expect(MAX_SAVE_BYTES).toBe(1_048_576);
  });

  it('defaults the orientation to any, and takes a cover and a hook (ADR-0013)', () => {
    expect(manifestSchema.parse(manifest).orientation).toBe('any');
    const full = {
      ...manifest,
      orientation: 'landscape',
      cover: 'img/cover.webp',
      hook: { vi: 'á'.repeat(60), en: 'a'.repeat(60) },
    };
    expect(manifestSchema.parse(full)).toMatchObject({ orientation: 'landscape', cover: 'img/cover.webp' });
  });

  it('leaves the hub its bar unless the game asks for the whole screen (ADR-0018)', () => {
    expect(manifestSchema.parse(manifest).screen).toBe('bar');
    expect(manifestSchema.parse({ ...manifest, screen: 'whole' }).screen).toBe('whole');
  });

  it('takes a poster and a logo, and needs neither', () => {
    const pictures = { poster: 'poster.webp', logo: 'img/logo.svg' };
    expect(manifestSchema.parse({ ...manifest, ...pictures })).toMatchObject(pictures);
    expect(manifestSchema.parse(manifest)).not.toHaveProperty('poster');
  });

  it('takes the names of files fetched on demand, and needs none (ADR-0019)', () => {
    const onDemand = ['assets/day-*.mp3', 'music/night.mp3', '*.mp4', 'film'];
    expect(manifestSchema.parse({ ...manifest, onDemand }).onDemand).toEqual(onDemand);
    expect(manifestSchema.parse(manifest)).not.toHaveProperty('onDemand');
  });

  it('accepts a nested entry and a game without capabilities', () => {
    expect(manifestSchema.safeParse({ ...manifest, entry: 'play/index.html', capabilities: [] }).success).toBe(true);
  });
});

describe('message schemas', () => {
  const hello = { tohe: true, type: 'hello', protocol: 1, id: 'hello', version: '1.0.0' };
  const init = {
    tohe: true,
    type: 'init',
    protocol: 1,
    seed: 42,
    save: null,
    locale: 'vi',
    muted: false,
    theme: 'light',
  };
  const settings = { tohe: true, type: 'settings', theme: 'dark', muted: true };

  it.each([
    ['an unknown type', { tohe: true, type: 'scores' }],
    ['a message without the marker', { type: 'ready' }],
    ['a marker that is not true', { tohe: 'yes', type: 'ready' }],
    ['a wrong protocol in hello', { ...hello, protocol: 2 }],
    ['a save without a request id', { tohe: true, type: 'save', data: { a: 1 } }],
    ['a save of null', { tohe: true, type: 'save', requestId: '1', data: null }],
    ['a save that is not JSON', { tohe: true, type: 'save', requestId: '1', data: { f: () => 1 } }],
    ['a sound without muted', { tohe: true, type: 'sound' }],
    ['a language we do not have', { tohe: true, type: 'language', locale: 'fr' }],
    ['a backed without stay', { tohe: true, type: 'backed', requestId: '1' }],
    ['a backed without a request id', { tohe: true, type: 'backed', stay: true }],
    ['a hub message', init],
    ['a string', 'hello'],
    ['null', null],
  ])('game → hub refuses %s', (_, value) => {
    expect(gameMessageSchema.safeParse(value).success).toBe(false);
    expect(exactGameMessageSchema().safeParse(value).success).toBe(false);
  });

  it.each([
    ['an unknown type', { tohe: true, type: 'theme' }],
    ['a wrong protocol in init', { ...init, protocol: 0 }],
    ['a seed that is not a 32-bit unsigned integer', { ...init, seed: 2 ** 32 }],
    ['a negative seed', { ...init, seed: -1 }],
    ['an unknown locale', { ...init, locale: 'fr' }],
    ['an unknown theme in init', { ...init, theme: 'dim' }],
    ['settings without muted', { tohe: true, type: 'settings', theme: 'dark' }],
    ['settings with an unknown theme', { ...settings, theme: 'dim' }],
    ['a back without a request id', { tohe: true, type: 'back' }],
    ['insets with a side missing', { ...init, insets: { top: 47, right: 0, bottom: 34 } }],
    ['insets below zero', { ...settings, insets: { top: -1, right: 0, bottom: 0, left: 0 } }],
    ['a failed save without an error code', { tohe: true, type: 'saved', requestId: '1', ok: false }],
    ['a game message', hello],
  ])('hub → game refuses %s', (_, value) => {
    expect(hubMessageSchema.safeParse(value).success).toBe(false);
    expect(exactHubMessageSchema.safeParse(value).success).toBe(false);
  });

  it('readers strip unknown fields, so a newer sender can add optional ones', () => {
    expect(gameMessageSchema.parse({ tohe: true, type: 'ready', extra: 1 })).toEqual({ tohe: true, type: 'ready' });
    expect(gameMessageSchema.parse({ ...hello, engine: 'x' })).toEqual(hello);
    expect(hubMessageSchema.parse({ ...init, contrast: 'more' })).toEqual(init);
    expect(hubMessageSchema.parse({ ...settings, contrast: 'more' })).toEqual(settings);
    expect(hubMessageSchema.parse({ tohe: true, type: 'pause', reason: 'menu' })).toEqual({
      tohe: true,
      type: 'pause',
    });
  });

  it('exact schemas refuse unknown fields, which a sender must not send', () => {
    expect(exactGameMessageSchema().safeParse({ tohe: true, type: 'ready', extra: 1 }).success).toBe(false);
    expect(exactGameMessageSchema().safeParse({ ...hello, engine: 'x' }).success).toBe(false);
    expect(exactHubMessageSchema.safeParse({ ...init, contrast: 'more' }).success).toBe(false);
    expect(exactHubMessageSchema.safeParse({ ...settings, contrast: 'more' }).success).toBe(false);
    expect(exactHubMessageSchema.safeParse({ tohe: true, type: 'pause', reason: 'menu' }).success).toBe(false);
  });

  it('readers take any error code; exact schemas only the listed ones', () => {
    const saved = { tohe: true, type: 'saved', requestId: '1', ok: false, error: 'rate-limited' };
    expect(hubMessageSchema.parse(saved)).toEqual(saved);
    expect(exactHubMessageSchema.safeParse(saved).success).toBe(false);
    expect(exactHubMessageSchema.safeParse({ ...saved, error: 'storage-failed' }).success).toBe(true);
    const okWithError = { tohe: true, type: 'saved', requestId: '1', ok: true, error: 'invalid' };
    expect(exactHubMessageSchema.safeParse(okWithError).success).toBe(false);
  });

  it('readers take an init without a theme, from a hub before ADR-0013; exact schemas do not', () => {
    const { theme: _, ...old } = init;
    expect(hubMessageSchema.parse(old)).toEqual(old);
    expect(exactHubMessageSchema.safeParse(old).success).toBe(false);
  });

  it('takes insets in init and settings, and needs them in neither (ADR-0018)', () => {
    const insets = { top: 47, right: 0, bottom: 33.5, left: 0 };
    for (const message of [
      { ...init, insets },
      { ...settings, insets },
    ]) {
      expect(hubMessageSchema.parse(message)).toEqual(message);
      expect(exactHubMessageSchema.safeParse(message).error).toBeUndefined();
      const newer = { ...message, insets: { ...insets, fold: 8 } };
      expect(hubMessageSchema.parse(newer)).toEqual(message);
      expect(exactHubMessageSchema.safeParse(newer).success).toBe(false);
    }
  });

  it('accepts the largest seed', () => {
    expect(hubMessageSchema.safeParse({ ...init, seed: 2 ** 32 - 1 }).success).toBe(true);
  });
});

describe('save data', () => {
  const save = (data: unknown) => ({ tohe: true, type: 'save', requestId: '7', data });

  it('refuses a save over the budget and accepts one that fits exactly', () => {
    const data = { text: 'é'.repeat(10) }; // 2 bytes per é in UTF-8
    const size = saveSize(data);
    expect(size).toBe(JSON.stringify(data).length + 10);
    expect(createGameMessageSchema(size).safeParse(save(data)).success).toBe(true);
    expect(createGameMessageSchema(size - 1).safeParse(save(data)).success).toBe(false);
    expect(inspectSaveData(data, size - 1)).toBe('too-large');
  });

  it('refuses a save over the default budget', () => {
    expect(gameMessageSchema.safeParse(save('x'.repeat(DEFAULT_SAVE_BYTES))).success).toBe(false);
    const fits = 'x'.repeat(DEFAULT_SAVE_BYTES - 2); // two bytes for the JSON quotes
    expect(gameMessageSchema.safeParse(save(fits)).success).toBe(true);
  });

  it('counts astral characters as four bytes', () => {
    expect(saveSize('😀')).toBe(6);
  });

  it('counts the raw input exactly as saveSize does', () => {
    const samples = [
      0,
      -0,
      1.5e-7,
      true,
      false,
      'a"b\\c\n\u0001😀é',
      [],
      {},
      [null, [1, [2, { a: [] }]], 'x'],
      { a: 1, 'b"': { c: [true, false, null] }, é: '' },
    ];
    for (const data of samples) {
      expect(inspectSaveData(data, saveSize(data))).toBeUndefined();
      expect(inspectSaveData(data, saveSize(data) - 1)).toBe('too-large');
    }
  });

  it('refuses an own __proto__ key, which parsing would drop before the size check', () => {
    const data: unknown = JSON.parse(`{"__proto__": "${'x'.repeat(1_000_000)}", "a": 1}`);
    expect(Object.hasOwn(structuredClone(data) as object, '__proto__')).toBe(true);
    expect(gameMessageSchema.safeParse(save(data)).success).toBe(false);
    expect(createGameMessageSchema(MAX_SAVE_BYTES * 2).safeParse(save(data)).success).toBe(false);
    expect(inspectSaveData(JSON.parse('{"a": {"__proto__": 1}}'), MAX_SAVE_BYTES)).toBe('invalid');
  });

  it(`accepts ${MAX_SAVE_DEPTH} levels of nesting and refuses ${MAX_SAVE_DEPTH + 1}`, () => {
    expect(MAX_SAVE_DEPTH).toBe(64);
    expect(gameMessageSchema.safeParse(save(nested(MAX_SAVE_DEPTH))).success).toBe(true);
    expect(gameMessageSchema.safeParse(save(nested(MAX_SAVE_DEPTH + 1))).success).toBe(false);
    expect(inspectSaveData(nested(MAX_SAVE_DEPTH + 1), MAX_SAVE_BYTES)).toBe('invalid');
  });

  it('refuses 10,000 levels of nesting without throwing, in save and in init', () => {
    const deep = nested(10_000);
    expect(() => gameMessageSchema.safeParse(save(deep))).not.toThrow();
    expect(gameMessageSchema.safeParse(save(deep)).success).toBe(false);
    const init = { tohe: true, type: 'init', protocol: 1, seed: 1, save: deep, locale: 'vi', muted: false };
    expect(hubMessageSchema.safeParse(init).success).toBe(false);
  });

  it('refuses a cycle and values that are not JSON', () => {
    const cycle: unknown[] = [];
    cycle.push(cycle);
    expect(inspectSaveData(cycle, MAX_SAVE_BYTES)).toBe('invalid');
    // biome-ignore lint/suspicious/noSparseArray: a hole is what this checks
    for (const bad of [undefined, Number.NaN, Number.POSITIVE_INFINITY, [1, , 3], new Date(0), { a: undefined }]) {
      expect(inspectSaveData(bad, MAX_SAVE_BYTES)).toBe('invalid');
    }
  });

  it('stops counting a wide shared structure at the budget', () => {
    let wide: unknown = 'x';
    for (let i = 0; i < 40; i++) wide = [wide, wide]; // 2^40 leaves if walked in full
    expect(inspectSaveData(wide, DEFAULT_SAVE_BYTES)).toBe('too-large');
  });
});
