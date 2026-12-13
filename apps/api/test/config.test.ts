import { describe, expect, it } from 'vitest';
import { ConfigError, loadApiConfig, loadMigrateConfig, parseKnownGames } from '../src/platform/config.ts';

const DATABASE_URL = 'postgres://user:secret-password@127.0.0.1:55432/toheplay';
// Everything the API requires, with the dev values.
const API_ENV = {
  DATABASE_URL,
  TOHE_PLAYERS_ORIGIN: 'https://toheplay.localhost:8443',
  TOHE_TRUSTED_PROXY_HOPS: '1',
  TOHE_KNOWN_GAMES: 'hello',
};

describe('loadApiConfig', () => {
  it('applies the defaults', () => {
    expect(loadApiConfig(API_ENV)).toEqual({
      databaseUrl: DATABASE_URL,
      host: '127.0.0.1',
      port: 7100,
      logLevel: 'info',
      playersOrigin: 'https://toheplay.localhost:8443',
      trustedProxyHops: 1,
      knownGames: [{ id: 'hello', saveBytes: 65_536 }],
    });
  });

  it('reads every variable', () => {
    expect(
      loadApiConfig({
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
    const { DATABASE_URL: _, ...rest } = API_ENV;
    expect(() => loadApiConfig(rest)).toThrow(ConfigError);
    expect(() => loadApiConfig(rest)).toThrow(/DATABASE_URL/);
  });

  it('requires TOHE_PLAYERS_ORIGIN, TOHE_TRUSTED_PROXY_HOPS and at least one game in TOHE_KNOWN_GAMES', () => {
    expect(() => loadApiConfig({ DATABASE_URL })).toThrow(
      new RegExp(
        '^invalid configuration:\\n {2}TOHE_PLAYERS_ORIGIN: required by the API\\n {2}' +
          'TOHE_TRUSTED_PROXY_HOPS: required by the API\\n {2}TOHE_KNOWN_GAMES: required by the API, with at least one game$',
      ),
    );
    for (const name of ['TOHE_PLAYERS_ORIGIN', 'TOHE_TRUSTED_PROXY_HOPS', 'TOHE_KNOWN_GAMES'] as const) {
      const { [name]: _, ...rest } = API_ENV;
      expect(() => loadApiConfig(rest), name).toThrow(new RegExp(`^invalid configuration:\\n  ${name}: required`));
    }
    for (const empty of ['', '  ']) {
      expect(() => loadApiConfig({ ...API_ENV, TOHE_KNOWN_GAMES: empty })).toThrow(
        /^invalid configuration:\n {2}TOHE_KNOWN_GAMES: required by the API, with at least one game$/,
      );
    }
    expect(loadApiConfig({ ...API_ENV, TOHE_TRUSTED_PROXY_HOPS: '0' })).toMatchObject({ trustedProxyHops: 0 });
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
    expect(() => loadApiConfig({ ...API_ENV, [name]: value })).toThrow(
      new RegExp(`^invalid configuration:\\n  ${name}:`),
    );
  });

  it('never repeats the value of a variable in its error', () => {
    let message = '';
    try {
      loadApiConfig({ ...API_ENV, DATABASE_URL: 'mysql://user:secret-password@host/db' });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(/DATABASE_URL/);
    expect(message).not.toMatch(/secret-password/);
  });
});

describe('loadMigrateConfig', () => {
  it('reads DATABASE_URL and LOG_LEVEL, with the default level', () => {
    expect(loadMigrateConfig({ DATABASE_URL })).toEqual({ databaseUrl: DATABASE_URL, logLevel: 'info' });
    expect(loadMigrateConfig({ DATABASE_URL, LOG_LEVEL: 'warn' })).toEqual({
      databaseUrl: DATABASE_URL,
      logLevel: 'warn',
    });
  });

  it('refuses a missing or bad DATABASE_URL or LOG_LEVEL, without repeating the value', () => {
    expect(() => loadMigrateConfig({})).toThrow(/^invalid configuration:\n {2}DATABASE_URL:/);
    expect(() => loadMigrateConfig({ DATABASE_URL, LOG_LEVEL: 'verbose' })).toThrow(/LOG_LEVEL/);
    expect(() => loadMigrateConfig({ DATABASE_URL: 'mysql://user:secret-password@host/db' })).toThrow(
      /^(?!.*secret-password)invalid configuration:\n {2}DATABASE_URL:/s,
    );
  });

  it('ignores the API-only settings, malformed or missing, so they never stop a migration', () => {
    const environment = {
      DATABASE_URL,
      TOHE_KNOWN_GAMES: 'Not A Game,hello:0',
      TOHE_PLAYERS_ORIGIN: 'http://wrong',
      TOHE_TRUSTED_PROXY_HOPS: '-1',
      TOHE_API_PORT: 'http',
      TOHE_API_HOST: '',
    };
    expect(loadMigrateConfig(environment)).toEqual({ databaseUrl: DATABASE_URL, logLevel: 'info' });
    expect(() => loadApiConfig(environment)).toThrow(ConfigError);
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
