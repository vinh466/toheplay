import { describe, expect, it } from 'vitest';
import { gameContentSecurityPolicy, gameFileHeaders, isHttpOrigin } from '../src/headers.ts';
import { contentType, DEFAULT_CONTENT_TYPE } from '../src/mime.ts';

const players = 'https://toheplay.localhost:8443';

describe('the production headers of game files', () => {
  it('are exactly these (K10 decisions C3 and C5, ADR-0008, ADR-0009)', () => {
    expect(gameFileHeaders(players)).toEqual({
      'Content-Security-Policy':
        "sandbox allow-scripts allow-same-origin; default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; " +
        "style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self'; " +
        "connect-src 'self'; worker-src 'self' blob:; base-uri 'none'; form-action 'none'; " +
        'frame-ancestors https://toheplay.localhost:8443',
      'Access-Control-Allow-Origin': '*',
      'X-Content-Type-Options': 'nosniff',
      'X-Robots-Tag': 'noindex',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'public, max-age=31536000, immutable',
    });
  });

  it('are the same for the worker, sw.js, but no-cache, so the browser checks it for updates (K5c, O8)', () => {
    const worker = gameFileHeaders(players, 'sw.js');
    expect(worker['Cache-Control']).toBe('no-cache');
    expect({ ...worker, 'Cache-Control': undefined }).toEqual({
      ...gameFileHeaders(players),
      'Cache-Control': undefined,
    });
    expect(gameFileHeaders(players, 'assets/sw.js')['Cache-Control']).toBe('public, max-age=31536000, immutable');
    expect(gameFileHeaders(players, 'index.html')['Cache-Control']).toBe('public, max-age=31536000, immutable');
  });

  it('never allow eval or inline scripts', () => {
    const scriptSrc = gameContentSecurityPolicy(players)
      .split('; ')
      .find((directive) => directive.startsWith('script-src '));
    expect(scriptSrc).toBe("script-src 'self' 'wasm-unsafe-eval'");
  });

  it.each([
    'https://toheplay.vn/',
    'https://toheplay.vn/play',
    'toheplay.vn',
    'ftp://toheplay.vn',
    'https://toheplay.vn; script-src *',
    '*',
    'null',
    '',
  ])('refuse the players origin %j', (origin) => {
    expect(isHttpOrigin(origin)).toBe(false);
    expect(() => gameFileHeaders(origin)).toThrow(TypeError);
  });

  it('accept http and https origins with a port', () => {
    expect(isHttpOrigin('http://127.0.0.1:7300')).toBe(true);
    expect(isHttpOrigin('https://toheplay.vn')).toBe(true);
  });
});

describe('the content types', () => {
  it.each([
    ['index.html', 'text/html; charset=utf-8'],
    ['assets/index-abc.js', 'text/javascript; charset=utf-8'],
    ['a.MJS', 'text/javascript; charset=utf-8'],
    ['assets/index.css', 'text/css; charset=utf-8'],
    ['game.json', 'application/json'],
    ['manifest.webmanifest', 'application/manifest+json'],
    ['engine.wasm', 'application/wasm'],
    ['models/world.glb', 'model/gltf-binary'],
    ['img/a.png', 'image/png'],
    ['img/a.svg', 'image/svg+xml'],
    ['fonts/a.woff2', 'font/woff2'],
    ['sound/a.ogg', 'audio/ogg'],
  ])('%s is %s', (file, type) => {
    expect(contentType(file)).toBe(type);
  });

  it.each(['README', 'a.unknown', 'dir.d/file'])('%s is %s', (file) => {
    expect(contentType(file)).toBe(DEFAULT_CONTENT_TYPE);
  });
});
