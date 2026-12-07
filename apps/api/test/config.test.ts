import { describe, expect, it } from 'vitest';
import { ConfigError, loadApiConfig, loadConfig, parseKnownGames } from '../src/platform/config.ts';

const DATABASE_URL = 'postgres://user:secret-password@127.0.0.1:55432/toheplay';

describe('loadConfig', () => {
  it('applies the defaults', () => {
    expect(loadConfig({ DATABASE_URL })).toEqual({
      databaseUrl: DATABASE_URL,
      host: '127.0.0.1',
      port: 7100,
      logLevel: 'info',
      playersOrigin: undefined,
      trustedProxyHops: undefined,
      knownGames: [],
    });
  });

  it('reads every variable', () => {
    expect(
      loadConfig({
        DATABASE_URL: 'postgresql://db.internal/tohe',
        TOHE_API_HOST: '0.0.0.0',
        TOHE_API_PORT: '8080',
        LOG_LEVEL: 'debug',
        TOHE_PLAYERS_ORIGIN: 'https://tohe.example',
        TOHE_TRUSTED_PROXY_HOPS: '2',
        TOHE_KNOWN_GAMES: 'hello,big-game:1048576',
      }),
    ).toEqual({
      databaseUrl: 'postgresql://db.internal/tohe',
      host: '0.0.0.0',
      port: 8080,
      logLevel: 'debug',
      playersOrigin: 'https://tohe.example',
      trustedProxyHops: 2,
      knownGames: [
        { id: 'hello', saveBytes: 65_536 },
        { id: 'big-game', saveBytes: 1_048_576 },
      ],
    });
  });

  it('requires DATABASE_URL', () => {
    expect(() => loadConfig({})).toThrow(ConfigError);
    expect(() => loadConfig({})).toThrow(/DATABASE_URL/);
  });

  it.each([
    ['DATABASE_URL', 'mysql://127.0.0.1/toheplay'],
    ['DATABASE_URL', 'not a url'],
    ['TOHE_API_PORT', '0'],
    ['TOHE_API_PORT', '65536'],
    ['TOHE_API_PORT', '71.5'],
    ['TOHE_API_PORT', 'http'],
    ['TOHE_API_HOST', ''],
    ['LOG_LEVEL', 'verbose'],
    ['TOHE_PLAYERS_ORIGIN', 'http://toheplay.localhost:8443'],
    ['TOHE_PLAYERS_ORIGIN', 'https://toheplay.localhost:8443/'],
    ['TOHE_PLAYERS_ORIGIN', 'https://toheplay.localhost:8443/play'],
    ['TOHE_PLAYERS_ORIGIN', 'toheplay.localhost'],
    ['TOHE_TRUSTED_PROXY_HOPS', '-1'],
    ['TOHE_TRUSTED_PROXY_HOPS', '1.5'],
    ['TOHE_TRUSTED_PROXY_HOPS', '11'],
    ['TOHE_KNOWN_GAMES', 'Hello'],
    ['TOHE_KNOWN_GAMES', 'hello,'],
    ['TOHE_KNOWN_GAMES', 'hello,hello:1024'],
    ['TOHE_KNOWN_GAMES', 'hello:0'],
    ['TOHE_KNOWN_GAMES', 'hello:1048577'],
    ['TOHE_KNOWN_GAMES', 'hello:64k'],
    ['TOHE_KNOWN_GAMES', 'hello:'],
    ['TOHE_KNOWN_GAMES', 'hello:1:2'],
    ['TOHE_KNOWN_GAMES', 'a'.repeat(65)],
  ])('rejects %s=%j', (name, value) => {
    expect(() => loadConfig({ DATABASE_URL, [name]: value })).toThrow(
      new RegExp(`^invalid configuration:\\n  ${name}:`),
    );
  });

  it('never repeats the value of a variable in its error', () => {
    let message = '';
    try {
      loadConfig({ DATABASE_URL: 'mysql://user:secret-password@host/db' });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(/DATABASE_URL/);
    expect(message).not.toMatch(/secret-password/);
  });
});

describe('loadApiConfig', () => {
  it('requires TOHE_PLAYERS_ORIGIN and TOHE_TRUSTED_PROXY_HOPS, which migrate does not need', () => {
    expect(() => loadApiConfig({ DATABASE_URL })).toThrow(
      /^invalid configuration:\n {2}TOHE_PLAYERS_ORIGIN: required by the API\n {2}TOHE_TRUSTED_PROXY_HOPS: required/,
    );
    expect(() => loadApiConfig({ DATABASE_URL, TOHE_TRUSTED_PROXY_HOPS: '1' })).toThrow(/TOHE_PLAYERS_ORIGIN/);
    expect(() => loadApiConfig({ DATABASE_URL, TOHE_PLAYERS_ORIGIN: 'https://tohe.example' })).toThrow(
      /TOHE_TRUSTED_PROXY_HOPS/,
    );
    expect(
      loadApiConfig({ DATABASE_URL, TOHE_PLAYERS_ORIGIN: 'https://tohe.example', TOHE_TRUSTED_PROXY_HOPS: '0' }),
    ).toMatchObject({ playersOrigin: 'https://tohe.example', trustedProxyHops: 0 });
  });
});

describe('parseKnownGames', () => {
  it('reads ids with the default budget or their own, ignoring spaces around entries', () => {
    expect(parseKnownGames(' hello , dice-duel:2048 ')).toEqual({
      ok: true,
      games: [
        { id: 'hello', saveBytes: 65_536 },
        { id: 'dice-duel', saveBytes: 2048 },
      ],
    });
  });

  it('reads an empty or blank value as no game', () => {
    expect(parseKnownGames('')).toEqual({ ok: true, games: [] });
    expect(parseKnownGames('  ')).toEqual({ ok: true, games: [] });
  });

  it('names the bad entry by its position, never by its text', () => {
    const result = parseKnownGames('hello,Secret_Name');
    expect(result).toEqual({ ok: false, message: expect.stringMatching(/^entry 2 /) });
    expect(JSON.stringify(result)).not.toMatch(/Secret_Name/);
  });
});
