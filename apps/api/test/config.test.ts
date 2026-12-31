import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ConfigError,
  isLocalOrigin,
  LOCAL_ONLY_CODE_KEY,
  loadApiConfig,
  loadMigrateConfig,
  loadOwnerCliConfig,
  parseCodeKey,
  parseKnownGames,
} from '../src/platform/config.ts';

const DATABASE_URL = 'postgres://user:secret-password@127.0.0.1:55432/toheplay';
const CODE_KEY = randomBytes(32);
const CODE_KEY_TEXT = CODE_KEY.toString('base64url');
// Everything the API requires, with the dev values and a random code key.
const API_ENV = {
  DATABASE_URL,
  TOHE_PLAYERS_ORIGIN: 'https://toheplay.localhost:8443',
  TOHE_IDENTITY_CODE_KEY: CODE_KEY_TEXT,
  TOHE_KNOWN_GAMES: 'hello',
  TOHE_OIDC_ISSUER: 'https://accounts.google.com',
  TOHE_OIDC_CLIENT_ID: 'client-id.apps.googleusercontent.com',
  TOHE_OIDC_CLIENT_SECRET: 'oidc-client-secret',
};
const OIDC = {
  issuer: new URL('https://accounts.google.com'),
  clientId: 'client-id.apps.googleusercontent.com',
  clientSecret: 'oidc-client-secret',
};

describe('loadApiConfig', () => {
  it('applies the defaults', () => {
    expect(loadApiConfig(API_ENV)).toEqual({
      databaseUrl: DATABASE_URL,
      host: '127.0.0.1',
      port: 7100,
      logLevel: 'info',
      playersOrigin: 'https://toheplay.localhost:8443',
      identityCodeKey: CODE_KEY,
      knownGames: [{ id: 'hello', saveBytes: 65_536 }],
      oidc: OIDC,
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
        TOHE_IDENTITY_CODE_KEY: CODE_KEY_TEXT,
        TOHE_KNOWN_GAMES: 'hello,big-game:1048576',
        TOHE_OIDC_ISSUER: 'https://idp.example/realms/tohe',
        TOHE_OIDC_CLIENT_ID: 'tohe',
        TOHE_OIDC_CLIENT_SECRET: 's3cret',
      }),
    ).toEqual({
      databaseUrl: 'postgresql://db.internal/tohe',
      host: '0.0.0.0',
      port: 8080,
      logLevel: 'debug',
      playersOrigin: 'https://tohe.example',
      identityCodeKey: CODE_KEY,
      knownGames: [
        { id: 'hello', saveBytes: 65_536 },
        { id: 'big-game', saveBytes: 1_048_576 },
      ],
      oidc: { issuer: new URL('https://idp.example/realms/tohe'), clientId: 'tohe', clientSecret: 's3cret' },
    });
  });

  it('requires DATABASE_URL', () => {
    const { DATABASE_URL: _, ...rest } = API_ENV;
    expect(() => loadApiConfig(rest)).toThrow(ConfigError);
    expect(() => loadApiConfig(rest)).toThrow(/DATABASE_URL/);
  });

  it('requires TOHE_PLAYERS_ORIGIN, TOHE_IDENTITY_CODE_KEY, at least one game in TOHE_KNOWN_GAMES and the sign-in provider', () => {
    expect(() => loadApiConfig({ DATABASE_URL })).toThrow(
      new RegExp(
        '^invalid configuration:\\n {2}TOHE_PLAYERS_ORIGIN: required by the API\\n {2}' +
          'TOHE_IDENTITY_CODE_KEY: required by the API\\n {2}TOHE_KNOWN_GAMES: required by the API, with at least one game' +
          '\\n {2}TOHE_OIDC_ISSUER: required by the API \\(the sign-in provider, ADR-0012\\)' +
          '\\n {2}TOHE_OIDC_CLIENT_ID: required by the API\\n {2}TOHE_OIDC_CLIENT_SECRET: required by the API$',
      ),
    );
    for (const name of [
      'TOHE_PLAYERS_ORIGIN',
      'TOHE_IDENTITY_CODE_KEY',
      'TOHE_KNOWN_GAMES',
      'TOHE_OIDC_ISSUER',
      'TOHE_OIDC_CLIENT_ID',
      'TOHE_OIDC_CLIENT_SECRET',
    ] as const) {
      const { [name]: _, ...rest } = API_ENV;
      expect(() => loadApiConfig(rest), name).toThrow(new RegExp(`^invalid configuration:\\n  ${name}: required`));
    }
    for (const empty of ['', '  ']) {
      expect(() => loadApiConfig({ ...API_ENV, TOHE_KNOWN_GAMES: empty })).toThrow(
        /^invalid configuration:\n {2}TOHE_KNOWN_GAMES: required by the API, with at least one game$/,
      );
    }
  });

  it('no longer reads TOHE_TRUSTED_PROXY_HOPS (ADR-0009 §4: no client address is read)', () => {
    expect(loadApiConfig({ ...API_ENV, TOHE_TRUSTED_PROXY_HOPS: 'not a number' })).not.toHaveProperty(
      'trustedProxyHops',
    );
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
    ['TOHE_PLAYERS_ORIGIN', 'http://tohe.example'],
    ['TOHE_PLAYERS_ORIGIN', 'http://localhost.example'],
    ['TOHE_PLAYERS_ORIGIN', 'http://127.0.0.1:7600'],
    ['TOHE_PLAYERS_ORIGIN', 'http://toheplay.localhost:7600/'],
    ['TOHE_PLAYERS_ORIGIN', 'ws://toheplay.localhost:7600'],
    ['TOHE_PLAYERS_ORIGIN', 'https://toheplay.localhost:8443/'],
    ['TOHE_PLAYERS_ORIGIN', 'https://toheplay.localhost:8443/play'],
    ['TOHE_PLAYERS_ORIGIN', 'toheplay.localhost'],
    ['TOHE_IDENTITY_CODE_KEY', ''],
    ['TOHE_IDENTITY_CODE_KEY', randomBytes(31).toString('base64url')],
    ['TOHE_IDENTITY_CODE_KEY', randomBytes(33).toString('base64url')],
    ['TOHE_IDENTITY_CODE_KEY', randomBytes(32).toString('base64')],
    ['TOHE_IDENTITY_CODE_KEY', `${CODE_KEY_TEXT.slice(0, 42)}_`],
    ['TOHE_KNOWN_GAMES', 'Hello'],
    ['TOHE_KNOWN_GAMES', 'hello,'],
    ['TOHE_KNOWN_GAMES', 'hello,hello:1024'],
    ['TOHE_KNOWN_GAMES', 'hello:0'],
    ['TOHE_KNOWN_GAMES', 'hello:1048577'],
    ['TOHE_KNOWN_GAMES', 'hello:64k'],
    ['TOHE_KNOWN_GAMES', 'hello:'],
    ['TOHE_KNOWN_GAMES', 'hello:1:2'],
    ['TOHE_KNOWN_GAMES', 'a'.repeat(65)],
    ['TOHE_OIDC_ISSUER', 'accounts.google.com'],
    ['TOHE_OIDC_ISSUER', 'ftp://accounts.google.com'],
    ['TOHE_OIDC_ISSUER', 'https://accounts.google.com?x=1'],
    ['TOHE_OIDC_CLIENT_ID', ''],
    ['TOHE_OIDC_CLIENT_SECRET', ''],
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
    const badKey = `${CODE_KEY_TEXT.slice(0, 40)}!!!`;
    expect(() => loadApiConfig({ ...API_ENV, TOHE_IDENTITY_CODE_KEY: badKey })).toThrow(
      /^(?!.*!!!)invalid configuration:\n {2}TOHE_IDENTITY_CODE_KEY: must be 32 bytes/s,
    );
    expect(() => loadApiConfig({ ...API_ENV, TOHE_OIDC_CLIENT_SECRET: '' })).toThrow(
      /^(?!.*oidc-client-secret)invalid configuration:\n {2}TOHE_OIDC_CLIENT_SECRET:/s,
    );
  });

  it('takes an http:// players origin on localhost and *.localhost only (ADR-0020 §5)', () => {
    for (const origin of ['http://uat.toheplay.localhost:7600', 'http://localhost:7600']) {
      expect(loadApiConfig({ ...API_ENV, TOHE_PLAYERS_ORIGIN: origin }).playersOrigin).toBe(origin);
      expect(loadOwnerCliConfig({ ...API_ENV, TOHE_PLAYERS_ORIGIN: origin }).playersOrigin).toBe(origin);
    }
  });

  it('takes an http:// issuer only with a loopback players origin: the mock provider in dev and tests (ADR-0012 §8)', () => {
    const mock = { ...API_ENV, TOHE_OIDC_ISSUER: 'http://localhost:7500/tohe' };
    for (const origin of ['https://toheplay.localhost:8443', 'https://localhost', 'https://127.0.0.1:4443']) {
      expect(loadApiConfig({ ...mock, TOHE_PLAYERS_ORIGIN: origin }).oidc.issuer.href, origin).toBe(
        'http://localhost:7500/tohe',
      );
    }
    for (const origin of ['https://tohe.example', 'https://localhost.example', 'https://127.0.0.2']) {
      expect(() => loadApiConfig({ ...mock, TOHE_PLAYERS_ORIGIN: origin }), origin).toThrow(
        /^invalid configuration:\n {2}TOHE_OIDC_ISSUER: must be https:\/\//,
      );
    }
  });
});

describe('the local-only code key of .env.example', () => {
  it('is the key .env.example holds', () => {
    const example = readFileSync(new URL('../../../.env.example', import.meta.url), 'utf8');
    expect(/^TOHE_IDENTITY_CODE_KEY=(.*)$/m.exec(example)?.[1]).toBe(LOCAL_ONLY_CODE_KEY);
  });

  it('is refused unless the players origin is localhost or under .localhost, by the API and the owner commands', () => {
    const local = { ...API_ENV, TOHE_IDENTITY_CODE_KEY: LOCAL_ONLY_CODE_KEY };
    for (const origin of ['https://toheplay.localhost:8443', 'https://localhost', 'https://a.b.localhost']) {
      expect(loadApiConfig({ ...local, TOHE_PLAYERS_ORIGIN: origin }).playersOrigin).toBe(origin);
      expect(loadOwnerCliConfig({ ...local, TOHE_PLAYERS_ORIGIN: origin }).playersOrigin).toBe(origin);
    }
    for (const origin of [
      'https://tohe.example',
      'https://localhost.example',
      'https://notlocalhost',
      'https://127.0.0.1',
    ]) {
      const message = /^invalid configuration:\n {2}TOHE_IDENTITY_CODE_KEY: the key of \.env\.example is public/;
      expect(() => loadApiConfig({ ...local, TOHE_PLAYERS_ORIGIN: origin }), origin).toThrow(message);
      expect(() => loadOwnerCliConfig({ ...local, TOHE_PLAYERS_ORIGIN: origin }), origin).toThrow(message);
      expect(() => loadApiConfig({ ...local, TOHE_PLAYERS_ORIGIN: origin })).not.toThrow(LOCAL_ONLY_CODE_KEY);
    }
    // Any other key is fine anywhere.
    expect(loadApiConfig({ ...API_ENV, TOHE_PLAYERS_ORIGIN: 'https://tohe.example' }).identityCodeKey).toEqual(
      CODE_KEY,
    );
    expect(isLocalOrigin('https://toheplay.localhost:8443')).toBe(true);
  });
});

describe('parseCodeKey', () => {
  it('reads exactly 32 bytes in canonical base64url', () => {
    expect(parseCodeKey(CODE_KEY_TEXT)).toEqual(CODE_KEY);
    expect(parseCodeKey(`${CODE_KEY_TEXT}=`)).toBeUndefined();
    expect(parseCodeKey(CODE_KEY.toString('hex'))).toBeUndefined();
  });
});

describe('loadOwnerCliConfig', () => {
  it('reads DATABASE_URL, TOHE_IDENTITY_CODE_KEY and TOHE_PLAYERS_ORIGIN and nothing else', () => {
    const environment = { ...API_ENV, TOHE_KNOWN_GAMES: 'Not A Game', TOHE_API_PORT: 'http', LOG_LEVEL: 'verbose' };
    expect(loadOwnerCliConfig(environment)).toEqual({
      databaseUrl: DATABASE_URL,
      playersOrigin: 'https://toheplay.localhost:8443',
      identityCodeKey: CODE_KEY,
    });
  });

  it('requires the code key and the players origin', () => {
    expect(() => loadOwnerCliConfig({ DATABASE_URL })).toThrow(
      /^invalid configuration:\n {2}TOHE_PLAYERS_ORIGIN: required by the owner commands\n {2}TOHE_IDENTITY_CODE_KEY: required by the owner commands$/,
    );
    expect(() => loadOwnerCliConfig({ ...API_ENV, TOHE_IDENTITY_CODE_KEY: 'short' })).toThrow(/TOHE_IDENTITY_CODE_KEY/);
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
      TOHE_IDENTITY_CODE_KEY: 'short',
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
